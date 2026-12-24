// SPDX-License-Identifier: GPL-3.0-or-later
// Tổng quan: số phiếu theo trạng thái, phiếu chưa hẹn lịch, trễ hẹn; người xem được báo cáo thấy luôn báo cáo kỳ (BR-25, BR-36).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Download, Printer } from 'lucide-react';
import { JOB_STATUS_LABELS, OPEN_STATUSES, PAY_METHOD_LABELS, PAY_METHODS, PRIORITY_LABELS, ROLE_LABELS, type JobListItemDto, type ReportDto, type ShopDto, type StatusCounts } from '@maintenance/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t, viDates } from '../lib/i18n.ts';
import { fmtDate, fmtNum, fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { PeriodPicker, presets, type Period } from '../components/PeriodPicker.tsx';
import { Button, Card, Loading, PageHeader, cx } from '../components/ui.tsx';
import { OnboardingChecklist } from '../onboarding/index.ts';
import { JobTable } from './Jobs.tsx';

export default function Dashboard() {
  const me = useApp((s) => s.me)!;
  const can = useApp((s) => s.can);
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const view = can('job.view');
  const counts = useQuery({ queryKey: ['job-counts'], queryFn: () => api.get<StatusCounts>('/jobs/counts'), enabled: view });
  const overdue = useQuery({ queryKey: ['jobs', 'dash-late'], queryFn: () => api.get<JobListItemDto[]>('/jobs?filter=late&limit=10'), enabled: view });
  const c = counts.data;
  return (
    <div className="space-y-4">
      <PageHeader title={shop.data?.name ?? 'HOLO Maintenance'} subtitle={`${me.fullName} · ${t(ROLE_LABELS[me.role])}`} />
      <OnboardingChecklist />
      {view && (
        <div data-tour="dash-status" className="grid min-h-16 grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-10 print:hidden">
          {c && (
            <>
          {OPEN_STATUSES.map((s) => (
            <Link key={s} to={`/jobs?f=${s === 'ready' ? 'ready' : s === 'quoted' ? 'quoted' : 'open'}`} className="rounded-xl border border-slate-200 bg-white px-3 py-2 hover:border-brand-300">
              <div className="truncate text-xs text-slate-500">{t(JOB_STATUS_LABELS[s])}</div>
              <div className="text-xl font-bold tabular">{c[s]}</div>
            </Link>
          ))}
          <Link to="/jobs?f=unscheduled" className={cx('rounded-xl border px-3 py-2', c.unscheduled ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white')}>
            <div className="truncate text-xs">{t('Chưa hẹn lịch')}</div>
            <div className="text-xl font-bold tabular">{c.unscheduled}</div>
          </Link>
          <Link to="/jobs?f=late" className={cx('rounded-xl border px-3 py-2', c.late ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-200 bg-white')}>
            <div className="truncate text-xs">{t('Trễ hẹn')}</div>
            <div className="text-xl font-bold tabular">{c.late}</div>
          </Link>
            </>
          )}
        </div>
      )}
      {view && !!overdue.data?.length && (
        <Card title={t('Phiếu trễ hẹn: đã qua giờ hẹn, KTV chưa check-in')} className="print:hidden">
          <JobTable rows={overdue.data} compact />
        </Card>
      )}
      {can('report.view') ? (
        <ReportSection />
      ) : (
        <Card title={t('Quy trình một phiếu việc')}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
            <li>{t('Nhận yêu cầu: khách, địa chỉ, thiết bị, lỗi, mức ưu tiên.')}</li>
            <li>{t('Điều phối hẹn lịch, chọn KTV rảnh, đúng kỹ năng và khu vực; hệ thống chặn trùng lịch.')}</li>
            <li>{t('KTV check-in tại nhà khách, khảo sát, báo giá; khách duyệt từng hạng mục.')}</li>
            <li>{t('Xuất vật tư, làm, kiểm tra; khách nghiệm thu, thu tiền; KTV check-out để ghi giờ công.')}</li>
          </ol>
        </Card>
      )}
    </div>
  );
}

/** Khối báo cáo: chọn kỳ, In, Excel và các bảng số liệu (BR-25). */
function ReportSection() {
  const [p, setP] = useState<Period>(() => presets()[2]!.p);
  const q = useQuery({ queryKey: ['report', p.from, p.to], queryFn: () => api.get<ReportDto>(`/reports?from=${p.from}&to=${p.to}`) });
  const r = q.data;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div data-tour="reports-period">
          <PeriodPicker value={p} onChange={setP} />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer size={16} /> {t('In')}
          </Button>
          <Button data-tour="reports-export" variant="outline" onClick={() => void download(`/reports/export?from=${p.from}&to=${p.to}`, 'bao-cao.xlsx').catch((e) => toast(errMsg(e), 'error'))}>
            <Download size={16} /> {t('Excel')}
          </Button>
        </div>
      </div>
      <div className="mb-3 hidden text-sm print:block">
        {fmtDate(p.from)} → {fmtDate(p.to)}
      </div>
      <div data-tour="reports-stats" className="mb-4">
      {!r ? (
        <Loading />
      ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Tile label={t('Doanh thu')} value={fmtVnd(r.revenue)} sub={r.discount ? t('đã trừ giảm giá {n}', { n: fmtVnd(r.discount) }) : undefined} strong />
            <Tile label={t('Lãi gộp')} value={fmtVnd(r.grossProfit)} sub={t('doanh thu − giá vốn vật tư')} tone={r.grossProfit < 0 ? 'red' : undefined} />
            <Tile
              label={t('Phiếu đã nghiệm thu')}
              value={fmtNum(r.done)}
              sub={t('nhận {a} · hủy {b} · không sửa {c}', { a: r.received, b: r.cancelled, c: r.notRepaired })}
            />
            <Tile
              label={t('Phản hồi trung bình')}
              value={r.avgResponseMin === null ? '—' : t('{n} phút', { n: fmtNum(r.avgResponseMin) })}
              sub={t('đúng hẹn {a} · sửa lần đầu {b}', { a: r.onTimeRate === null ? '—' : `${r.onTimeRate}%`, b: r.firstTimeFixRate === null ? '—' : `${r.firstTimeFixRate}%` })}
            />
          </div>
      )}
      </div>
      {r && (
        <div className="space-y-4">

          <div data-tour="reports-days">
            <Card title={t('Doanh thu theo ngày')}>
              <DayBars data={r.byDay} from={r.from} to={r.to} />
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div data-tour="reports-tech">
              <Card title={t('Theo kỹ thuật viên')} className="h-full">
                <table className="w-full text-sm tabular">
                  <thead className="text-right text-xs text-slate-500">
                    <tr>
                      <th className="py-1 pr-3 text-left">{t('Kỹ thuật viên')}</th>
                      <th className="pr-3">{t('Phiếu')}</th>
                      <th className="pr-3">{t('Lượt')}</th>
                      <th className="pr-3">{t('Giờ công')}</th>
                      <th className="pr-3">{t('Tiền công')}</th>
                      <th>{t('Hoa hồng')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-right">
                    {r.byTech.map((s) => (
                      <tr key={s.staffId}>
                        <td className="py-1.5 pr-3 text-left font-medium">{s.name}</td>
                        <td className="pr-3">{s.jobs}</td>
                        <td className="pr-3">{s.visits}</td>
                        <td className="pr-3">{fmtNum(Math.round(s.laborMinutes / 6) / 10)}h</td>
                        <td className="pr-3 font-semibold">{fmtVnd(s.laborRevenue)}</td>
                        <td>{fmtVnd(s.commission)}</td>
                      </tr>
                    ))}
                    {r.byTech.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-3 text-left text-slate-500">
                          {t('Không có phiếu nghiệm thu trong kỳ.')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </Card>
            </div>
            <Card title={t('Cơ cấu doanh thu')}>
              <dl className="space-y-1.5 text-sm tabular">
                <Line label={t('Tiền công')} value={fmtVnd(r.laborRevenue)} />
                <Line label={t('Vật tư')} value={fmtVnd(r.partsRevenue)} />
                <Line label={t('Phí khảo sát')} value={fmtVnd(r.inspectionFees)} />
                <Line label={`− ${t('Giảm giá')}`} value={`−${fmtVnd(r.discount)}`} muted />
                <Line label={`− ${t('Giá vốn vật tư')}`} value={`−${fmtVnd(r.partsCost)}`} muted />
                <div className="border-t border-slate-200 pt-1.5">
                  <Line label={t('Lãi gộp')} value={fmtVnd(r.grossProfit)} strong />
                </div>
              </dl>
              {r.refunds > 0 && <p className="mt-3 text-xs text-slate-500">{t('Đã hoàn tiền cho khách trong kỳ: {n}.', { n: fmtVnd(r.refunds) })}</p>}
              {r.laborCost > 0 && <p className="mt-1 text-xs text-slate-500">{t('Tiền giờ công KTV trong kỳ: {n}.', { n: fmtVnd(r.laborCost) })}</p>}
              {r.codHeld > 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  {t('KTV đang giữ tiền thu hộ chưa nộp: {n}.', { n: fmtVnd(r.codHeld) })}{' '}
                  <Link to="/cod" className="underline">
                    {t('Xem')}
                  </Link>
                </p>
              )}
            </Card>
            <Card title={t('Thời gian phản hồi theo mức ưu tiên')}>
              {r.responseByPriority.length ? (
                <ul className="divide-y divide-slate-100 text-sm tabular">
                  {r.responseByPriority.map((x) => (
                    <li key={x.priority} className="flex justify-between py-1.5">
                      <span>
                        {t(PRIORITY_LABELS[x.priority])} <span className="text-slate-400">({x.jobs})</span>
                      </span>
                      <span className="font-semibold">{t('{n} phút', { n: fmtNum(x.avgMin) })}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">{t('Chưa có phiếu nào được KTV check-in trong kỳ.')}</p>
              )}
              <p className="mt-2 text-xs text-slate-500">{t('Tính từ lúc nhận yêu cầu tới lúc KTV check-in lần đầu.')}</p>
            </Card>
            <Card title={t('Theo kỹ năng')}>
              <Bars rows={r.bySkill.map((s) => ({ label: s.name || t('Chưa chọn'), value: s.revenue, note: `×${s.jobs}` }))} empty={t('Không có số liệu.')} />
            </Card>
            <Card title={t('Theo khu vực')}>
              <Bars rows={r.byArea.map((s) => ({ label: s.name || t('Chưa chọn'), value: s.revenue, note: `×${s.jobs}` }))} empty={t('Không có số liệu.')} />
            </Card>
            <Card title={t('Lãi từng phiếu')}>
              {r.jobProfit.length ? (
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-sm tabular">
                    <thead className="text-right text-xs text-slate-500">
                      <tr>
                        <th className="py-1 pr-3 text-left">{t('Phiếu')}</th>
                        <th className="pr-3">{t('Doanh thu')}</th>
                        <th className="pr-3">{t('Vật tư')}</th>
                        <th className="pr-3">{t('Công KTV')}</th>
                        <th>{t('Lãi')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-right">
                      {r.jobProfit.slice(0, 50).map((x) => (
                        <tr key={x.id}>
                          <td className="py-1.5 pr-3 text-left">
                            <Link to={`/jobs/${x.id}`} className="text-brand-700 hover:underline">
                              {x.code}
                            </Link>
                            <div className="truncate text-xs text-slate-500">{x.device}</div>
                          </td>
                          <td className="pr-3">{fmtVnd(x.revenue)}</td>
                          <td className="pr-3">{fmtVnd(x.partsCost)}</td>
                          <td className="pr-3">{fmtVnd(x.labor)}</td>
                          <td className={cx('font-semibold', x.profit < 0 && 'text-red-600')}>{fmtVnd(x.profit)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-slate-500">{t('Không có số liệu.')}</p>
              )}
              <p className="mt-2 text-xs text-slate-500">{t('Lãi = doanh thu − giá vốn vật tư − hoa hồng và tiền giờ công KTV của phiếu.')}</p>
            </Card>
            <Card title={t('Vật tư dùng nhiều')}>
              <Bars rows={r.topParts.slice(0, 10).map((s) => ({ label: s.name, value: s.amount, note: `×${s.qty}` }))} empty={t('Không có số liệu.')} />
            </Card>
            <Card title={t('Công việc làm nhiều')}>
              <Bars rows={r.topLabor.slice(0, 10).map((s) => ({ label: s.name, value: s.amount, note: `×${s.qty}` }))} empty={t('Không có số liệu.')} />
            </Card>
            <Card title={t('Theo cách thanh toán')}>
              <Bars rows={PAY_METHODS.map((m) => ({ label: t(PAY_METHOD_LABELS[m]), value: r.byMethod[m] }))} empty="" />
            </Card>
            <Card title={t('Thu chi và lãi lỗ')}>
              <dl className="space-y-1.5 text-sm tabular">
                <Line label={t('Lãi gộp dịch vụ')} value={fmtVnd(r.grossProfit)} />
                {r.cash
                  .filter((x) => x.kind === 'in')
                  .map((x) => (
                    <Line key={'i' + x.category} label={`+ ${x.category}`} value={fmtVnd(x.amount)} muted />
                  ))}
                {r.cash
                  .filter((x) => x.kind === 'out')
                  .map((x) => (
                    <Line key={'o' + x.category} label={`− ${x.category}`} value={`−${fmtVnd(x.amount)}`} muted />
                  ))}
                <div className="border-t border-slate-200 pt-1.5">
                  <Line label={t('Lãi lỗ (đã trừ tiền giờ công)')} value={fmtVnd(r.profit)} strong />
                </div>
              </dl>
              <p className="mt-3 text-xs text-slate-500">
                {t('Hoa hồng kỹ thuật viên trong kỳ {n}: chỉ trừ vào lãi lỗ khi đã lập phiếu chi Lương.', { n: fmtVnd(r.commission) })}
                {r.newCustomers > 0 && ` ${t('Khách mới: {n}.', { n: r.newCustomers })}`}
              </p>
            </Card>
            <Card title={t('Bảo hành và lỗi lặp lại')}>
              <p className="mb-2 text-sm text-slate-600">{t('Phiếu bảo hành mở trong kỳ: {n}', { n: r.warrantyJobs })}</p>
              {r.repeatByDevice.length ? (
                <table className="w-full text-sm tabular">
                  <thead className="text-right text-xs text-slate-500">
                    <tr>
                      <th className="py-1 pr-3 text-left">{t('Thiết bị')}</th>
                      <th className="pr-3">{t('Phiếu')}</th>
                      <th>{t('Bảo hành')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-right">
                    {r.repeatByDevice.slice(0, 10).map((m) => (
                      <tr key={m.device}>
                        <td className="py-1.5 pr-3 text-left">{m.device}</td>
                        <td className="pr-3">{m.jobs}</td>
                        <td className={cx(m.warranty > 0 && 'font-semibold text-red-600')}>{m.warranty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-sm text-slate-500">{t('Không có số liệu.')}</p>
              )}
            </Card>
            <Card title={t('Vật tư sắp hết')} actions={<Link to="/parts" className="text-sm text-brand-700 hover:underline">{t('Kho vật tư')}</Link>}>
              {r.lowStock.length ? (
                <ul className="divide-y divide-slate-100 text-sm">
                  {r.lowStock.map((x) => (
                    <li key={x.id} className="flex justify-between py-1.5">
                      <span>{x.name}</span>
                      <span className="font-semibold text-red-600 tabular">
                        {x.stock} / {x.minStock}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">{t('Không có vật tư nào dưới mức tối thiểu.')}</p>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, sub, strong, tone }: { label: string; value: string; sub?: string; strong?: boolean; tone?: 'red' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={cx('mt-0.5 font-bold tabular', strong ? 'text-2xl text-brand-700' : 'text-xl text-slate-900', tone === 'red' && 'text-red-600')}>{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={muted ? 'text-slate-500' : 'text-slate-700'}>{label}</dt>
      <dd className={strong ? 'text-base font-bold' : 'font-semibold'}>{value}</dd>
    </div>
  );
}

/** Thanh ngang so sánh (một chuỗi, một màu). */
function Bars({ rows, empty }: { rows: { label: string; value: number; note?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || rows.every((r) => !r.value)) return <p className="text-sm text-slate-500">{empty || t('Không có số liệu.')}</p>;
  return (
    <ul className="space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${fmtVnd(r.value)}`}>
          <div className="mb-0.5 flex justify-between gap-2">
            <span className="truncate">
              {r.label} {r.note && <span className="text-slate-400">{r.note}</span>}
            </span>
            <span className="font-semibold tabular">{fmtVnd(r.value)}</span>
          </div>
          <div className="h-2 rounded-r bg-slate-100">
            <div className="h-2 rounded-r bg-brand-500" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Cột doanh thu theo ngày, có chú thích khi rê chuột. */
function DayBars({ data: raw, from, to }: { data: ReportDto['byDay']; from: string; to: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!raw.length) return <p className="text-sm text-slate-500">{t('Không có số liệu.')}</p>;
  const days: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); days.length <= 92 && d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const byDay = new Map(raw.map((d) => [d.day, d]));
  const data = days.length <= 92 ? days.map((day) => byDay.get(day) ?? { day, received: 0, done: 0, revenue: 0 }) : raw;
  const max = Math.max(1, ...data.map((d) => d.revenue));
  const h = hover !== null ? data[hover]! : null;
  return (
    <div>
      <div className="mb-2 h-5 text-sm text-slate-600">
        {h ? `${viDates(h.day)} · ${fmtVnd(h.revenue)} · ${t('nhận {a} phiếu, nghiệm thu {b} phiếu', { a: h.received, b: h.done })}` : t('Rê chuột vào cột để xem số liệu')}
      </div>
      <div className="flex h-40 items-end gap-[2px] border-b border-slate-200" onMouseLeave={() => setHover(null)}>
        {data.map((d, i) => (
          <div key={d.day} className="flex h-full min-w-0 flex-1 cursor-default items-end" onMouseEnter={() => setHover(i)}>
            {d.revenue > 0 && <div className={cx('mx-auto w-full max-w-10 rounded-t', hover === i ? 'bg-brand-700' : 'bg-brand-500')} style={{ height: `${Math.max(2, (d.revenue / max) * 100)}%` }} />}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-400">
        <span>{viDates(data[0]!.day)}</span>
        {data.length > 1 && <span>{viDates(data[data.length - 1]!.day)}</span>}
      </div>
    </div>
  );
}
