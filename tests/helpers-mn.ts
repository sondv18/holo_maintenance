// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ liệu dựng sẵn cho test nghiệp vụ: cơ sở, tài khoản theo vai trò, KTV có kỹ năng / khu vực, công, vật tư.
import { randomUUID } from 'node:crypto';
import { Client, makeApp, setupOwner, type TestApp } from './helpers.ts';

export const DAY = '2026-12-15';
export const HOUR = 3_600_000;
export const MIN = 60_000;
export const DAY_MS = 86_400_000;
/** 09:00 ngày 15/12/2026 giờ Việt Nam. */
export const T0 = Date.UTC(2026, 11, 15, 2, 0, 0);
export const key = () => randomUUID();

export interface World {
  t: TestApp;
  owner: Client;
  disp: Client;
  techAn: Client;
  techBinh: Client;
  keeper: Client;
  staff: Record<'An' | 'Binh' | 'Cuong', string>;
  skill: Record<'dieuhoa' | 'dien', string>;
  area: Record<'DongDa' | 'CauGiay', string>;
  svc: Record<'vesinh' | 'thaytu', string>;
  part: Record<'block' | 'tu', string>;
  clock: { now: number };
}

export async function makeWorld(): Promise<World> {
  const clock = { now: T0 };
  const t = await makeApp();
  (t.ctx.opts as { now?: () => number }).now = () => clock.now++;
  const owner = await setupOwner(t.app);
  await owner.ok('PUT', '/shop', { name: 'Bảo Trì Thử', timezone: 'Asia/Ho_Chi_Minh', inspectionFee: 50000, travelBufferMin: 30 });
  const users: Record<string, string> = {};
  for (const [u, role] of [
    ['dieuphoi', 'dispatcher'],
    ['thoan', 'tech'],
    ['thobinh', 'tech'],
    ['thukho', 'storekeeper'],
  ] as const)
    users[u] = (await owner.ok('POST', '/users', { username: u, fullName: u, role, password: 'matkhau123' })).id;
  const skill = {
    dieuhoa: (await owner.ok('POST', '/skills', { name: 'Điều hòa (thử)' })).id,
    dien: (await owner.ok('POST', '/skills', { name: 'Điện dân dụng (thử)' })).id,
  };
  const area = { DongDa: (await owner.ok('POST', '/areas', { name: 'Đống Đa' })).id, CauGiay: (await owner.ok('POST', '/areas', { name: 'Cầu Giấy' })).id };
  const staff = {
    An: (await owner.ok('POST', '/staff', { name: 'An', userId: users.thoan, skillIds: [skill.dieuhoa], areaIds: [area.DongDa], hourlyRate: 60000 })).id,
    Binh: (await owner.ok('POST', '/staff', { name: 'Bình', userId: users.thobinh, skillIds: [skill.dien], areaIds: [area.CauGiay], hourlyRate: 40000 })).id,
    Cuong: (await owner.ok('POST', '/staff', { name: 'Cường', skillIds: [skill.dieuhoa], areaIds: [area.CauGiay] })).id,
  };
  const svc = {
    vesinh: (await owner.ok('POST', '/services', { name: 'Công vệ sinh điều hòa', price: 200000, commissionKind: 'percent', commissionValue: 30, warrantyDays: 30 })).id,
    thaytu: (await owner.ok('POST', '/services', { name: 'Công thay tụ', price: 100000, commissionKind: 'fixed', commissionValue: 20000, warrantyDays: 0 })).id,
  };
  const part = {
    block: (await owner.ok('POST', '/parts', { sku: 'BLOCK-9K', name: 'Block máy nén 9000BTU', price: 1500000, minStock: 1, warrantyDays: 90 })).id,
    tu: (await owner.ok('POST', '/parts', { sku: 'TU-35', name: 'Tụ đề 35µF', price: 500000, minStock: 2, warrantyDays: 180 })).id,
  };
  await owner.ok('POST', '/stock/in', { clientKey: key(), partId: part.block, qty: 3, unitCost: 1000000 });
  const login = async (u: string) => {
    const c = new Client(t.app);
    await c.login(u, 'matkhau123');
    return c;
  };
  return { t, owner, disp: await login('dieuphoi'), techAn: await login('thoan'), techBinh: await login('thobinh'), keeper: await login('thukho'), staff, skill, area, svc, part, clock };
}

export const ok = async (p: Promise<{ statusCode: number; body: string; json: () => any }>) => {
  const r = await p;
  if (r.statusCode >= 300) throw new Error(`${r.statusCode} ${r.body}`);
  return r.json();
};
export const code = async (p: Promise<{ statusCode: number }>) => (await p).statusCode;

export const newJob = (w: World, c: Client, body: Record<string, unknown> = {}) =>
  c.req('POST', '/jobs', {
    clientKey: key(),
    customerName: 'Chị Lan',
    customerPhone: '0901 234 567',
    address: '12 ngõ 5 Láng Hạ',
    areaId: w.area.DongDa,
    skillId: w.skill.dieuhoa,
    device: 'Điều hòa phòng ngủ',
    brand: 'Daikin',
    serial: 'DK 1234 567',
    issue: 'Chảy nước, không mát',
    ...body,
  });

/** Báo giá chuẩn: block máy nén (vật tư) + công vệ sinh của An. */
export const quoteStd = (w: World, c: Client, id: string, from = 'new', extra: Record<string, unknown> = {}) =>
  c.req('POST', `/jobs/${id}/quote`, {
    from,
    diagnosis: 'Block yếu, dàn bẩn',
    lines: [
      { kind: 'part', partId: w.part.block, qty: 1 },
      { kind: 'labor', serviceId: w.svc.vesinh, qty: 1 },
    ],
    ...extra,
  });
export const approveAll = async (w: World, c: Client, id: string) => {
  const j = await w.owner.ok('GET', `/jobs/${id}`);
  const pending = j.lines.filter((l: any) => l.state === 'pending').map((l: any) => l.id);
  return c.req('POST', `/jobs/${id}/approve`, { from: 'quoted', approve: pending, channel: 'phone' });
};
export const issueAll = async (w: World, c: Client, id: string) => {
  const j = await w.owner.ok('GET', `/jobs/${id}`);
  for (const l of j.lines.filter((x: any) => x.kind === 'part' && x.state === 'approved' && x.issuedQty < x.qty))
    await ok(c.req('POST', `/jobs/${id}/issue`, { clientKey: key(), lineId: l.id, qty: l.qty - l.issuedQty }));
};
export const status = (c: Client, id: string, from: string, to: string, body: Record<string, unknown> = {}) => c.req('POST', `/jobs/${id}/status`, { from, to, ...body });
/** Đi trọn từ báo giá tới Chờ nghiệm thu. */
export const toReady = async (w: World, id: string, from = 'new') => {
  await ok(quoteStd(w, w.owner, id, from));
  await ok(approveAll(w, w.disp, id));
  await issueAll(w, w.techAn, id);
  await ok(status(w.techAn, id, 'working', 'checking'));
  await ok(status(w.techAn, id, 'checking', 'ready'));
};
export const accept = (c: Client, id: string, payments: { method: string; amount: number; collectorStaffId?: string }[], extra: Record<string, unknown> = {}) =>
  c.req('POST', `/jobs/${id}/accept`, { clientKey: key(), from: 'ready', payments, signerName: 'Chị Lan', ...extra });
/** Hẹn một lượt đến. */
export const visit = (c: Client, jobId: string, startAt: number, minutes: number, staffIds: string[], extra: Record<string, unknown> = {}) =>
  c.req('POST', `/jobs/${jobId}/visits`, { clientKey: key(), kind: 'survey', startAt, endAt: startAt + minutes * MIN, staffIds, ...extra });
