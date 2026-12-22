// SPDX-License-Identifier: GPL-3.0-or-later
// Điều phối KTV (BR-30 đến BR-36, TC-07): lịch hẹn, chống trùng lịch kể cả thời gian di chuyển, gợi ý KTV,
// check-in / check-out, giờ công, tiền KTV thu hộ, bảo dưỡng định kỳ, báo cáo phản hồi.
// Đây là khuôn điều phối dùng lại cho HOLO Cleaning, Moving: giữ test gọn, đọc là hiểu luật.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DAY, HOUR, MIN, T0, accept, code, key, makeWorld, newJob, ok, toReady, visit, type World } from './helpers-mn.ts';

let w: World;
beforeEach(async () => {
  w = await makeWorld();
});
afterEach(async () => {
  await w.t.app.close();
});

/** 14:00 ngày 15/12 giờ Việt Nam. */
const AT14 = T0 + 5 * HOUR;

describe('hẹn lịch, phân KTV', () => {
  it('BR-30 hẹn lượt khảo sát: phiếu sang Đã hẹn lịch, KTV đầu tiên làm trưởng nhóm và KTV chính', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    expect(await code(visit(w.techAn, j.id, AT14, 60, [w.staff.An]))).toBe(403);
    const r = await ok(visit(w.disp, j.id, AT14, 90, [w.staff.An, w.staff.Cuong]));
    expect(r.warnings.join(' ')).toContain('Cường không phụ trách khu vực này');
    expect(r.visit).toMatchObject({ status: 'planned', kind: 'survey', startAt: AT14, endAt: AT14 + 90 * MIN });
    expect(r.visit.staff.map((s: any) => [s.name, s.lead])).toEqual([
      ['An', true],
      ['Cường', false],
    ]);
    const x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.status).toBe('scheduled');
    expect(x.techStaffId).toBe(w.staff.An);
    // phiếu chưa có lịch rời khỏi danh sách chờ điều phối
    expect((await w.disp.ok('GET', '/jobs?filter=unscheduled')).length).toBe(0);
  });

  it('BR-30 gợi ý KTV: rảnh trước, rồi đúng kỹ năng, đúng khu vực, ít việc trong ngày', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const other = (await ok(newJob(w, w.disp, { serial: '', address: '5 Kim Mã' }))).job;
    await ok(visit(w.disp, other.id, AT14, 60, [w.staff.An]));
    const s = await w.disp.ok('GET', `/dispatch/suggest?jobId=${j.id}&startAt=${AT14 + 30 * MIN}&endAt=${AT14 + 90 * MIN}`);
    expect(s.map((x: any) => x.name)).toEqual(['Cường', 'Bình', 'An']);
    expect(s[0]).toMatchObject({ free: true, skillMatch: true, areaMatch: false });
    expect(s[2]).toMatchObject({ free: false, skillMatch: true, areaMatch: true });
    expect(s[2].conflict.jobCode).toBe(other.code);
    expect(await code(w.techAn.req('GET', `/dispatch/suggest?jobId=${j.id}&startAt=${AT14}&endAt=${AT14 + HOUR}`))).toBe(403);
  });

  it('BR-31 chống trùng lịch: chồng giờ hoặc không đủ thời gian di chuyển giữa hai nhà thì từ chối', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(newJob(w, w.disp, { serial: '', address: '5 Kim Mã' }))).job;
    await ok(visit(w.disp, a.id, AT14, 60, [w.staff.An])); // 14:00–15:00
    // chồng giờ
    let r = await visit(w.disp, b.id, AT14 + 30 * MIN, 60, [w.staff.Binh, w.staff.An]);
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('SCHEDULE_CONFLICT');
    expect(r.json().message).toContain('An đã có lịch phiếu');
    // 15:10 chỉ cách 10 phút, cần 30 phút di chuyển
    r = await visit(w.disp, b.id, AT14 + 70 * MIN, 60, [w.staff.An]);
    expect(r.statusCode).toBe(409);
    // 15:30 vừa đủ
    await ok(visit(w.disp, b.id, AT14 + 90 * MIN, 60, [w.staff.An]));
    // KTV khác không bị ảnh hưởng
    await ok(visit(w.disp, b.id, AT14 + 30 * MIN, 30, [w.staff.Binh]));
    // không cho lượt ngược giờ hoặc dài quá 12 giờ
    expect(await code(visit(w.disp, b.id, AT14, -10, [w.staff.Cuong]))).toBe(422);
    expect(await code(visit(w.disp, b.id, AT14, 13 * 60, [w.staff.Cuong]))).toBe(422);
  });

  it('BR-31 lịch đã hủy hoặc đã xong không chặn lịch mới; gửi lại cùng clientKey không tạo lượt thứ hai', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const body = { clientKey: key(), kind: 'survey', startAt: AT14, endAt: AT14 + HOUR, staffIds: [w.staff.An] };
    const v1 = (await ok(w.disp.req('POST', `/jobs/${a.id}/visits`, body))).visit;
    const v2 = (await ok(w.disp.req('POST', `/jobs/${a.id}/visits`, body))).visit;
    expect(v2.id).toBe(v1.id);
    expect(await code(w.disp.req('POST', `/visits/${v1.id}/cancel`, { reason: '' }))).toBe(422);
    const c = await ok(w.disp.req('POST', `/visits/${v1.id}/cancel`, { reason: 'Khách bận' }));
    expect(c.status).toBe('cancelled');
    // không còn lịch: phiếu quay về Mới nhận
    expect((await w.owner.ok('GET', `/jobs/${a.id}`)).status).toBe('new');
    await ok(visit(w.disp, a.id, AT14, 60, [w.staff.An]));
  });

  it('BR-32 đổi lịch phải có lý do, kiểm trùng lại, ghi lịch sử và nhật ký', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(newJob(w, w.disp, { serial: '', address: '5 Kim Mã' }))).job;
    await ok(visit(w.disp, a.id, AT14, 60, [w.staff.An]));
    const v = (await ok(visit(w.disp, b.id, AT14 + 3 * HOUR, 60, [w.staff.An]))).visit;
    const move = { startAt: AT14 + 30 * MIN, endAt: AT14 + 90 * MIN, staffIds: [w.staff.An], note: '' };
    expect(await code(w.disp.req('PUT', `/visits/${v.id}`, { ...move, reason: '' }))).toBe(422);
    expect(await code(w.disp.req('PUT', `/visits/${v.id}`, { ...move, reason: 'Khách xin đổi' }))).toBe(409);
    const ok2 = await ok(w.disp.req('PUT', `/visits/${v.id}`, { ...move, staffIds: [w.staff.Cuong], reason: 'Khách xin đổi' }));
    expect(ok2.visit.startAt).toBe(AT14 + 30 * MIN);
    expect(ok2.visit.staff.map((s: any) => s.name)).toEqual(['Cường']);
    // đổi lịch chính nó (không tự trùng với mình)
    await ok(w.disp.req('PUT', `/visits/${v.id}`, { ...move, startAt: AT14 + 40 * MIN, staffIds: [w.staff.Cuong], reason: 'Lùi 10 phút' }));
    const x = await w.owner.ok('GET', `/jobs/${b.id}`);
    expect(x.events.at(-1).note).toContain('Lùi 10 phút');
    expect(w.t.ctx.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'visit.update'")!.n).toBe(2);
  });

  it('lịch theo ngày của cơ sở: KTV chỉ thấy lịch của mình, điều phối thấy cả phiếu chưa có lịch', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(newJob(w, w.disp, { serial: '', address: '5 Kim Mã' }))).job;
    await ok(newJob(w, w.disp, { serial: '', address: '7 Hào Nam' }));
    await ok(visit(w.disp, a.id, AT14, 60, [w.staff.An]));
    // 23:30 giờ Việt Nam ngày 15 = 16:30 UTC: vẫn thuộc ngày 15 của cơ sở
    await ok(visit(w.disp, b.id, Date.UTC(2026, 11, 15, 16, 30), 20, [w.staff.Binh]));
    const all = await w.disp.ok('GET', `/schedule?from=${DAY}&to=${DAY}`);
    expect(all.visits.length).toBe(2);
    expect(all.unscheduled.length).toBe(1);
    expect(all.staff.map((s: any) => s.name)).toEqual(['An', 'Bình', 'Cường']);
    const mine = await w.techAn.ok('GET', `/schedule?from=${DAY}&to=${DAY}`);
    expect(mine.visits.map((v: any) => v.jobId)).toEqual([a.id]);
    expect(mine.unscheduled).toEqual([]);
    expect((await w.disp.ok('GET', '/schedule?from=2026-12-16&to=2026-12-16')).visits.length).toBe(0);
  });
});

describe('tại nhà khách', () => {
  it('BR-34 TC-07 check-in → check-out tính giờ công theo phút, tiền giờ công theo đơn giá của từng KTV', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const v = (await ok(visit(w.disp, j.id, AT14, 120, [w.staff.An, w.staff.Binh]))).visit;
    expect(await code(w.techAn.req('POST', `/visits/${v.id}/checkout`, {}))).toBe(409);
    w.clock.now = AT14 + 10 * MIN;
    const ci = await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    expect(ci.status).toBe('in_progress');
    // bấm lại không ghi hai lần
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    let x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.status).toBe('surveying');
    expect(x.responseMinutes).toBe(Math.round((AT14 + 10 * MIN - T0) / MIN));
    // đang ở nhà khách thì không đổi / hủy lịch
    expect(await code(w.disp.req('POST', `/visits/${v.id}/cancel`, { reason: 'x' }))).toBe(409);
    w.clock.now = AT14 + 100 * MIN;
    const co = await ok(w.techBinh.req('POST', `/visits/${v.id}/checkout`, { resultNote: 'Đã khảo sát, chờ báo giá' }));
    expect(co.status).toBe('done');
    expect(co.staff.map((s: any) => [s.name, s.minutes, s.pay])).toEqual([
      ['An', 90, 90000],
      ['Bình', 90, 60000],
    ]);
    x = await w.owner.ok('GET', `/jobs/${j.id}`);
    expect(x.laborMinutes).toBe(180);
    const p = await w.owner.ok('GET', `/payroll?from=${DAY}&to=${DAY}`);
    expect(p.rows.find((r: any) => r.name === 'An')).toMatchObject({ laborMinutes: 90, hourlyPay: 90000, net: 90000 });
  });

  it('BR-34 KTV không có tên trong đội không check-in được; chưa check-out lượt trước thì không sang nhà khác', async () => {
    const a = (await ok(newJob(w, w.disp))).job;
    const b = (await ok(newJob(w, w.disp, { serial: '', address: '5 Kim Mã' }))).job;
    const va = (await ok(visit(w.disp, a.id, AT14, 60, [w.staff.An]))).visit;
    const vb = (await ok(visit(w.disp, b.id, AT14 + 2 * HOUR, 60, [w.staff.An]))).visit;
    expect(await code(w.techBinh.req('POST', `/visits/${va.id}/checkin`, {}))).toBe(403);
    await ok(w.techAn.req('POST', `/visits/${va.id}/checkin`, {}));
    const r = await w.techAn.req('POST', `/visits/${vb.id}/checkin`, {});
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('STILL_ON_SITE');
    await ok(w.techAn.req('POST', `/visits/${va.id}/checkout`, {}));
    await ok(w.techAn.req('POST', `/visits/${vb.id}/checkin`, {}));
  });

  it('BR-34 sửa giờ công cần quyền và lý do, ghi nhật ký; kỳ lương đã chốt thì khóa', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const v = (await ok(visit(w.disp, j.id, AT14, 60, [w.staff.An]))).visit;
    expect(await code(w.disp.req('POST', `/visits/${v.id}/labor`, { staffId: w.staff.An, minutes: 60, reason: 'x' }))).toBe(422);
    w.clock.now = AT14;
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    w.clock.now = AT14 + 5 * HOUR; // quên check-out
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkout`, {}));
    expect(await code(w.techAn.req('POST', `/visits/${v.id}/labor`, { staffId: w.staff.An, minutes: 60, reason: 'Quên check-out' }))).toBe(403);
    expect(await code(w.disp.req('POST', `/visits/${v.id}/labor`, { staffId: w.staff.An, minutes: 60, reason: '' }))).toBe(422);
    const e = await ok(w.disp.req('POST', `/visits/${v.id}/labor`, { staffId: w.staff.An, minutes: 75, reason: 'Quên check-out' }));
    expect(e.staff[0]).toMatchObject({ minutes: 75, pay: 75000 });
    expect(w.t.ctx.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'visit.labor'")!.n).toBe(1);
    await w.owner.ok('POST', '/payroll/periods', { from: '2026-12-01', to: '2026-12-31' });
    expect(await code(w.disp.req('POST', `/visits/${v.id}/labor`, { staffId: w.staff.An, minutes: 60, reason: 'Sửa lại' }))).toBe(409);
  });

  it('BR-16 nghiệm thu khi KTV còn ở nhà khách thì phải check-out trước; lịch hẹn còn lại tự hủy', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    const v = (await ok(visit(w.disp, j.id, AT14, 60, [w.staff.An]))).visit;
    const later = (await ok(visit(w.disp, j.id, AT14 + 24 * HOUR, 60, [w.staff.An], { kind: 'revisit' }))).visit;
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkin`, {}));
    await toReady(w, j.id, 'surveying');
    expect(await code(accept(w.techAn, j.id, [{ method: 'transfer', amount: 1700000 }]))).toBe(409);
    await ok(w.techAn.req('POST', `/visits/${v.id}/checkout`, {}));
    await ok(accept(w.techAn, j.id, [{ method: 'transfer', amount: 1700000 }]));
    const vs = await w.owner.ok('GET', `/jobs/${j.id}/visits`);
    expect(vs.find((x: any) => x.id === later.id).status).toBe('cancelled');
  });
});

describe('tiền KTV thu hộ', () => {
  it('BR-33 KTV thu tiền mặt tại nhà khách: chưa vào két cho tới khi nộp; nộp phải đúng số đang giữ', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await toReady(w, j.id);
    expect(await code(accept(w.techAn, j.id, [{ method: 'transfer', amount: 1700000, collectorStaffId: w.staff.An }]))).toBe(422);
    await ok(accept(w.techAn, j.id, [{ method: 'cash', amount: 1700000, collectorStaffId: w.staff.An }]));
    let book = await w.owner.ok('GET', `/cash?day=${DAY}`);
    expect(book.ticketCash).toBe(0);
    let cod = await w.disp.ok('GET', '/cod');
    expect(cod.staff).toMatchObject([{ name: 'An', amount: 1700000, count: 1 }]);
    expect(await code(w.techAn.req('GET', '/cod'))).toBe(403);
    expect((await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`)).codHeld).toBe(1700000);
    // phiếu còn tiền KTV giữ thì không hủy được (đã nghiệm thu nên vốn đã khóa); thử nộp lệch số
    expect(await code(w.disp.req('POST', '/cod/remit', { clientKey: key(), staffId: w.staff.An, amount: 1000000 }))).toBe(409);
    const k = key();
    cod = await ok(w.disp.req('POST', '/cod/remit', { clientKey: k, staffId: w.staff.An, amount: 1700000, note: 'Nộp cuối ngày' }));
    await ok(w.disp.req('POST', '/cod/remit', { clientKey: k, staffId: w.staff.An, amount: 1700000 }));
    expect(cod.staff).toEqual([]);
    expect(cod.remits.length).toBe(1);
    book = await w.owner.ok('GET', `/cash?day=${DAY}`);
    expect(book).toMatchObject({ ticketCash: 1700000, codRemitted: 1700000 });
  });

  it('BR-33 hủy phiếu khi KTV còn giữ tiền cọc thu hộ thì phải nộp trước', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    await ok(w.techAn.req('POST', `/jobs/${j.id}/payments`, { clientKey: key(), method: 'cash', amount: 200000, collectorStaffId: w.staff.An }));
    expect(await code(w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách hủy', refundMethod: 'cash' }))).toBe(409);
    await ok(w.disp.req('POST', '/cod/remit', { clientKey: key(), staffId: w.staff.An, amount: 200000 }));
    await ok(w.owner.req('POST', `/jobs/${j.id}/cancel`, { reason: 'Khách hủy', refundMethod: 'cash' }));
  });
});

describe('bảo dưỡng định kỳ', () => {
  it('BR-35 lập lịch từ phiếu đã nghiệm thu; tạo phiếu cho kỳ đến hạn, kỳ sau lùi một chu kỳ; không tạo hai lần', async () => {
    const j = (await ok(newJob(w, w.disp))).job;
    expect(await code(w.disp.req('POST', '/plans/from-job', { jobId: j.id, intervalMonths: 6 }))).toBe(422);
    await toReady(w, j.id);
    await ok(accept(w.disp, j.id, [{ method: 'transfer', amount: 1700000 }]));
    expect(await code(w.techAn.req('POST', '/plans/from-job', { jobId: j.id, intervalMonths: 6 }))).toBe(403);
    const p = await ok(w.disp.req('POST', '/plans/from-job', { jobId: j.id, intervalMonths: 6 }));
    expect(p).toMatchObject({ nextDue: '2027-06-15', intervalMonths: 6, device: 'Điều hòa phòng ngủ', address: '12 ngõ 5 Láng Hạ', due: false });
    expect(await code(w.disp.req('POST', '/plans/from-job', { jobId: j.id, intervalMonths: 3 }))).toBe(409);
    expect((await w.disp.ok('GET', '/plans?dueWithin=30')).length).toBe(0);
    expect((await w.disp.ok('GET', '/plans?dueWithin=200')).length).toBe(1);
    // kỳ người dùng đang thấy đã đổi thì báo tải lại
    expect(await code(w.disp.req('POST', `/plans/${p.id}/jobs`, { clientKey: key(), due: '2027-01-01' }))).toBe(409);
    const k = key();
    const r = await ok(w.disp.req('POST', `/plans/${p.id}/jobs`, { clientKey: k, due: '2027-06-15' }));
    expect(r.job).toMatchObject({ status: 'new', device: 'Điều hòa phòng ngủ', planId: p.id, customerId: j.customerId });
    expect(r.plan.nextDue).toBe('2027-12-15');
    expect(r.plan.openJob.code).toBe(r.job.code);
    const again = await ok(w.disp.req('POST', `/plans/${p.id}/jobs`, { clientKey: k, due: '2027-06-15' }));
    expect(again.job.id).toBe(r.job.id);
  });

  it('BR-35 lập lịch tay cho khách mới; cộng tháng giữ ngày cuối tháng', async () => {
    const p = await ok(
      w.disp.req('POST', '/plans', { customerName: 'Cô Hoa', customerPhone: '0912 000 111', address: '20 Ngọc Khánh', device: 'Máy lọc nước', intervalMonths: 1, nextDue: '2027-01-31', serviceId: w.svc.vesinh }),
    );
    expect(p.customerName).toBe('Cô Hoa');
    const r = await ok(w.disp.req('POST', `/plans/${p.id}/jobs`, { clientKey: key(), due: '2027-01-31' }));
    expect(r.plan.nextDue).toBe('2027-02-28');
    expect(r.job.estimate).toBe(200000);
    expect(await code(w.disp.req('POST', '/plans', { customerName: 'X', address: '', device: 'Y', intervalMonths: 1, nextDue: '2027-01-01' }))).toBe(422);
  });
});

describe('báo cáo điều phối', () => {
  it('BR-36 thời gian phản hồi theo mức ưu tiên, tỷ lệ đúng hẹn, tỷ lệ sửa lần đầu, giờ công theo KTV', async () => {
    const a = (await ok(newJob(w, w.disp, { priority: 'urgent' }))).job; // nhận lúc 09:00
    const b = (await ok(newJob(w, w.disp, { serial: '', address: '5 Kim Mã' }))).job;
    const va = (await ok(visit(w.disp, a.id, T0 + HOUR, 60, [w.staff.An]))).visit;
    const vb = (await ok(visit(w.disp, b.id, AT14, 60, [w.staff.Cuong]))).visit;
    w.clock.now = T0 + HOUR + 5 * MIN; // đến sau 5 phút: đúng hẹn
    await ok(w.disp.req('POST', `/visits/${va.id}/checkin`, {}));
    w.clock.now = AT14 + 40 * MIN; // đến trễ 40 phút
    await ok(w.disp.req('POST', `/visits/${vb.id}/checkin`, {}));
    w.clock.now = T0 + 6 * HOUR;
    await ok(w.disp.req('POST', `/visits/${va.id}/checkout`, {}));
    await toReady(w, a.id, 'surveying');
    await ok(accept(w.disp, a.id, [{ method: 'transfer', amount: 1700000 }]));
    const r = await w.owner.ok('GET', `/reports?from=${DAY}&to=${DAY}`);
    expect(r.responseByPriority).toEqual([
      { priority: 'normal', jobs: 1, avgMin: 340 },
      { priority: 'urgent', jobs: 1, avgMin: 65 },
    ]);
    expect(r.onTimeRate).toBe(50);
    expect(r.firstTimeFixRate).toBe(100);
    expect(r.byTech.find((x: any) => x.name === 'An')).toMatchObject({ laborMinutes: 295, visits: 1 });
    expect(r.laborCost).toBe(295000);
  });
});
