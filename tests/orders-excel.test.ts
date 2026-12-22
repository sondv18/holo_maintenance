// SPDX-License-Identifier: GPL-3.0-or-later
// Excel phiếu việc hằng ngày: tùy chọn trong Cài đặt, mặc định bật, giữ 5 bản gần nhất.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { FastifyInstance } from 'fastify';
import { Db } from '../apps/server/src/db/database.ts';
import { AppContext } from '../apps/server/src/core/context.ts';
import { buildApp } from '../apps/server/src/http/app.ts';
import { exportOrdersExcel, ordersExcelDir, runDailyOrdersExcel } from '../apps/server/src/app/ordersExcel.ts';
import { Client, setupOwner } from './helpers.ts';

// exceljs là phụ thuộc của apps/server, nạp từ đó để đọc lại file đã xuất.
const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs') as typeof import('exceljs');
const DAY = 86_400_000;
let dir: string;
let app: FastifyInstance;
let ctx: AppContext;
let owner: Client;
let clock = 0;
const key = () => randomUUID();

beforeEach(async () => {
  delete process.env.MN_BACKUP_DIR;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mn-xl-'));
  clock = Date.UTC(2026, 11, 15, 2, 0, 0); // 9:00 sáng 15/12 giờ Việt Nam
  const db = new Db(':memory:');
  db.migrate();
  ctx = new AppContext(db, { dataDir: dir, version: 'test', masterKey: randomBytes(32), now: () => clock });
  app = await buildApp(ctx);
  owner = await setupOwner(app);
  await owner.ok('PUT', '/shop', { name: 'Bảo Trì Thử', timezone: 'Asia/Ho_Chi_Minh', inspectionFee: 50000 });
});
afterEach(async () => {
  await app.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** Một phiếu việc, báo giá công 200.000 khách duyệt, đặt cọc 100.000; một phiếu bị hủy. */
async function dayWork() {
  const svc = (await owner.ok('POST', '/services', { name: 'Công vệ sinh điều hòa', price: 200000, commissionKind: 'percent', commissionValue: 30, warrantyDays: 30 })).id;
  const base = { customerName: 'Chị Lan', customerPhone: '0901234567', address: '12 ngõ 5 Láng Hạ', device: 'Điều hòa phòng ngủ', brand: 'Daikin', issue: 'Chảy nước' };
  const a = (await owner.ok('POST', '/jobs', { clientKey: key(), ...base })).job;
  await owner.ok('POST', `/jobs/${a.id}/quote`, { from: 'new', diagnosis: 'Dàn bẩn', lines: [{ kind: 'labor', serviceId: svc, qty: 1 }] });
  const lineIds = (await owner.ok('GET', `/jobs/${a.id}`)).lines.map((l: any) => l.id);
  await owner.ok('POST', `/jobs/${a.id}/approve`, { from: 'quoted', approve: lineIds, channel: 'on_site' });
  await owner.ok('POST', `/jobs/${a.id}/payments`, { clientKey: key(), method: 'cash', amount: 100000 });
  const b = (await owner.ok('POST', '/jobs', { clientKey: key(), ...base, model: 'Galaxy A5', brand: 'Samsung' })).job;
  await owner.ok('POST', `/jobs/${b.id}/cancel`, { reason: 'Khách đổi ý' });
  return { a, b };
}

describe('Excel đơn hàng hằng ngày', () => {
  it('mặc định bật; hôm nay chưa xuất, qua ngày thì xuất đúng 1 file có phiếu, dòng dịch vụ, thu tiền; chạy lại không trùng', async () => {
    expect((await owner.ok('GET', '/admin/orders-excel')).enabled).toBe(true);
    const { a } = await dayWork();
    expect(await runDailyOrdersExcel(ctx)).toEqual([]); // ngày đang làm chưa xuất
    clock += DAY;
    expect(await runDailyOrdersExcel(ctx)).toEqual(['DonHang_2026-12-15.xlsx']);
    expect(await runDailyOrdersExcel(ctx)).toEqual([]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(ordersExcelDir(ctx), 'DonHang_2026-12-15.xlsx'));
    const jobs = wb.getWorksheet('Phiếu việc')!;
    expect(jobs.rowCount).toBe(3);
    const r1 = jobs.getRow(2);
    expect(r1.getCell(1).value).toBe(a.code);
    expect(r1.getCell(2).value).toBe('09:00 15/12/2026');
    expect(r1.getCell(3).value).toBe('Tiếp nhận, Thu/hoàn tiền');
    expect(r1.getCell(8).value).toBe('12 ngõ 5 Láng Hạ');
    expect(r1.getCell(12).value).toBe(200000); // Tiền công & vật tư đã duyệt
    expect(r1.getCell(15).value).toBe(100000); // Thu trong ngày
    expect(r1.getCell(12).numFmt).toBe('#,##0');
    const r2 = jobs.getRow(3);
    expect(r2.getCell(4).value).toBe('Đã hủy');
    expect(r2.getCell(18).value).toBe('Lý do hủy: Khách đổi ý');
    const lines = wb.getWorksheet('Công & vật tư')!;
    expect(lines.rowCount).toBe(2);
    expect(lines.getRow(2).getCell(3).value).toBe('Công vệ sinh điều hòa');
    const pays = wb.getWorksheet('Thu tiền')!;
    expect(pays.rowCount).toBe(2);
    expect(pays.getRow(2).getCell(3).value).toBe('Đặt cọc');
    expect(pays.getRow(2).getCell(4).value).toBe('Tiền mặt');
    expect(pays.getRow(2).getCell(5).value).toBe(100000);
  });

  it('API liệt kê và tải về; điều phối không có quyền; tên file lạ bị chặn', async () => {
    await dayWork();
    clock += DAY;
    await runDailyOrdersExcel(ctx);
    owner = new Client(app);
    await owner.login('owner', 'owner12345');
    const list = await owner.ok('GET', '/admin/orders-excel');
    expect(list.keep).toBe(5);
    expect(list.items.map((f: any) => f.name)).toEqual(['DonHang_2026-12-15.xlsx']);
    const dl = await owner.req('GET', '/admin/orders-excel/DonHang_2026-12-15.xlsx/download');
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-type']).toContain('spreadsheetml');
    expect((await owner.req('GET', '/admin/orders-excel/..%2Fmaintenance.db/download')).statusCode).toBe(422);
    expect((await owner.req('GET', '/admin/orders-excel/DonHang_2026-12-01.xlsx/download')).statusCode).toBe(404);
    await owner.ok('POST', '/users', { username: 'thungan', fullName: 'Điều Phối', role: 'dispatcher', password: 'matkhau123' });
    const cashier = new Client(app);
    await cashier.login('thungan', 'matkhau123');
    expect((await cashier.req('GET', '/admin/orders-excel')).statusCode).toBe(403);
    expect((await cashier.req('GET', '/admin/orders-excel/DonHang_2026-12-15.xlsx/download')).statusCode).toBe(403);
    expect((await cashier.req('PUT', '/admin/orders-excel', { enabled: false })).statusCode).toBe(403);
  });

  it('giữ 5 bản gần nhất, không xóa file khác; máy tắt nhiều ngày thì xuất bù tối đa 5 ngày', async () => {
    await dayWork();
    const xl = ordersExcelDir(ctx);
    for (let d = 1; d <= 6; d++) fs.writeFileSync(path.join(xl, `DonHang_2026-12-0${d}.xlsx`), 'x');
    fs.writeFileSync(path.join(xl, 'ghi-chu.txt'), 'không phải file Excel đơn, không được xóa');
    expect(await exportOrdersExcel(ctx, '2026-12-15')).toBe('DonHang_2026-12-15.xlsx');
    const kept = fs.readdirSync(xl).filter((f) => f.startsWith('DonHang_')).sort();
    expect(kept).toEqual(['DonHang_2026-12-03.xlsx', 'DonHang_2026-12-04.xlsx', 'DonHang_2026-12-05.xlsx', 'DonHang_2026-12-06.xlsx', 'DonHang_2026-12-15.xlsx']);
    expect(fs.existsSync(path.join(xl, 'ghi-chu.txt'))).toBe(true);
    // Tắt máy 10 ngày: chỉ xét 5 ngày gần nhất (đều không có phiếu nên không tạo file), không xuất trùng lần sau
    clock += 10 * DAY;
    expect(await runDailyOrdersExcel(ctx)).toEqual([]);
    expect(ctx.getMeta('orders_excel_last_day')).toBe('2026-12-24');
  });

  it('ngày không có phiếu không tạo file; tắt tùy chọn thì không xuất', async () => {
    expect(await exportOrdersExcel(ctx, '2026-12-15')).toBeNull();
    expect((await owner.ok('PUT', '/admin/orders-excel', { enabled: false })).enabled).toBe(false);
    expect((await owner.ok('GET', '/admin/orders-excel')).enabled).toBe(false);
    await dayWork();
    clock += DAY;
    expect(await runDailyOrdersExcel(ctx)).toEqual([]);
    expect(fs.readdirSync(ordersExcelDir(ctx))).toEqual([]);
  });
});
