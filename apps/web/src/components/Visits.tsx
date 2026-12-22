// SPDX-License-Identifier: GPL-3.0-or-later
// Điều phối trên một phiếu (docs/02-dac-ta.md mục 4b): danh sách lượt đến, hẹn lịch có gợi ý KTV, đổi lịch có lý do,
// hủy lịch, check-in / check-out, sửa giờ công. Hộp thoại hẹn lịch dùng chung với màn Lịch điều phối.
// Lưu xong luôn tải lại phiếu và lịch ngay (không chờ máy chủ báo) để màn chi tiết khớp với dữ liệu vừa lưu.
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarPlus, Check, LogIn, LogOut, MapPin, Users } from 'lucide-react';
import { VISIT_KIND_LABELS, VISIT_KINDS, isFinal, type JobDto, type ShopDto, type StaffDto, type TechSuggestionDto, type VisitDto, type VisitKind, type VisitResultDto } from '@maintenance/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { Badge, Button, Card, DateTimeInput, Field, Input, Modal, Select, cx } from './ui.tsx';
import { VisitBadge, hhmm } from './JobBits.tsx';

const REFRESH = [['jobs'], ['job-counts'], ['schedule'], ['payroll'], ['report']];

/** Tải lại phiếu và lượt đến của phiếu, đợi xong mới đóng hộp thoại. */
export function useRefreshJob() {
  const qc = useQueryClient();
  return async (jobId: string) => {
    await Promise.all([qc.invalidateQueries({ queryKey: ['job', jobId] }), qc.invalidateQueries({ queryKey: ['visits', jobId] })]);
  };
}

const durationLabel = (min: number) => (min % 60 ? t('{h} giờ {m} phút', { h: Math.floor(min / 60), m: min % 60 }) : t('{h} giờ', { h: min / 60 }));
const DURATIONS = [30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480];

export function VisitsCard({ job: j }: { job: JobDto }) {
  const can = useApp((s) => s.can);
  const visits = useQuery({ queryKey: ['visits', j.id], queryFn: () => api.get<VisitDto[]>(`/jobs/${j.id}/visits`) });
  const refresh = useRefreshJob();
  const { busy, run } = useAct(REFRESH);
  const [dlg, setDlg] = useState<{ kind: 'new' } | { kind: 'edit' | 'cancel' | 'checkout' | 'labor'; v: VisitDto } | null>(null);
  const open = !isFinal(j.status);
  const checkIn = async (v: VisitDto) => {
    if (await run(`in${v.id}`, () => api.post<VisitDto>(`/visits/${v.id}/checkin`, {}), t('Đã check-in'))) await refresh(j.id);
  };
  const list = visits.data ?? [];
  return (
    <Card
      title={t('Lịch hẹn và giờ công')}
      actions={
        open &&
        can('dispatch.manage') && (
          <Button data-tour="job-schedule" size="sm" onClick={() => setDlg({ kind: 'new' })}>
            <CalendarPlus size={14} /> {t('Hẹn lịch')}
          </Button>
        )
      }
    >
      {list.length === 0 ? (
        <p className="text-sm text-slate-500">{open ? t('Chưa hẹn lịch. Bấm Hẹn lịch để chọn giờ và phân KTV; hệ thống chặn trùng lịch.') : t('Không có lượt đến nào.')}</p>
      ) : (
        <ul className="space-y-2">
          {list.map((v) => (
            <li key={v.id} className={cx('rounded-lg border p-2.5 text-sm', v.late ? 'border-red-200 bg-red-50/40' : 'border-slate-200')}>
              <div className="flex flex-wrap items-center gap-2">
                <VisitBadge v={v} />
                <span className={cx('font-semibold', v.status === 'cancelled' && 'text-slate-400 line-through')}>
                  {fmtDateTime(v.startAt)} – {hhmm(v.endAt)}
                </span>
                <span className="flex items-center gap-1 text-slate-600">
                  <Users size={13} />
                  {v.staff.map((s) => (s.lead ? `${s.name} ★` : s.name)).join(', ')}
                </span>
                <span className="flex-1" />
                {v.status === 'planned' && open && can('visit.work') && (
                  <Button size="xs" onClick={() => void checkIn(v)} loading={busy === `in${v.id}`}>
                    <LogIn size={12} /> {t('Check-in')}
                  </Button>
                )}
                {v.status === 'in_progress' && can('visit.work') && (
                  <Button size="xs" onClick={() => setDlg({ kind: 'checkout', v })}>
                    <LogOut size={12} /> {t('Check-out')}
                  </Button>
                )}
                {v.status === 'planned' && open && can('dispatch.manage') && (
                  <>
                    <Button size="xs" variant="outline" onClick={() => setDlg({ kind: 'edit', v })}>
                      {t('Đổi lịch')}
                    </Button>
                    <Button size="xs" variant="ghost" className="text-red-600" onClick={() => setDlg({ kind: 'cancel', v })}>
                      {t('Hủy lịch')}
                    </Button>
                  </>
                )}
                {v.status === 'done' && can('dispatch.manage') && (
                  <Button size="xs" variant="ghost" onClick={() => setDlg({ kind: 'labor', v })}>
                    {t('Sửa giờ công')}
                  </Button>
                )}
              </div>
              {(v.checkinAt || v.note || v.resultNote || v.cancelReason) && (
                <div className="mt-1 space-y-0.5 text-xs text-slate-500">
                  {v.checkinAt && (
                    <div>
                      {t('Đến {a}', { a: fmtDateTime(v.checkinAt) })}
                      {v.checkoutAt && ` · ${t('Rời {a}', { a: hhmm(v.checkoutAt) })}`}
                      {v.status === 'done' && ` · ${v.staff.map((s) => `${s.name} ${s.minutes}′${s.pay ? ` (${fmtVnd(s.pay)})` : ''}`).join(', ')}`}
                    </div>
                  )}
                  {v.note && <div>{v.note}</div>}
                  {v.resultNote && <div className="text-slate-700">{v.resultNote}</div>}
                  {v.cancelReason && <div>{t('Lý do hủy')}: {v.cancelReason}</div>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {j.laborMinutes > 0 && <p className="mt-2 text-xs text-slate-500">{t('Tổng giờ công trên phiếu: {n} phút', { n: j.laborMinutes })}</p>}
      {dlg?.kind === 'new' && <VisitDialog job={j} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'edit' && <VisitDialog job={j} visit={dlg.v} onClose={() => setDlg(null)} />}
      {dlg?.kind === 'cancel' && (
        <TextDialog
          title={t('Hủy lịch {at}', { at: fmtDateTime(dlg.v.startAt) })}
          label={t('Lý do hủy')}
          danger
          onClose={() => setDlg(null)}
          onOk={async (reason) => {
            if (await run('c', () => api.post<VisitDto>(`/visits/${dlg.v.id}/cancel`, { reason }), t('Đã hủy lịch'))) {
              await refresh(j.id);
              setDlg(null);
            }
          }}
        />
      )}
      {dlg?.kind === 'checkout' && (
        <TextDialog
          title={t('Check-out: rời nhà khách')}
          label={t('Kết quả lượt này (không bắt buộc)')}
          optional
          hint={t('Giờ công tính từ lúc check-in tới bây giờ cho mọi KTV trong đội.')}
          onClose={() => setDlg(null)}
          onOk={async (resultNote) => {
            if (await run('o', () => api.post<VisitDto>(`/visits/${dlg.v.id}/checkout`, { resultNote }), t('Đã check-out'))) {
              await refresh(j.id);
              setDlg(null);
            }
          }}
        />
      )}
      {dlg?.kind === 'labor' && <LaborDialog visit={dlg.v} onClose={() => setDlg(null)} onDone={() => refresh(j.id)} />}
    </Card>
  );
}

/** Hẹn lịch mới hoặc đổi lịch (BR-30 đến BR-32): chọn loại, giờ, thời lượng, đội đi; gợi ý KTV rảnh, đúng kỹ năng và khu vực. */
export function VisitDialog({
  job,
  visit,
  start,
  staffId,
  onClose,
  onSaved,
}: {
  job: { id: string; code: string; status: JobDto['status'] };
  visit?: VisitDto;
  start?: number;
  staffId?: string;
  onClose: () => void;
  onSaved?: (v: VisitDto) => void;
}) {
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.get<StaffDto[]>('/staff') });
  const refresh = useRefreshJob();
  const { busy, run } = useAct(REFRESH);
  const [key] = useState(newKey);
  const [kind, setKind] = useState<VisitKind>(visit?.kind ?? (job.status === 'new' || job.status === 'scheduled' ? 'survey' : 'work'));
  const [startAt, setStart] = useState<number | null>(visit?.startAt ?? start ?? null);
  const [minutes, setMinutes] = useState<number>(visit ? Math.round((visit.endAt - visit.startAt) / 60_000) : 0);
  const [team, setTeam] = useState<string[]>(visit ? visit.staff.map((s) => s.staffId) : staffId ? [staffId] : []);
  const [note, setNote] = useState(visit?.note ?? '');
  const [reason, setReason] = useState('');
  const dur = minutes || shop.data?.visitMinutes || 90;
  useEffect(() => {
    if (!minutes && shop.data) setMinutes(shop.data.visitMinutes);
  }, [shop.data, minutes]);
  const endAt = startAt ? startAt + dur * 60_000 : null;
  const sugg = useQuery({
    queryKey: ['suggest', job.id, startAt, endAt, visit?.id],
    queryFn: () => api.get<TechSuggestionDto[]>(`/dispatch/suggest?jobId=${job.id}&startAt=${startAt}&endAt=${endAt}${visit ? `&excludeVisitId=${visit.id}` : ''}`),
    enabled: !!startAt,
  });
  const toggle = (id: string) => setTeam(team.includes(id) ? team.filter((x) => x !== id) : [...team, id]);
  const byId = new Map((sugg.data ?? []).map((s) => [s.staffId, s]));
  const names = new Map((staff.data ?? []).map((s) => [s.id, s.name]));
  const busyPick = team.filter((id) => byId.get(id) && !byId.get(id)!.free);
  const save = async () => {
    if (!startAt || !endAt) return;
    const body = { kind, startAt, endAt, staffIds: team, leadStaffId: team[0] ?? null, note };
    const r = await run('s', () =>
      visit ? api.put<VisitResultDto>(`/visits/${visit.id}`, { ...body, reason }) : api.post<VisitResultDto>(`/jobs/${job.id}/visits`, { clientKey: key, ...body }),
    );
    if (!r) return;
    toast(visit ? t('Đã đổi lịch') : t('Đã hẹn lịch {code}', { code: job.code }));
    for (const w of r.warnings) toast(w, 'info');
    await refresh(job.id);
    onSaved?.(r.visit);
    onClose();
  };
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={visit ? t('Đổi lịch {code}', { code: job.code }) : t('Hẹn lịch {code}', { code: job.code })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={() => void save()} loading={busy === 's'} disabled={!startAt || !team.length || busyPick.length > 0 || (!!visit && !reason.trim())}>
            {visit ? t('Lưu lịch mới') : t('Hẹn lịch')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr_10rem]">
          <Field label={t('Loại lượt')}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as VisitKind)} disabled={!!visit}>
              {VISIT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(VISIT_KIND_LABELS[k])}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('Giờ đến')}>
            <DateTimeInput value={startAt} onChange={setStart} step={15} defaultTime="08:00" />
          </Field>
          <Field label={t('Thời lượng')}>
            <Select value={dur} onChange={(e) => setMinutes(Number(e.target.value))}>
              {[...new Set([...DURATIONS, dur])]
                .sort((a, b) => a - b)
                .map((m) => (
                  <option key={m} value={m}>
                    {durationLabel(m)}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        <Field
          label={t('Đội đi (người chọn đầu tiên là trưởng nhóm)')}
          hint={shop.data ? t('Giữa hai nhà khách cần ít nhất {n} phút di chuyển.', { n: shop.data.travelBufferMin }) : undefined}
        >
          {!startAt ? (
            <p className="text-sm text-slate-500">{t('Chọn giờ đến để xem KTV nào rảnh.')}</p>
          ) : (
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {(sugg.data ?? []).map((s) => {
                const on = team.includes(s.staffId);
                return (
                  <button
                    key={s.staffId}
                    type="button"
                    onClick={() => toggle(s.staffId)}
                    className={cx(
                      'flex w-full flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm',
                      on ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:border-brand-300',
                      !s.free && 'opacity-80',
                    )}
                  >
                    <span className={cx('flex h-5 w-5 items-center justify-center rounded border', on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300')}>{on && <Check size={12} />}</span>
                    <span className="font-medium">{s.name}</span>
                    {on && team[0] === s.staffId && <Badge color="violet">{t('Trưởng nhóm')}</Badge>}
                    {s.free ? <Badge color="green">{t('Rảnh')}</Badge> : <Badge color="red">{t('Trùng {code} {at}', { code: s.conflict!.jobCode, at: hhmm(s.conflict!.startAt) })}</Badge>}
                    {s.skillMatch ? <Badge color="teal">{t('Đúng kỹ năng')}</Badge> : <Badge color="slate">{t('Khác kỹ năng')}</Badge>}
                    {!s.areaMatch && <Badge color="amber">{t('Khác khu vực')}</Badge>}
                    <span className="ml-auto text-xs text-slate-500">{t('{n} lượt, {m} phút trong ngày', { n: s.visitsThatDay, m: s.minutesThatDay })}</span>
                  </button>
                );
              })}
              {sugg.data && !sugg.data.length && <p className="text-sm text-slate-500">{t('Chưa có kỹ thuật viên. Thêm ở màn Nhân viên.')}</p>}
            </div>
          )}
        </Field>
        {busyPick.length > 0 && (
          <p className="flex items-center gap-1 text-sm text-red-600">
            <AlertTriangle size={14} /> {t('{names} đã có lịch trùng giờ này. Chọn giờ khác hoặc người khác.', { names: busyPick.map((id) => names.get(id) ?? '').join(', ') })}
          </p>
        )}
        <Field label={t('Ghi chú cho KTV')}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Mang thang, gas R32, gọi khách trước 15 phút…')} />
        </Field>
        {visit && (
          <Field label={t('Lý do đổi lịch')}>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          </Field>
        )}
      </div>
    </Modal>
  );
}

function LaborDialog({ visit: v, onClose, onDone }: { visit: VisitDto; onClose: () => void; onDone: () => Promise<void> }) {
  const [staffId, setStaff] = useState(v.staff[0]?.staffId ?? '');
  const cur = v.staff.find((s) => s.staffId === staffId);
  const [minutes, setMinutes] = useState(cur?.minutes ?? 0);
  const [reason, setReason] = useState('');
  const { busy, run } = useAct(REFRESH);
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Sửa giờ công')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button
            loading={busy === 'l'}
            disabled={!reason.trim()}
            onClick={async () => {
              if (await run('l', () => api.post<VisitDto>(`/visits/${v.id}/labor`, { staffId, minutes, reason }), t('Đã lưu'))) {
                await onDone();
                onClose();
              }
            }}
          >
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Kỹ thuật viên')}>
          <Select
            value={staffId}
            onChange={(e) => {
              setStaff(e.target.value);
              setMinutes(v.staff.find((s) => s.staffId === e.target.value)?.minutes ?? 0);
            }}
          >
            {v.staff.map((s) => (
              <option key={s.staffId} value={s.staffId}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Số phút công')} hint={cur ? t('Đang ghi {n} phút', { n: cur.minutes }) : undefined}>
          <Input type="number" min={0} max={1440} value={minutes} onChange={(e) => setMinutes(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))} />
        </Field>
        <Field label={t('Lý do sửa')} className="sm:col-span-2">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </Field>
      </div>
    </Modal>
  );
}

export function TextDialog({
  title,
  label,
  hint,
  optional,
  danger,
  onClose,
  onOk,
}: {
  title: string;
  label: string;
  hint?: string;
  optional?: boolean;
  danger?: boolean;
  onClose: () => void;
  onOk: (text: string) => Promise<void>;
}) {
  const [r, setR] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            loading={busy}
            disabled={!optional && !r.trim()}
            onClick={async () => {
              setBusy(true);
              await onOk(r.trim());
              setBusy(false);
            }}
          >
            {t('Xác nhận')}
          </Button>
        </>
      }
    >
      {hint && <p className="mb-3 text-sm text-slate-600">{hint}</p>}
      <Field label={label}>
        <Input value={r} onChange={(e) => setR(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

/** Dòng địa chỉ ngắn có biểu tượng. */
export function AddressLine({ address, area }: { address: string; area?: string }) {
  return (
    <span className="flex items-start gap-1">
      <MapPin size={13} className="mt-0.5 shrink-0" />
      <span>{[address, area].filter(Boolean).join(' · ')}</span>
    </span>
  );
}
