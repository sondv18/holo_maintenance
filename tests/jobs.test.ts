// SPDX-License-Identifier: GPL-3.0-or-later
// Phiếu việc tại nhà khách (BR-01 đến BR-25), tiền công (TC-), kho vật tư. Tên test theo mã quy tắc ở docs/02-dac-ta.md.
// Điều phối, lịch hẹn, giờ công, bảo dưỡng định kỳ, tiền KTV thu hộ: tests/dispatch.test.ts.
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DAY, DAY_MS, HOUR, accept, approveAll, code, issueAll, key, makeWorld, newJob, ok, quoteStd, status, toReady, visit, type World } from './helpers-mn.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterEach(async () => {
  await w.t.app.close();
});

describe('nhận yêu cầu', () => {
  it('BR-01 bắt buộc khách, địa chỉ, thiết bị, lỗi; khách cũ nhận theo số điện thoại', async () => {
    expect(await code(newJob(w, w.disp, { customerName: '', customerPhone: '' }))).toBe(422);
    expect(await code(newJob(w, w.disp, { address: '' }))).toBe(422);
    expect(await code(newJob(w, w.disp, { device: '' }))).toBe(422);
    expect(await code(newJob(w, w.disp, { issue: '' }))).toBe(422);
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(newJob(w, w.disp, { customerName: 'Lan', serial: '', address: '30 Thái Hà' }))).job;
    expect(a.customerId).toBe(b.customerId);
    expect(a.customerPhone).toBe('0901234567');
    expect(a.serial).toBe('DK1234567');
    expect(a.status).toBe('new');
    expect(a.inspectionFee).toBe(50000);
    expect(a).toMatchObject({ areaName: 'Đống Đa', skillName: 'Điều hòa (thử)', priority: 'normal' });
    // địa chỉ đầu tiên lưu vào hồ sơ khách
    expect((await w.owner.ok('GET', `/customers/${a.customerId}`)).address).toBe('12 ngõ 5 Láng Hạ');
  });

  it('BR-01 cảnh báo thiết bị (serial) đang có phiếu chưa xong', async () => {
    await ok(newJob(w, w.disp));
    const r = await ok(newJob(w, w.disp));
    expect(r.warnings.join(' ')).toContain('BT-261215-001');
  });

  it('BR-02 mã phiếu theo ngày BT-yyMMdd-NNN', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(newJob(w, w.disp, { serial: '' }))).job;
    expect(a.code).toBe('BT-261215-001');
    expect(b.code).toBe('BT-261215-002');
  });

  it('BR-03 gửi lại cùng clientKey không tạo phiếu, không cọc hai lần', async () => {
    const body = { clientKey: key(), customerName: 'Minh', address: '1 Phố Huế', device: 'Bình nóng lạnh', issue: 'Không nóng', deposit: { method: 'cash', amount: 100000 } };
    const a = await ok(w.disp.req('POST', '/jobs', body));
    const b = await ok(w.disp.req('POST', '/jobs', body));
    expect(b.job.id).toBe(a.job.id);
    expect(b.job.paid).toBe(100000);
    expect((await w.owner.ok('GET', '/jobs?filter=all')).length).toBe(1);
  });

  it('BR-04 khu vực, kỹ năng phải có trong danh mục; mức ưu tiên và giờ khách mong đến lưu đúng', async () => {
    expect(await code(newJob(w, w.disp, { areaId: 'khong-co' }))).toBe(404);
    expect(await code(newJob(w, w.disp, { skillId: 'khong-co' }))).toBe(404);
    const want = Date.UTC(2026, 11, 15, 7, 30);
    const j = (await ok(newJob(w, w.disp, { priority: 'urgent', requestedAt: want, accessNote: 'Gửi xe tầng hầm' }))).job;
    expect([j.priority, j.requestedAt, j.accessNote]).toEqual(['urgent', want, 'Gửi xe tầng hầm']);
    expect((await w.owner.ok('GET', '/jobs?priority=urgent')).map((x: any) => x.id)).toEqual([j.id]);
    expect((await w.owner.ok('GET', `/jobs?area=${w.area.CauGiay}`)).length).toBe(0);
  });

  it('BR-05 ảnh trước / trong / sau khi làm: đúng định dạng, tối đa 8 ảnh, xem lại được', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/photos`, { dataUrl: 'data:image/gif;base64,R0lGOD' }))).toBe(422);
    let last: any;
    for (let k = 0; k < 8; k++) last = await ok(w.techAn.req('POST', `/jobs/${j.id}/photos`, { kind: k < 4 ? 'before' : 'after', dataUrl: png, caption: `Góc ${k}` }));
    expect(last.photos.length).toBe(8);
    expect(last.photos.at(-1).kind).toBe('after');
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/photos`, { dataUrl: png }))).toBe(422);
    const img = await w.disp.req('GET', `/jobs/${j.id}/photos/${last.photos[0].id}`);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
  });
});

describe('trạng thái và lịch sử', () => {
  it('BR-06 chỉ chuyển theo bảng, sai trạng thái đang thấy thì báo xung đột', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    expect(await code(status(w.techAn, j.id, 'new', 'checking'))).toBe(422);
    expect(await code(status(w.techAn, j.id, 'new', 'surveying'))).toBe(422);
    await ok(visit(w.disp, j.id, w.clock.now + HOUR, 60, [w.staff.An]));
    await ok(status(w.techAn, j.id, 'scheduled', 'surveying'));
    // máy khác vẫn thấy "Đã hẹn lịch"
    expect(await code(status(w.techAn, j.id, 'scheduled', 'surveying'))).toBe(409);
    expect(await code(quoteStd(w, w.owner, j.id, 'scheduled'))).toBe(409);
    // chưa kiểm tra thì không sang Chờ nghiệm thu (trừ khi báo không sửa được)
    await ok(quoteStd(w, w.owner, j.id, 'surveying'));
    await ok(approveAll(w, w.disp, j.id));
    await issueAll(w, w.techAn, j.id);
    expect(await code(status(w.techAn, j.id, 'working', 'ready'))).toBe(422);
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/status`, { from: 'working', to: 'checking' }))).toBe(403);
  });

  it('BR-07 mọi thay đổi ghi lịch sử: người, thời điểm, từ → tới; sửa phiếu cần lý do', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(visit(w.disp, j.id, w.clock.now + HOUR, 60, [w.staff.An]));
    await ok(status(w.techAn, j.id, 'scheduled', 'surveying', { note: 'Bắt đầu đo' }));
    await ok(w.owner.req('POST', `/jobs/${j.id}/notes`, { note: 'Khách gọi hỏi' }));
    const x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.events.map((e: any) => e.kind)).toEqual(['create', 'visit', 'status', 'note']);
    expect(x.events[1]).toMatchObject({ fromStatus: 'new', toStatus: 'scheduled', by: 'dieuphoi' });
    expect(x.events[2]).toMatchObject({ fromStatus: 'scheduled', toStatus: 'surveying', note: 'Bắt đầu đo', by: 'thoan' });
    const edit = await ok(
      w.disp.req('PUT', `/jobs/${j.id}`, { customerName: 'Chị Lan', customerPhone: '0901234567', address: '12 ngõ 5 Láng Hạ', device: 'Điều hòa phòng khách', issue: 'Chảy nước', reason: 'Ghi nhầm phòng' }),
    );
    expect(edit.device).toBe('Điều hòa phòng khách');
    expect(edit.events.at(-1)).toMatchObject({ kind: 'edit', note: 'Ghi nhầm phòng' });
    expect(await code(w.disp.req('PUT', `/jobs/${j.id}`, { customerName: 'A', address: 'B', device: 'X', issue: 'Y', reason: '' }))).toBe(422);
  });

  it('tìm theo số điện thoại, serial, địa chỉ, mã phiếu; lọc theo KTV; xuất Excel', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    await ok(newJob(w, w.disp, { customerName: 'Anh Tú', customerPhone: '0988000111', address: '88 Trần Duy Hưng', device: 'Máy bơm', serial: 'SN-PUMP9' }));
    expect((await w.owner.ok('GET', '/jobs?q=234567')).map((x: any) => x.id)).toEqual([a.id]);
    expect((await w.owner.ok('GET', '/jobs?q=SN-PUMP9')).length).toBe(1);
    expect((await w.owner.ok('GET', `/jobs?q=${encodeURIComponent('Trần Duy')}`)).length).toBe(1);
    expect((await w.owner.ok('GET', `/jobs?q=${a.code}`)).length).toBe(1);
    await ok(w.owner.req('POST', `/jobs/${a.id}/assign`, { techStaffId: w.staff.An }));
    expect((await w.techAn.ok('GET', '/jobs?filter=mine')).map((x: any) => x.id)).toEqual([a.id]);
    const x = await w.owner.req('GET', '/jobs/export?filter=all');
    expect(x.statusCode).toBe(200);
    expect(x.headers['content-type']).toContain('spreadsheetml');
  });
});

describe('báo giá và duyệt', () => {
  it('BR-08 giá máy chủ tính; sửa giá cần quyền; công tự nhập phải có giá', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/quote`, { from: 'new', lines: [{ kind: 'part', partId: w.part.block, qty: 1, price: 900000 }] }))).toBe(403);
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/quote`, { from: 'new', lines: [{ kind: 'labor', name: 'Đi lại ống đồng', qty: 1 }] }))).toBe(422);
    const q = await ok(
      w.techAn.req('POST', `/jobs/${j.id}/quote`, {
        from: 'new',
        lines: [
          { kind: 'part', partId: w.part.block, qty: 1 },
          { kind: 'labor', serviceId: w.svc.vesinh, qty: 1 },
          { kind: 'labor', name: 'Đi lại ống đồng', qty: 1, price: 150000 },
        ],
      }),
    );
    expect(q.status).toBe('quoted');
    expect(q.pendingAmount).toBe(1500000 + 200000 + 150000);
    expect(q.lines.find((l: any) => l.kind === 'labor').staffId).toBe(w.staff.An);
    expect(q.lines.find((l: any) => l.kind === 'part').warrantyDays).toBe(90);
  });

  it('BR-09 khách duyệt từng hạng mục; chưa duyệt thì không xuất vật tư', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const q = await ok(quoteStd(w, w.owner, j.id));
    const [p, l] = q.lines;
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/issue`, { clientKey: key(), lineId: p.id, qty: 1 }))).toBe(422);
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/approve`, { from: 'quoted', approve: [p.id] }))).toBe(422);
    expect(await code(w.keeper.req('POST', `/jobs/${j.id}/approve`, { from: 'quoted', approve: [p.id], decline: [l.id] }))).toBe(403);
    // KTV ghi nhận khách duyệt ngay tại nhà khách
    const a = await ok(w.techAn.req('POST', `/jobs/${j.id}/approve`, { from: 'quoted', approve: [p.id], decline: [l.id], channel: 'on_site', note: 'Khách tự vệ sinh' }));
    expect(a.status).toBe('working');
    expect(a.approvedAmount).toBe(1500000);
    expect(a.due).toBe(1500000);
    expect(a.events.at(-1)).toMatchObject({ kind: 'approve', fromStatus: 'quoted', toStatus: 'working' });
  });

  it('BR-08 phát sinh: báo giá bổ sung, dòng đã duyệt giữ nguyên, chờ duyệt lại', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toReady(w, j.id);
    await ok(status(w.techAn, j.id, 'ready', 'working', { note: 'Phát hiện tụ phồng' }));
    const q2 = await ok(w.owner.req('POST', `/jobs/${j.id}/quote`, { from: 'working', diagnosis: 'Tụ phồng', lines: [{ kind: 'part', partId: w.part.tu, qty: 1 }] }));
    expect(q2.quoteRound).toBe(2);
    expect(q2.status).toBe('quoted');
    expect(q2.lines.filter((l: any) => l.state === 'approved').length).toBe(2);
    // tụ hết hàng: duyệt xong phải chờ vật tư, hẹn lại
    const a = await ok(approveAll(w, w.disp, j.id));
    expect(a.status).toBe('waiting_parts');
    expect(a.approvedAmount).toBe(2200000);
  });

  it('BR-10 khách từ chối hết: chờ nghiệm thu, không sửa, thu phí khảo sát', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const q = await ok(quoteStd(w, w.owner, j.id));
    const d = await ok(w.disp.req('POST', `/jobs/${j.id}/approve`, { from: 'quoted', decline: q.lines.map((l: any) => l.id) }));
    expect(d.status).toBe('ready');
    expect(d.result).toBe('not_repaired');
    expect(d.due).toBe(50000);
    expect(await code(accept(w.disp, j.id, [{ method: 'cash', amount: 1 }]))).toBe(422);
    const done = await ok(accept(w.disp, j.id, [{ method: 'cash', amount: 50000 }]));
    expect(done.status).toBe('done');
    expect(done.lines.every((l: any) => l.warrantyUntil === null)).toBe(true);
  });

  it('BR-10 không sửa được: phải hoàn vật tư đã xuất trước', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(quoteStd(w, w.owner, j.id));
    await ok(approveAll(w, w.disp, j.id));
    await issueAll(w, w.techAn, j.id);
    expect(await code(status(w.techAn, j.id, 'working', 'ready', { notRepaired: true }))).toBe(422);
    const x = await w.owner.ok('GET', `/jobs/${j.id}`);
    const pl = x.lines.find((l: any) => l.kind === 'part');
    await ok(w.techAn.req('POST', `/jobs/${j.id}/return`, { lineId: pl.id, qty: 1, reason: 'Hỏng bo mạch, không thay block' }));
    const r = await ok(status(w.techAn, j.id, 'working', 'ready', { notRepaired: true, note: 'Hỏng bo mạch' }));
    expect(r.result).toBe('not_repaired');
    expect(r.due).toBe(50000);
    expect(r.lines.every((l: any) => l.state === 'declined')).toBe(true);
  });

  it('BR-21 giảm giá cần quyền và lý do, không quá tiền báo giá', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    expect(await code(quoteStd(w, w.techAn, j.id, 'new', { discount: 100000, discountReason: 'Khách quen' }))).toBe(403);
    expect(await code(quoteStd(w, w.owner, j.id, 'new', { discount: 100000 }))).toBe(422);
    expect(await code(quoteStd(w, w.owner, j.id, 'new', { discount: 9000000, discountReason: 'x' }))).toBe(422);
    const q = await ok(quoteStd(w, w.owner, j.id, 'new', { discount: 100000, discountReason: 'Khách quen' }));
    expect(q.discount).toBe(100000);
    const a = await ok(approveAll(w, w.disp, j.id));
    expect(a.due).toBe(1600000);
    expect(w.t.ctx.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'job.discount'")!.n).toBe(1);
  });
});

describe('vật tư theo phiếu', () => {
  it('BR-11 xuất đúng dòng đã duyệt, không vượt số lượng, không âm kho, chốt giá vốn', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/quote`, { from: 'new', lines: [{ kind: 'part', partId: w.part.block, qty: 4 }] }));
    const a = await ok(approveAll(w, w.disp, j.id));
    expect(a.status).toBe('waiting_parts');
    const line = a.lines[0];
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/issue`, { clientKey: key(), lineId: line.id, qty: 4 }))).toBe(409);
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/issue`, { clientKey: key(), lineId: line.id, qty: 5 }))).toBe(422);
    const k = key();
    await ok(w.techAn.req('POST', `/jobs/${j.id}/issue`, { clientKey: k, lineId: line.id, qty: 3 }));
    // BR-03: gửi lại không xuất hai lần
    await ok(w.techAn.req('POST', `/jobs/${j.id}/issue`, { clientKey: k, lineId: line.id, qty: 3 }));
    const parts = await w.owner.ok('GET', '/parts');
    expect(parts.find((p: any) => p.id === w.part.block).stock).toBe(0);
    // nhập thêm rồi xuất nốt: tự chuyển Đang làm
    await w.keeper.ok('POST', '/stock/in', { clientKey: key(), partId: w.part.block, qty: 2, unitCost: 1300000 });
    const done = await ok(w.keeper.req('POST', `/jobs/${j.id}/issue`, { clientKey: key(), lineId: line.id, qty: 1 }));
    expect(done.status).toBe('working');
    expect(done.lines[0].cost).toBe(3 * 1000000 + 1300000);
    expect(done.partsCost).toBe(4300000);
  });

  it('BR-12 BR-20 hoàn vật tư thừa về kho; hủy phiếu cần quyền, tự hoàn hết', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(quoteStd(w, w.owner, j.id));
    await ok(approveAll(w, w.disp, j.id));
    await issueAll(w, w.techAn, j.id);
    let stock = (await w.owner.ok('GET', '/parts')).find((p: any) => p.id === w.part.block).stock;
    expect(stock).toBe(2);
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách đổi ý' }))).toBe(403);
    const c = await ok(w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách đổi ý' }));
    expect(c.status).toBe('cancelled');
    expect(c.lines[0].issuedQty).toBe(0);
    stock = (await w.owner.ok('GET', '/parts')).find((p: any) => p.id === w.part.block).stock;
    expect(stock).toBe(3);
    const moves = await w.keeper.ok('GET', `/stock/moves?part=${w.part.block}`);
    expect(moves.map((m: any) => m.kind)).toEqual(['return', 'issue', 'in']);
  });

  it('BR-13 giá vốn bình quân khi nhập; kiểm kê điều chỉnh có lý do', async () => {
    await w.keeper.ok('POST', '/stock/in', { clientKey: key(), partId: w.part.block, qty: 1, unitCost: 1400000 });
    let p = (await w.keeper.ok('GET', '/parts')).find((x: any) => x.id === w.part.block);
    expect(p.cost).toBe(1100000);
    expect(p.stock).toBe(4);
    expect(await code(w.keeper.req('POST', '/stock/adjust', { partId: w.part.block, counted: 3, reason: '' }))).toBe(422);
    p = await w.keeper.ok('POST', '/stock/adjust', { partId: w.part.block, counted: 3, reason: 'Kiểm kê thiếu 1' });
    expect(p.stock).toBe(3);
    // KTV không thấy giá vốn, không nhập kho
    expect((await w.techAn.ok('GET', '/parts')).find((x: any) => x.id === w.part.block).cost).toBe(0);
    expect(await code(w.techAn.req('POST', '/stock/in', { clientKey: key(), partId: w.part.block, qty: 1, unitCost: 1 }))).toBe(403);
  });
});

describe('phân KTV, nghiệm thu, tiền', () => {
  it('BR-14 đổi KTV chính: dòng công chuyển theo, ghi lịch sử', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    await ok(quoteStd(w, w.owner, j.id));
    const x = await ok(w.disp.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.Binh, note: 'An nghỉ ốm' }));
    expect(x.techStaffId).toBe(w.staff.Binh);
    expect(x.lines.find((l: any) => l.kind === 'labor').staffId).toBe(w.staff.Binh);
    expect(x.events.at(-1)).toMatchObject({ kind: 'assign', note: 'An nghỉ ốm' });
    expect(await code(w.techAn.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }))).toBe(403);
  });

  it('BR-16 BR-24 nghiệm thu: thu đúng số còn lại, chốt hoa hồng, tính bảo hành, ghi trả vật tư cũ; gửi lại không ghi hai lần', async () => {
    const j = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 200000 } }))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    await toReady(w, j.id);
    expect(await code(accept(w.disp, j.id, [{ method: 'cash', amount: 1700000 }]))).toBe(422);
    expect(await code(accept(w.disp, j.id, [{ method: 'transfer', amount: 1500000 }], { signerName: '' }))).toBe(422);
    const body = { clientKey: key(), from: 'ready', payments: [{ method: 'transfer', amount: 1500000 }], signerName: 'Chị Lan', signerPhone: '0901234567', oldPartsReturned: true };
    const d = await ok(w.techAn.req('POST', `/jobs/${j.id}/accept`, body));
    expect(d.status).toBe('done');
    expect(d.due).toBe(1700000);
    expect(d.balance).toBe(0);
    expect(d.oldPartsReturned).toBe(true);
    expect(d.signerName).toBe('Chị Lan');
    const labor = d.lines.find((l: any) => l.kind === 'labor');
    const p = d.lines.find((l: any) => l.kind === 'part');
    expect(labor.commission).toBe(60000);
    expect(labor.warrantyUntil - d.doneAt).toBe(30 * DAY_MS);
    expect(p.warrantyUntil - d.doneAt).toBe(90 * DAY_MS);
    const again = await ok(w.techAn.req('POST', `/jobs/${j.id}/accept`, body));
    expect(again.payments.length).toBe(2);
  });

  it('BR-17 cọc thu trước; hủy phiếu hoàn lại tiền đã thu và hủy lịch hẹn', async () => {
    const j = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 300000 } }))).job;
    const k = key();
    await ok(w.disp.req('POST', `/jobs/${j.id}/payments`, { clientKey: k, method: 'transfer', amount: 100000 }));
    const p = await ok(w.disp.req('POST', `/jobs/${j.id}/payments`, { clientKey: k, method: 'transfer', amount: 100000 }));
    expect(p.paid).toBe(400000);
    const v = (await ok(visit(w.disp, j.id, w.clock.now + 2 * HOUR, 60, [w.staff.An]))).visit;
    const c = await ok(w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách tự sửa', refundMethod: 'cash' }));
    expect(c.paid).toBe(0);
    expect(c.payments.at(-1)).toMatchObject({ kind: 'refund', amount: 400000 });
    const visits = await w.owner.ok('GET', `/jobs/${j.id}/visits`);
    expect(visits.find((x: any) => x.id === v.id).status).toBe('cancelled');
    const book = await w.owner.ok('GET', `/cash?day=${DAY}`);
    expect(book.ticketCash).toBe(300000 - 400000);
    expect(book.ticketTransfer).toBe(100000);
  });

  it('BR-16 khách trả trước dư thì hoàn tiền thừa khi nghiệm thu', async () => {
    const j = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 100000 } }))).job;
    const q = await ok(quoteStd(w, w.owner, j.id));
    await ok(w.disp.req('POST', `/jobs/${j.id}/approve`, { from: 'quoted', decline: q.lines.map((l: any) => l.id) }));
    const d = await ok(accept(w.disp, j.id, []));
    expect(d.due).toBe(50000);
    expect(d.paid).toBe(50000);
    expect(d.payments.at(-1)).toMatchObject({ kind: 'refund', amount: 50000 });
  });

  it('BR-18 phiếu đã nghiệm thu không sửa; điều chỉnh bằng chứng từ hoàn tiền', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toReady(w, j.id);
    await ok(accept(w.disp, j.id, [{ method: 'cash', amount: 1700000 }]));
    expect(await code(w.disp.req('PUT', `/jobs/${j.id}`, { customerName: 'A', address: 'B', device: 'X', issue: 'Y', reason: 'z' }))).toBe(409);
    expect(await code(w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'x' }))).toBe(409);
    expect(await code(w.disp.req('POST', `/jobs/${j.id}/refund`, { clientKey: key(), method: 'cash', amount: 100000, reason: 'Giảm cho khách' }))).toBe(403);
    expect(await code(w.owner.req('POST', `/jobs/${j.id}/refund`, { clientKey: key(), method: 'cash', amount: 9000000, reason: 'x' }))).toBe(422);
    const r = await ok(w.owner.req('POST', `/jobs/${j.id}/refund`, { clientKey: key(), method: 'cash', amount: 100000, reason: 'Giảm cho khách' }));
    expect(r.paid).toBe(1600000);
    expect(r.due).toBe(1700000);
    const rep = await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`);
    expect(rep.refunds).toBe(100000);
  });

  it('lãi gộp chỉ trừ tiền hoàn sau khi nghiệm thu, không trừ cọc trả lại, tiền thừa', async () => {
    const gross = async () => (await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`)).grossProfit as number;
    const refund = (id: string, amount: number) => w.owner.req('POST', `/jobs/${id}/refund`, { clientKey: key(), method: 'cash', amount, reason: 'Trả lại khách' });
    // Hủy phiếu, trả lại cọc: chưa từng là doanh thu
    const a = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 200000 } }))).job;
    await ok(w.owner.req('POST', `/jobs/${a.id}/cancel`, { reason: 'Khách đổi ý', refundMethod: 'cash' }));
    expect(await gross()).toBe(0);
    // Hoàn bớt cọc trước khi nghiệm thu: không giảm lãi
    const b = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 200000 } }))).job;
    await ok(refund(b.id, 200000));
    expect(await gross()).toBe(0);
    // Tiền thừa trả lại khi xong: lãi bằng đúng tiền phải trả
    const x = (await ok(newJob(w, w.disp, { deposit: { method: 'cash', amount: 100000 } }))).job;
    const quote = await ok(quoteStd(w, w.owner, x.id));
    await ok(w.disp.req('POST', `/jobs/${x.id}/approve`, { from: 'quoted', decline: quote.lines.map((l: any) => l.id) }));
    expect((await ok(accept(w.disp, x.id, []))).due).toBe(50000);
    expect(await gross()).toBe(50000);
    // Hoàn sau khi nghiệm thu: giảm đúng số tiền hoàn
    await toReady(w, b.id);
    await ok(accept(w.disp, b.id, [{ method: 'cash', amount: 1700000 }]));
    const before = await gross();
    await ok(refund(b.id, 10000));
    expect(await gross()).toBe(before - 10000);
  });

  it('BR-19 phiếu bảo hành liên kết phiếu gốc: còn hạn miễn phí, hết hạn tính như thường', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toReady(w, j.id);
    const orig = await ok(accept(w.disp, j.id, [{ method: 'cash', amount: 1700000 }]));
    const found = await w.disp.ok('GET', '/warranty?q=DK1234567');
    expect(found.jobs[0].lines.every((l: any) => l.active)).toBe(true);
    expect((await w.disp.ok('GET', `/warranty?q=${encodeURIComponent('Láng Hạ')}`)).jobs.length).toBe(1);
    w.clock.now += 10 * DAY_MS;
    const wj = await ok(w.disp.req('POST', '/jobs', { clientKey: key(), warrantyOf: orig.id, address: orig.address, device: orig.device, issue: 'Lại chảy nước' }));
    expect(wj.job.customerId).toBe(orig.customerId);
    expect(wj.job.warrantyOfCode).toBe(orig.code);
    expect(wj.job.inspectionFee).toBe(0);
    const pl = orig.lines.find((l: any) => l.kind === 'part');
    const ll = orig.lines.find((l: any) => l.kind === 'labor');
    const lines = [
      { kind: 'part', partId: w.part.block, qty: 1, warrantyLineId: pl.id },
      { kind: 'labor', serviceId: w.svc.vesinh, qty: 1, warrantyLineId: ll.id },
    ];
    const q = await ok(w.owner.req('POST', `/jobs/${wj.job.id}/quote`, { from: 'new', lines }));
    expect(q.lines.map((l: any) => [l.price, l.underWarranty])).toEqual([
      [0, true],
      [0, true],
    ]);
    expect((await w.owner.ok('GET', `/jobs/${orig.id}`)).warrantyJobs.length).toBe(1);
    // Duyệt dòng bảo hành giá 0 vẫn là sửa (không bị coi là khách từ chối), nghiệm thu không thu tiền
    const a = await ok(approveAll(w, w.disp, wj.job.id));
    expect([a.status, a.result, a.due]).toEqual(['working', null, 0]);
    await issueAll(w, w.techAn, wj.job.id);
    await ok(status(w.techAn, wj.job.id, 'working', 'checking'));
    await ok(status(w.techAn, wj.job.id, 'checking', 'ready'));
    expect((await ok(accept(w.disp, wj.job.id, []))).result).toBe('repaired');
    // 40 ngày sau: công (30 ngày) hết hạn, block (90 ngày) còn; phiên đăng nhập 30 ngày đã hết, đăng nhập lại
    w.clock.now += 30 * DAY_MS;
    await w.owner.login('owner', 'owner12345');
    await w.disp.login('dieuphoi', 'matkhau123');
    const w2 = await ok(w.disp.req('POST', '/jobs', { clientKey: key(), warrantyOf: orig.id, address: orig.address, device: orig.device, issue: 'Lại kêu' }));
    const q2 = await ok(w.owner.req('POST', `/jobs/${w2.job.id}/quote`, { from: 'new', lines }));
    expect(q2.lines.map((l: any) => l.price)).toEqual([0, 200000]);
    expect(await code(w.disp.req('POST', '/jobs', { clientKey: key(), warrantyOf: w2.job.id, address: 'x', device: 'x', issue: 'y' }))).toBe(422);
  });

  it('BR-22 TC-01 hoa hồng riêng của KTV ghi đè mức chung, chốt lúc nghiệm thu', async () => {
    await w.owner.ok('PUT', `/staff/${w.staff.An}/rates`, { rates: [{ serviceId: w.svc.vesinh, kind: 'percent', value: 50 }] });
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    await toReady(w, j.id);
    await ok(accept(w.disp, j.id, [{ method: 'cash', amount: 1700000 }]));
    await w.owner.ok('PUT', `/staff/${w.staff.An}/rates`, { rates: [] });
    const p = await w.owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    const an = p.rows.find((r: any) => r.name === 'An');
    expect(an).toMatchObject({ jobs: 1, revenue: 200000, commission: 100000 });
    // KTV xem được tiền công của mình, không xem người khác
    const mine = await w.techAn.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(mine.rows.map((r: any) => r.name)).toEqual(['An']);
  });

  it('TC-06 kỳ tiền công đã chốt: không nghiệm thu, không hoàn tiền vào ngày trong kỳ', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toReady(w, j.id);
    await w.owner.ok('POST', '/payroll/periods', { from: '2026-12-01', to: '2026-12-31' });
    expect(await code(accept(w.disp, j.id, [{ method: 'cash', amount: 1700000 }]))).toBe(409);
    const periods = await w.owner.ok('GET', '/payroll/periods');
    await w.owner.ok('POST', `/payroll/periods/${periods[0].id}/reopen`, { reason: 'Nghiệm thu cuối tháng' });
    await ok(accept(w.disp, j.id, [{ method: 'cash', amount: 1700000 }]));
  });

  it('TC-04 TC-05 thưởng, phạt, tạm ứng, lương cứng vào bảng tiền công', async () => {
    await w.owner.ok('POST', '/payroll/items', { staffId: w.staff.An, day: DAY, kind: 'bonus', amount: 50000 });
    await w.owner.ok('POST', '/payroll/items', { staffId: w.staff.An, day: DAY, kind: 'advance', amount: 20000 });
    const p = await w.owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(p.rows.find((r: any) => r.name === 'An').net).toBe(30000);
    expect((await w.owner.req('GET', `/payroll/export?from=${DAY}&to=${DAY}`)).statusCode).toBe(200);
  });
});

describe('báo cáo', () => {
  it('BR-25 doanh thu, giá vốn, lãi gộp, lãi từng phiếu, lỗi lặp, tồn thấp', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.owner.req('POST', `/jobs/${j.id}/assign`, { techStaffId: w.staff.An }));
    await toReady(w, j.id);
    const d = await ok(accept(w.disp, j.id, [{ method: 'cash', amount: 1700000 }]));
    await ok(w.disp.req('POST', '/jobs', { clientKey: key(), warrantyOf: d.id, address: d.address, device: d.device, issue: 'Lỗi lại' }));
    const k = (await ok(newJob(w, w.disp, { serial: '', skillId: w.skill.dien, areaId: w.area.CauGiay, device: 'Ổ cắm bếp' }))).job;
    const q = await ok(quoteStd(w, w.owner, k.id));
    await ok(w.disp.req('POST', `/jobs/${k.id}/approve`, { from: 'quoted', decline: q.lines.map((l: any) => l.id) }));
    await ok(accept(w.disp, k.id, [{ method: 'card', amount: 50000 }]));
    const r = await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`);
    expect(r).toMatchObject({
      received: 3,
      done: 2,
      notRepaired: 1,
      revenue: 1750000,
      laborRevenue: 200000,
      partsRevenue: 1500000,
      inspectionFees: 50000,
      partsCost: 1000000,
      grossProfit: 750000,
      warrantyJobs: 1,
    });
    expect(r.byMethod).toMatchObject({ cash: 1700000, card: 50000 });
    expect(r.byTech[0]).toMatchObject({ name: 'An', jobs: 1, commission: 60000 });
    expect(r.repeatByDevice[0]).toMatchObject({ device: 'Điều hòa phòng ngủ', warranty: 1 });
    expect(new Set(r.bySkill.map((x: any) => x.name))).toEqual(new Set(['Điện dân dụng (thử)', 'Điều hòa (thử)']));
    expect(r.jobProfit.find((x: any) => x.id === j.id)).toMatchObject({ revenue: 1700000, partsCost: 1000000, labor: 60000, profit: 640000 });
    expect(r.lowStock.map((x: any) => x.name)).toContain('Tụ đề 35µF');
    expect(r.wip.new).toBe(1);
    expect((await w.owner.req('GET', `/reports/export?from=${DAY}&to=${DAY}`)).statusCode).toBe(200);
  });

  it('file Excel phiếu việc ghi ngày nhận, giờ hẹn theo múi giờ của cơ sở (không theo UTC)', async () => {
    w.clock.now = Date.UTC(2026, 11, 14, 20, 0, 0); // 03:00 sáng 15/12 giờ Việt Nam
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(visit(w.disp, j.id, Date.UTC(2026, 11, 15, 9, 30, 0), 60, [w.staff.An])); // 16:30 giờ Việt Nam
    const r = await w.owner.req('GET', '/jobs/export?filter=all');
    expect(r.statusCode).toBe(200);
    const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.rawPayload);
    const rows: string[] = [];
    wb.worksheets[0].eachRow((row: any) => rows.push(row.values.join('|')));
    expect(rows.join('\n')).toContain('2026-12-15');
    expect(rows.join('\n')).toContain('2026-12-15 16:30');
    expect(rows.join('\n')).not.toContain('2026-12-14');
  });
});
