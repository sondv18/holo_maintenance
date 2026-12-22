// SPDX-License-Identifier: GPL-3.0-or-later
// Tạo dữ liệu mẫu cho máy thử (KHÔNG dùng cho cơ sở thật): tài khoản theo vai trò, kỹ thuật viên có kỹ năng và khu vực,
// vật tư, bảng giá công, phiếu việc ở đủ trạng thái, lịch hẹn hôm qua / hôm nay / ngày mai, tiền KTV thu hộ,
// lịch bảo dưỡng định kỳ. Tên người, địa chỉ, số điện thoại đều là giả. Máy chủ phải đang chạy và chưa thiết lập lần đầu.
//   node scripts/demo.mjs http://127.0.0.1:48330 <file-ghi-tai-khoan>
// Mật khẩu sinh ngẫu nhiên, chỉ ghi vào file chỉ định (không in ra màn hình); MN_DEMO_OWNER_PASSWORD đặt sẵn mật khẩu chủ cơ sở khi thử.
import fs from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';

const [base = 'http://127.0.0.1:48330', outFile] = process.argv.slice(2);
if (!outFile) {
  console.error('Cách dùng: node scripts/demo.mjs <địa chỉ máy chủ> <file ghi tài khoản>');
  process.exit(1);
}
const pw = () => randomBytes(9).toString('base64url');

class Client {
  cookie = '';
  csrf = '';
  async login(username, password) {
    const r = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
    if (!r.ok) throw new Error(`login ${username}: ${r.status} ${await r.text()}`);
    this.cookie = (r.headers.get('set-cookie') ?? '').split(';')[0];
    this.csrf = (await r.json()).csrfToken;
    return this;
  }
  async ok(method, url, body) {
    const r = await fetch(`${base}/api/v1${url}`, {
      method,
      headers: { cookie: this.cookie, 'x-csrf-token': this.csrf, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${await r.text()}`);
    return r.json();
  }
}

const st = await (await fetch(`${base}/api/v1/setup/status`)).json();
if (st.setup) {
  console.error('Máy chủ đã thiết lập rồi; dữ liệu mẫu chỉ chạy trên thư mục dữ liệu trống.');
  process.exit(1);
}
const acc = { owner: process.env.MN_DEMO_OWNER_PASSWORD || pw(), quanly: pw(), dieuphoi: pw(), ktv_an: pw(), ktv_binh: pw(), ktv_cuong: pw(), thukho: pw() };
const r = await fetch(`${base}/api/v1/setup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fullName: 'Chủ cơ sở', username: 'owner', password: acc.owner }) });
if (!r.ok) throw new Error(`setup ${r.status} ${await r.text()}`);
fs.writeFileSync(outFile, `Tài khoản dữ liệu mẫu HOLO Maintenance (${base}) - chỉ dùng thử\n` + Object.entries(acc).map(([u, p]) => `${u}\t${p}`).join('\n') + '\n');

const TZ = 'Asia/Ho_Chi_Minh';
const owner = await new Client().login('owner', acc.owner);
await owner.ok('PUT', '/shop', {
  name: 'Điện Nước Mẫu 68',
  address: '68 Đường Mẫu, Phường Thử, Hà Nội',
  phone: '0900 000 068',
  timezone: TZ,
  inspectionFee: 100000,
  travelBufferMin: 30,
  visitMinutes: 90,
  laborWarrantyDays: 30,
  intakeTerms: 'Khách vui lòng có người lớn ở nhà khi KTV đến. Phí khảo sát chỉ thu khi khách không làm. Bảo hành theo từng hạng mục ghi trên biên bản nghiệm thu.',
});

// Kỹ năng mặc định tạo sẵn lúc thiết lập: Điện, Nước, Điều hòa, Điện lạnh gia dụng
const skills = Object.fromEntries((await owner.ok('GET', '/skills')).map((s) => [s.name, s.id]));
const area = {};
for (const name of ['Đống Đa', 'Cầu Giấy', 'Thanh Xuân', 'Ba Đình']) area[name] = (await owner.ok('POST', '/areas', { name })).id;

const users = {};
for (const [u, fullName, role] of [
  ['quanly', 'Trần Quản Lý', 'manager'],
  ['dieuphoi', 'Lê Điều Phối', 'dispatcher'],
  ['ktv_an', 'Nguyễn Văn An', 'tech'],
  ['ktv_binh', 'Phạm Văn Bình', 'tech'],
  ['ktv_cuong', 'Đỗ Văn Cường', 'tech'],
  ['thukho', 'Võ Thủ Kho', 'storekeeper'],
])
  users[u] = (await owner.ok('POST', '/users', { username: u, fullName, role, password: acc[u] })).id;
const staff = {
  an: (await owner.ok('POST', '/staff', { name: 'An', phone: '0900000001', userId: users.ktv_an, isTech: true, skillIds: [skills['Điều hòa'], skills['Điện lạnh gia dụng']], areaIds: [area['Đống Đa'], area['Ba Đình']], hourlyRate: 50000 })).id,
  binh: (await owner.ok('POST', '/staff', { name: 'Bình', phone: '0900000002', userId: users.ktv_binh, isTech: true, skillIds: [skills['Điện'], skills['Nước']], areaIds: [area['Cầu Giấy'], area['Thanh Xuân']], hourlyRate: 45000 })).id,
  cuong: (await owner.ok('POST', '/staff', { name: 'Cường', phone: '0900000003', userId: users.ktv_cuong, isTech: true, skillIds: [skills['Điều hòa'], skills['Nước']], areaIds: [area['Cầu Giấy'], area['Đống Đa']], hourlyRate: 40000 })).id,
};
await owner.ok('POST', '/staff', { name: 'Điều Phối', userId: users.dieuphoi, isTech: false });

const svc = {};
for (const [k, name, groupName, price, kind, value, days] of [
  ['vesinh', 'Vệ sinh điều hòa treo tường', 'Điều hòa', 200000, 'percent', 30, 30],
  ['gas', 'Công nạp gas bổ sung', 'Điều hòa', 150000, 'fixed', 40000, 90],
  ['baoduong', 'Bảo dưỡng định kỳ điều hòa', 'Điều hòa', 250000, 'percent', 30, 30],
  ['aptomat', 'Công thay aptomat', 'Điện', 100000, 'percent', 30, 90],
  ['dien', 'Đi lại đường dây điện (mét)', 'Điện', 40000, 'percent', 30, 180],
  ['ronuoc', 'Xử lý rò rỉ đường ống nước', 'Nước', 250000, 'percent', 30, 60],
  ['voi', 'Công thay vòi sen, vòi chậu', 'Nước', 100000, 'fixed', 25000, 30],
])
  svc[k] = (await owner.ok('POST', '/services', { name, groupName, price, commissionKind: kind, commissionValue: value, warrantyDays: days })).id;

const part = {};
const STOCK = [
  ['gas', 'GAS-R32', 'Gas R32 (kg)', 300000, 180000, 10, 3, 0],
  ['tu', 'TU-35', 'Tụ đề điều hòa 35µF', 250000, 120000, 5, 2, 180],
  ['ong', 'ONG-610', 'Ống đồng 6-10 (mét)', 120000, 70000, 30, 10, 0],
  ['aptomat', 'AT-2P32', 'Aptomat 2 cực 32A', 180000, 110000, 8, 3, 180],
  ['day', 'DAY-2x2.5', 'Dây điện 2x2.5 (mét)', 25000, 14000, 100, 30, 0],
  ['voi', 'VS-01', 'Bộ vòi sen tắm nóng lạnh', 650000, 420000, 1, 2, 180],
  ['bo', 'BO-9K', 'Bo mạch điều hòa 9000BTU', 1200000, 800000, 0, 1, 90],
];
for (const [k, sku, name, price, , , min, days] of STOCK) part[k] = (await owner.ok('POST', '/parts', { sku, name, price, minStock: min, warrantyDays: days })).id;
const keeper = await new Client().login('thukho', acc.thukho);
for (const [k, , , , cost, qty] of STOCK) if (qty) await keeper.ok('POST', '/stock/in', { clientKey: randomUUID(), partId: part[k], qty, unitCost: cost, supplier: 'Nhà cung cấp mẫu' });

const disp = await new Client().login('dieuphoi', acc.dieuphoi);
const an = await new Client().login('ktv_an', acc.ktv_an);
const binh = await new Client().login('ktv_binh', acc.ktv_binh);
const cuong = await new Client().login('ktv_cuong', acc.ktv_cuong);
const MIN = 60_000;
const H = 60 * MIN;
const now = Math.floor(Date.now() / (15 * MIN)) * 15 * MIN;
const dayOf = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ms));

const job = async (body) => (await disp.ok('POST', '/jobs', { clientKey: randomUUID(), ...body })).job;
const get = (j) => owner.ok('GET', `/jobs/${j.id}`);
const visit = async (j, startAt, minutes, staffIds, kind = 'survey', note = '') => (await disp.ok('POST', `/jobs/${j.id}/visits`, { clientKey: randomUUID(), kind, startAt, endAt: startAt + minutes * MIN, staffIds, note })).visit;
const quote = (c, j, from, lines, diagnosis) => c.ok('POST', `/jobs/${j.id}/quote`, { from, diagnosis, lines });
const approveAll = async (j, channel = 'on_site') => {
  const d = await get(j);
  return disp.ok('POST', `/jobs/${j.id}/approve`, { from: 'quoted', approve: d.lines.filter((l) => l.state === 'pending').map((l) => l.id), channel });
};
const issueAll = async (c, j) => {
  const d = await get(j);
  for (const l of d.lines.filter((x) => x.kind === 'part' && x.state === 'approved' && x.issuedQty < x.qty))
    await c.ok('POST', `/jobs/${j.id}/issue`, { clientKey: randomUUID(), lineId: l.id, qty: l.qty - l.issuedQty });
};
const move = (c, j, from, to) => c.ok('POST', `/jobs/${j.id}/status`, { from, to });
/** Check-out xong thì ghi lại số phút thật của lượt (dữ liệu mẫu tạo trong vài giây). */
const checkout = async (c, v, minutes, staffIds, resultNote = '') => {
  await c.ok('POST', `/visits/${v.id}/checkout`, { resultNote });
  for (const s of staffIds) await disp.ok('POST', `/visits/${v.id}/labor`, { staffId: s, minutes, reason: 'Ghi giờ công theo giờ đến, giờ đi thực tế (dữ liệu mẫu)' });
};
/** Làm xong → kiểm tra → chờ nghiệm thu; KTV check-out (BR-16: phải check-out trước khi nghiệm thu) rồi nghiệm thu, thu tiền. */
const finish = async (c, j, signerName, payments, out) => {
  await move(c, j, 'working', 'checking');
  await move(c, j, 'checking', 'ready');
  await out();
  const d = await get(j);
  return disp.ok('POST', `/jobs/${j.id}/accept`, { clientKey: randomUUID(), from: 'ready', payments: payments(d.due), signerName });
};
const cust = (name, phone, address, a) => ({ customerName: name, customerPhone: phone, address, areaId: area[a] });

// 1. Hai hôm trước: Bình thay aptomat (chuyển khoản) và thay vòi sen (tiền mặt Bình thu hộ, đã nộp cuối ca)
const j1 = await job({ ...cust('Anh Mẫu Một', '0900100001', 'Số 1 ngõ Mẫu, Cầu Giấy', 'Cầu Giấy'), skillId: skills['Điện'], device: 'Tủ điện tầng 1', issue: 'Aptomat nhảy liên tục khi bật bình nóng lạnh', priority: 'high' });
const v1 = await visit(j1, now - 50 * H, 60, [staff.binh], 'survey');
await binh.ok('POST', `/visits/${v1.id}/checkin`, {});
await quote(binh, j1, 'surveying', [{ kind: 'part', partId: part.aptomat, qty: 1 }, { kind: 'labor', serviceId: svc.aptomat, qty: 1 }], 'Aptomat cũ 20A non tải, thay loại 32A');
await approveAll(j1);
await issueAll(binh, j1);
await finish(binh, j1, 'Anh Mẫu Một', (due) => [{ method: 'transfer', amount: due }], () => checkout(binh, v1, 70, [staff.binh], 'Đã thay, thử tải bình nóng lạnh ổn'));

const j2 = await job({ ...cust('Chị Mẫu Hai', '0900100002', 'Số 22 phố Mẫu, Thanh Xuân', 'Thanh Xuân'), skillId: skills['Nước'], device: 'Vòi sen nhà tắm tầng 2', issue: 'Vòi sen rỉ nước, nước nóng yếu' });
const v2 = await visit(j2, now - 47 * H, 60, [staff.binh], 'survey');
await binh.ok('POST', `/visits/${v2.id}/checkin`, {});
await quote(binh, j2, 'surveying', [{ kind: 'part', partId: part.voi, qty: 1 }, { kind: 'labor', serviceId: svc.voi, qty: 1 }], 'Lõi vòi hỏng, thay bộ mới');
await approveAll(j2);
await issueAll(binh, j2);
await finish(binh, j2, 'Chị Mẫu Hai', (due) => [{ method: 'cash', amount: due, collectorStaffId: staff.binh }], () => checkout(binh, v2, 50, [staff.binh]));
const held = (await disp.ok('GET', '/cod')).staff.find((s) => s.staffId === staff.binh);
if (held) await disp.ok('POST', '/cod/remit', { clientKey: randomUUID(), staffId: staff.binh, amount: held.amount, note: 'Nộp cuối ca' });

// 2. Hôm qua: An vệ sinh + nạp gas điều hòa, khách trả tiền mặt cho An (An chưa nộp); lập lịch bảo dưỡng 6 tháng
const j3 = await job({ ...cust('Cô Mẫu Ba', '0900100003', 'Số 3 ngách Mẫu, Đống Đa', 'Đống Đa'), skillId: skills['Điều hòa'], device: 'Điều hòa phòng khách', brand: 'Hãng A 12000BTU', serial: 'MAU-12K-0003', issue: 'Điều hòa chạy không mát, dàn lạnh chảy nước' });
const v3 = await visit(j3, now - 26 * H, 120, [staff.an], 'survey', 'Mang gas R32, thang');
await an.ok('POST', `/visits/${v3.id}/checkin`, {});
await quote(an, j3, 'surveying', [{ kind: 'labor', serviceId: svc.vesinh, qty: 1 }, { kind: 'part', partId: part.gas, qty: 1 }, { kind: 'labor', serviceId: svc.gas, qty: 1 }], 'Dàn bẩn, thiếu gas khoảng 1kg');
await approveAll(j3);
await issueAll(an, j3);
await finish(an, j3, 'Cô Mẫu Ba', (due) => [{ method: 'cash', amount: due, collectorStaffId: staff.an }], () => checkout(an, v3, 105, [staff.an], 'Đã vệ sinh, nạp gas, đo áp suất ổn'));
await disp.ok('POST', '/plans/from-job', { jobId: j3.id, intervalMonths: 6 });

// 3. Sáng nay: Cường khảo sát điều hòa hỏng bo, khách đã duyệt nhưng kho hết bo (chờ vật tư)
const j4 = await job({ ...cust('Anh Mẫu Bốn', '0900100004', 'Tầng 5 tòa Mẫu, Cầu Giấy', 'Cầu Giấy'), skillId: skills['Điều hòa'], device: 'Điều hòa phòng ngủ', brand: 'Hãng B 9000BTU', issue: 'Bật không lên, đèn báo nháy', accessNote: 'Đăng ký với bảo vệ tòa nhà, gửi xe tầng hầm' });
const v4 = await visit(j4, now - 5 * H, 60, [staff.cuong], 'survey');
await cuong.ok('POST', `/visits/${v4.id}/checkin`, {});
await quote(cuong, j4, 'surveying', [{ kind: 'part', partId: part.bo, qty: 1 }, { kind: 'labor', name: 'Công thay bo mạch', price: 200000, qty: 1 }], 'Bo mạch dàn lạnh cháy tụ nguồn');
await approveAll(j4, 'on_site');
await checkout(cuong, v4, 45, [staff.cuong], 'Hẹn lại khi có bo');

// 4. Sáng nay: Bình khảo sát rò nước, đã báo giá, chờ khách duyệt
const j5 = await job({ ...cust('Chị Mẫu Năm', '0900100005', 'Số 55 đường Mẫu, Thanh Xuân', 'Thanh Xuân'), skillId: skills['Nước'], device: 'Đường ống nước bếp', issue: 'Thấm nước chân tường bếp' });
const v5 = await visit(j5, now - 4 * H, 60, [staff.binh], 'survey');
await binh.ok('POST', `/visits/${v5.id}/checkin`, {});
await quote(binh, j5, 'surveying', [{ kind: 'labor', serviceId: svc.ronuoc, qty: 1 }, { kind: 'part', partId: part.ong, qty: 2 }], 'Rò mối nối ống âm tường, cần đục 1 đoạn');
await checkout(binh, v5, 55, [staff.binh], 'Chờ khách hỏi ý chủ nhà');

// 5. Đang làm: An đang ở nhà khách (đã check-in, chưa check-out)
const j6 = await job({ ...cust('Ông Mẫu Sáu', '0900100006', 'Số 6 phố Mẫu, Ba Đình', 'Ba Đình'), skillId: skills['Điều hòa'], device: 'Điều hòa phòng ngủ con', issue: 'Kêu to, rung mạnh', priority: 'high' });
const v6 = await visit(j6, now - 45 * MIN, 120, [staff.an], 'survey');
await an.ok('POST', `/visits/${v6.id}/checkin`, {});
await quote(an, j6, 'surveying', [{ kind: 'part', partId: part.tu, qty: 1 }, { kind: 'labor', serviceId: svc.vesinh, qty: 1 }], 'Tụ đề yếu, quạt dàn nóng bám bẩn');
await approveAll(j6);
await issueAll(an, j6);

// 6. Trễ hẹn: hẹn Cường 2 giờ trước, chưa check-in
const j7 = await job({ ...cust('Chị Mẫu Bảy', '0900100007', 'Số 7 ngõ Mẫu, Đống Đa', 'Đống Đa'), skillId: skills['Nước'], device: 'Bồn cầu tầng 1', issue: 'Bồn cầu chảy nước liên tục' });
await visit(j7, now - 2 * H, 60, [staff.cuong], 'survey');

// 7. Hẹn chiều nay và ngày mai (đội 2 người)
const j8 = await job({ ...cust('Anh Mẫu Tám', '0900100008', 'Số 8 phố Mẫu, Cầu Giấy', 'Cầu Giấy'), skillId: skills['Điện'], device: 'Đường điện tầng 3', issue: 'Ổ cắm phòng ngủ chập, có mùi khét', priority: 'high' });
await visit(j8, now + 3 * H, 90, [staff.binh], 'survey', 'Mang đồng hồ đo, dây 2x2.5');
const j9 = await job({ ...cust('Chị Mẫu Chín', '0900100009', 'Số 9 đường Mẫu, Đống Đa', 'Đống Đa'), skillId: skills['Điều hòa'], device: '3 điều hòa văn phòng', issue: 'Vệ sinh định kỳ cả văn phòng', estimate: 600000 });
await visit(j9, now + 24 * H, 180, [staff.an, staff.cuong], 'work', 'Đi 2 người, mang máy rửa áp lực');

// 8. Chưa hẹn lịch: một phiếu khẩn cấp, một phiếu bình thường
await job({ ...cust('Bà Mẫu Mười', '0900100010', 'Số 10 ngõ Mẫu, Ba Đình', 'Ba Đình'), skillId: skills['Nước'], device: 'Ống cấp nước tổng', issue: 'Vỡ ống, nước tràn sàn', priority: 'urgent', requestedAt: now + H });
await job({ ...cust('Anh Mẫu Mười Một', '0900100011', 'Số 11 phố Mẫu, Thanh Xuân', 'Thanh Xuân'), skillId: skills['Điện lạnh gia dụng'], device: 'Bình nóng lạnh 30 lít', issue: 'Không nóng', requestedAt: now + 26 * H });

// 9. Phiếu bảo hành nối với phiếu aptomat
await job({ ...cust('Anh Mẫu Một', '0900100001', 'Số 1 ngõ Mẫu, Cầu Giấy', 'Cầu Giấy'), skillId: skills['Điện'], device: 'Tủ điện tầng 1', issue: 'Aptomat mới thay hơi nóng', warrantyOf: j1.id });

// 10. Phiếu hủy
const j12 = await job({ ...cust('Chị Mẫu Mười Hai', '0900100012', 'Số 12 phố Mẫu, Đống Đa', 'Đống Đa'), device: 'Máy giặt', issue: 'Không vắt' });
await owner.ok('POST', `/jobs/${j12.id}/cancel`, { from: 'new', reason: 'Khách tự gọi hãng bảo hành', refundMethod: 'cash' });

// 11. Lịch bảo dưỡng: một lịch đến hạn hôm nay, một lịch còn 10 ngày
await disp.ok('POST', '/plans', { ...cust('Văn phòng Mẫu', '0900100013', 'Tầng 2 số 13 đường Mẫu, Ba Đình', 'Ba Đình'), skillId: skills['Điều hòa'], device: '2 điều hòa âm trần', intervalMonths: 3, nextDue: dayOf(now), serviceId: svc.baoduong });
await disp.ok('POST', '/plans', { ...cust('Nhà Mẫu Mười Bốn', '0900100014', 'Số 14 ngõ Mẫu, Cầu Giấy', 'Cầu Giấy'), skillId: skills['Điện lạnh gia dụng'], device: 'Bình nóng lạnh 30 lít', intervalMonths: 12, nextDue: dayOf(now + 10 * 24 * H) });

await owner.ok('POST', '/cash/entries', { kind: 'out', category: 'Xăng xe', amount: 500000, method: 'cash', note: 'Xăng xe KTV tuần này' }).catch(() => undefined);
console.log('Đã tạo dữ liệu mẫu: 13 phiếu việc, lịch hẹn 3 ngày, 7 vật tư, 7 công việc, 2 lịch bảo dưỡng, 7 tài khoản. Tài khoản ghi ở file chỉ định.');
