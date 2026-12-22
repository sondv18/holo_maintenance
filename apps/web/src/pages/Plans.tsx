// SPDX-License-Identifier: GPL-3.0-or-later
// BẢO DƯỠNG ĐỊNH KỲ (BR-35): mỗi thiết bị của khách một lịch (chu kỳ tháng, kỳ kế tiếp). Đến hạn thì tạo phiếu việc
// cho kỳ đó (mỗi kỳ một phiếu), kỳ sau tự lùi một chu kỳ. Lập lịch tay ở đây hoặc từ phiếu đã nghiệm thu.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { CalendarRange, Plus, Search } from 'lucide-react';
import { type CustomerDto, type JobDto, type NamedDto, type PlanDto, type ServiceDto } from '@maintenance/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, todayIso } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Tabs, cx } from '../components/ui.tsx';
import { StatusBadge } from '../components/JobBits.tsx';

type View = 'due' | 'all';

export default function Plans() {
  const nav = useNavigate();
  const [view, setView] = useState<View>('due');
  const [q, setQ] = useState('');
  const params = new URLSearchParams({ q: q.trim(), ...(view === 'due' ? { dueWithin: '30' } : {}) }).toString();
  const list = useQuery({ queryKey: ['plans', params], queryFn: () => api.get<PlanDto[]>(`/plans?${params}`) });
  const [edit, setEdit] = useState<PlanDto | 'new' | null>(null);
  const { busy, run } = useAct([['plans'], ['jobs'], ['job-counts'], ['schedule']]);
  const makeJob = async (p: PlanDto) => {
    const r = await run(`j${p.id}`, () => api.post<{ plan: PlanDto; job: JobDto }>(`/plans/${p.id}/jobs`, { clientKey: newKey(), due: p.nextDue }));
    if (!r) return;
    toast(t('Đã tạo phiếu {code}, giờ hẹn lịch cho KTV', { code: r.job.code }));
    nav(`/jobs/${r.job.id}`);
  };
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Bảo dưỡng định kỳ')}
        subtitle={t('Thiết bị của khách cần bảo dưỡng theo chu kỳ; đến hạn thì tạo phiếu việc và hẹn lịch')}
        actions={
          <Button data-tour="plans-new" onClick={() => setEdit('new')}>
            <Plus size={16} /> {t('Lập lịch bảo dưỡng')}
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={view} onChange={setView} items={[{ id: 'due', label: t('Đến hạn trong 30 ngày') }, { id: 'all', label: t('Tất cả') }]} />
        <div className="relative min-w-64 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" placeholder={t('Tên khách, số điện thoại, địa chỉ, thiết bị…')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <div data-tour="plans-list">
        <Card>
          {list.isLoading ? (
            <Loading />
          ) : !list.data?.length ? (
            <Empty icon={<CalendarRange size={28} />} title={view === 'due' ? t('Không có lịch nào đến hạn trong 30 ngày') : t('Chưa có lịch bảo dưỡng nào')}>
              {t('Lập lịch từ phiếu đã nghiệm thu (nút Lập lịch bảo dưỡng trên phiếu) hoặc bấm Lập lịch bảo dưỡng ở trên.')}
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1 pr-3">{t('Kỳ tới')}</th>
                    <th className="py-1 pr-3">{t('Khách')}</th>
                    <th className="py-1 pr-3">{t('Thiết bị')}</th>
                    <th className="py-1 pr-3">{t('Địa chỉ')}</th>
                    <th className="py-1 pr-3">{t('Chu kỳ')}</th>
                    <th className="py-1 pr-3">{t('Phiếu')}</th>
                    <th className="py-1" />
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((p) => (
                    <tr key={p.id} className={cx('border-t border-slate-100', !p.active && 'text-slate-400')}>
                      <td className={cx('py-2 pr-3 whitespace-nowrap', p.due && p.active && 'font-semibold text-red-600')}>
                        {fmtDate(p.nextDue)}
                        {!p.active && <Badge className="ml-1">{t('Ngưng')}</Badge>}
                      </td>
                      <td className="py-2 pr-3">
                        <div>{p.customerName}</div>
                        <div className="text-xs text-slate-500">{p.customerPhone}</div>
                      </td>
                      <td className="py-2 pr-3">
                        {p.device}
                        {p.brand && <div className="text-xs text-slate-500">{p.brand}</div>}
                      </td>
                      <td className="max-w-56 py-2 pr-3">
                        <div className="truncate">{p.address}</div>
                        {p.areaName && <div className="text-xs text-slate-500">{p.areaName}</div>}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">{t('{n} tháng', { n: p.intervalMonths })}</td>
                      <td className="py-2 pr-3">
                        {p.openJob ? (
                          <Link to={`/jobs/${p.openJob.id}`} className="flex items-center gap-1 text-brand-700 hover:underline">
                            {p.openJob.code} <StatusBadge status={p.openJob.status} />
                          </Link>
                        ) : p.lastJob ? (
                          <Link to={`/jobs/${p.lastJob.id}`} className="text-xs text-slate-500 hover:underline">
                            {t('Lần trước: {code}', { code: p.lastJob.code })}
                          </Link>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        {p.active && !p.openJob && (
                          <Button size="xs" onClick={() => void makeJob(p)} loading={busy === `j${p.id}`}>
                            {t('Tạo phiếu kỳ này')}
                          </Button>
                        )}
                        <Button size="xs" variant="ghost" onClick={() => setEdit(p)}>
                          {t('Sửa')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
      {edit && <PlanForm plan={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function PlanForm({ plan: p, onClose }: { plan: PlanDto | null; onClose: () => void }) {
  const areas = useQuery({ queryKey: ['areas'], queryFn: () => api.get<NamedDto[]>('/areas') });
  const skills = useQuery({ queryKey: ['skills'], queryFn: () => api.get<NamedDto[]>('/skills') });
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.get<ServiceDto[]>('/services') });
  const [f, setF] = useState({
    customerId: p?.customerId ?? (null as string | null),
    customerName: p?.customerName ?? '',
    customerPhone: p?.customerPhone ?? '',
    address: p?.address ?? '',
    areaId: p?.areaId ?? '',
    skillId: p?.skillId ?? '',
    device: p?.device ?? '',
    brand: p?.brand ?? '',
    intervalMonths: p?.intervalMonths ?? 6,
    nextDue: p?.nextDue ?? todayIso(),
    serviceId: p?.serviceId ?? '',
    note: p?.note ?? '',
    active: p?.active ?? true,
  });
  const found = useQuery({
    queryKey: ['customers', f.customerPhone],
    queryFn: () => api.get<CustomerDto[]>(`/customers?q=${encodeURIComponent(f.customerPhone)}`),
    enabled: !p && f.customerPhone.replace(/\D/g, '').length >= 4 && !f.customerId,
  });
  const [cust, setCust] = useState<CustomerDto | null>(null);
  useEffect(() => {
    if (cust) setF((x) => ({ ...x, customerId: cust.id, customerName: cust.name, customerPhone: cust.phone, address: x.address || cust.address }));
  }, [cust]);
  const { busy, run } = useAct([['plans']]);
  const save = async () => {
    const body = { ...f, areaId: f.areaId || null, skillId: f.skillId || null, serviceId: f.serviceId || null };
    if (await run('s', () => (p ? api.put<PlanDto>(`/plans/${p.id}`, body) : api.post<PlanDto>('/plans', body)), t('Đã lưu'))) onClose();
  };
  const S = (k: 'customerName' | 'customerPhone' | 'address' | 'device' | 'brand' | 'note') => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value, ...(k === 'customerPhone' || k === 'customerName' ? { customerId: null } : {}) }),
  });
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={p ? t('Sửa lịch bảo dưỡng') : t('Lập lịch bảo dưỡng')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button onClick={() => void save()} loading={busy === 's'} disabled={!f.address.trim() || !f.device.trim() || (!f.customerId && !f.customerName.trim() && !f.customerPhone.trim())}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Số điện thoại')}>
          <Input {...S('customerPhone')} disabled={!!p} />
        </Field>
        <Field label={t('Tên khách')}>
          <Input {...S('customerName')} disabled={!!p} />
        </Field>
        {found.data && found.data.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm sm:col-span-2">
            {found.data.slice(0, 4).map((c) => (
              <li key={c.id}>
                <button className="flex w-full gap-2 px-3 py-1.5 text-left hover:bg-slate-50" onClick={() => setCust(c)}>
                  <span className="flex-1 font-medium">{c.name || t('(chưa có tên)')}</span>
                  <span className="truncate text-slate-500">{[c.phone, c.address].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Field label={t('Địa chỉ làm việc')} className="sm:col-span-2">
          <Input {...S('address')} />
        </Field>
        <Field label={t('Thiết bị hoặc hạng mục')}>
          <Input {...S('device')} />
        </Field>
        <Field label={t('Hãng, model')}>
          <Input {...S('brand')} />
        </Field>
        <Field label={t('Khu vực')}>
          <Select value={f.areaId} onChange={(e) => setF({ ...f, areaId: e.target.value })}>
            <option value="">{t('Chưa chọn')}</option>
            {(areas.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Kỹ năng cần')}>
          <Select value={f.skillId} onChange={(e) => setF({ ...f, skillId: e.target.value })}>
            <option value="">{t('Chưa chọn')}</option>
            {(skills.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Chu kỳ (tháng)')}>
          <Input type="number" min={1} max={60} value={f.intervalMonths} onChange={(e) => setF({ ...f, intervalMonths: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })} />
        </Field>
        <Field label={t('Kỳ bảo dưỡng tới')}>
          <Input type="date" value={f.nextDue} onChange={(e) => e.target.value && setF({ ...f, nextDue: e.target.value })} />
        </Field>
        <Field label={t('Công việc mặc định')} hint={t('Giá công này làm dự kiến chi phí trên phiếu.')}>
          <Select value={f.serviceId} onChange={(e) => setF({ ...f, serviceId: e.target.value })}>
            <option value="">{t('Không có')}</option>
            {(services.data ?? [])
              .filter((x) => x.active)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('Ghi chú')}>
          <Input {...S('note')} />
        </Field>
        {p && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('Đang theo dõi (bỏ chọn để ngưng)')}
          </label>
        )}
      </div>
    </Modal>
  );
}
