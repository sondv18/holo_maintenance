// SPDX-License-Identifier: GPL-3.0-or-later
// TIỀN KTV THU HỘ (BR-33): tiền mặt KTV thu tại nhà khách chưa vào két cho tới khi nộp lại.
// Nộp là nộp đủ số đang giữ; số trên màn lệch với máy chủ (vừa có khoản mới) thì báo tải lại.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { HandCoins } from 'lucide-react';
import { PAY_METHOD_LABELS, type CodDto } from '@maintenance/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtAgo, fmtDate, fmtDateTime, fmtVnd } from '../lib/format.ts';
import { useAct } from '../lib/act.ts';
import { newKey } from '../lib/live.ts';
import { Button, Card, Empty, Field, Input, Loading, Modal, PageHeader } from '../components/ui.tsx';

export default function Cod() {
  const q = useQuery({ queryKey: ['cod'], queryFn: () => api.get<CodDto>('/cod') });
  const [remit, setRemit] = useState<CodDto['staff'][number] | null>(null);
  const d = q.data;
  return (
    <div className="space-y-4">
      <PageHeader title={t('Tiền KTV thu hộ')} subtitle={t('Tiền mặt KTV thu tại nhà khách; nộp lại thì mới vào két của ngày nộp')} />
      {!d ? (
        <Loading />
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <div data-tour="cod-held">
            <Card title={t('Đang giữ')}>
              {!d.staff.length ? (
                <Empty icon={<HandCoins size={28} />} title={t('Không KTV nào đang giữ tiền thu hộ')} />
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {d.staff.map((s) => (
                    <li key={s.staffId} className="py-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{s.name}</span>
                        <span className="text-xs text-slate-500">{t('{n} khoản, cũ nhất {ago}', { n: s.count, ago: fmtAgo(s.oldestAt) })}</span>
                        <span className="ml-auto font-bold tabular">{fmtVnd(s.amount)}</span>
                        <Button size="xs" onClick={() => setRemit(s)}>
                          {t('Nhận tiền nộp')}
                        </Button>
                      </div>
                      <ul className="mt-1 space-y-0.5 pl-3 text-xs text-slate-500">
                        {d.payments
                          .filter((p) => p.staffId === s.staffId)
                          .map((p) => (
                            <li key={p.id} className="flex gap-2">
                              <Link to={`/jobs/${p.jobId}`} className="text-brand-700 hover:underline">
                                {p.jobCode}
                              </Link>
                              <span>{fmtDateTime(p.at)}</span>
                              <span>{t(PAY_METHOD_LABELS[p.method])}</span>
                              <span className="ml-auto tabular">{fmtVnd(p.amount)}</span>
                            </li>
                          ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <Card title={t('Đã nộp gần đây')}>
            {!d.remits.length ? (
              <p className="text-sm text-slate-500">{t('Chưa có lần nộp nào.')}</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {d.remits.map((r) => (
                  <li key={r.id} className="flex flex-wrap gap-2 py-1.5">
                    <span className="w-24 text-xs text-slate-500">{fmtDate(r.day)}</span>
                    <span className="font-medium">{r.name}</span>
                    {r.note && <span className="text-slate-500">· {r.note}</span>}
                    <span className="ml-auto font-semibold tabular">{fmtVnd(r.amount)}</span>
                    <span className="w-full text-xs text-slate-400 sm:w-auto">{r.by}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
      {remit && <RemitDialog s={remit} onClose={() => setRemit(null)} />}
    </div>
  );
}

function RemitDialog({ s, onClose }: { s: CodDto['staff'][number]; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [key] = useState(newKey);
  const { busy, run } = useAct([['cod'], ['cash'], ['report'], ['jobs'], ['job']]);
  return (
    <Modal
      open
      onClose={onClose}
      title={t('Nhận tiền {name} nộp', { name: s.name })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button
            loading={busy === 'r'}
            onClick={async () => {
              if (await run('r', () => api.post<CodDto>('/cod/remit', { clientKey: key, staffId: s.staffId, amount: s.amount, note }), t('Đã nhận tiền nộp'))) onClose();
            }}
          >
            {t('Đã nhận {n}', { n: fmtVnd(s.amount) })}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-600">{t('Đếm đủ {n} tiền mặt rồi bấm xác nhận. Số tiền vào két của hôm nay.', { n: fmtVnd(s.amount) })}</p>
      <Field label={t('Ghi chú')}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </Modal>
  );
}
