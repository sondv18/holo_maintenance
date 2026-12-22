# 03 · Kế hoạch xây dựng — HOLO Maintenance

Nguyên tắc:
- **Dựng từ khuôn HOLO**: sao chép **HOLO Repair** (`D:/ai_code/holo_repair`: phiếu việc nhiều trạng thái, thợ, vật tư, bảo hành, tiền công, thu chi), giữ đăng nhập, phân quyền, i18n, giao diện sáng / tối và màu, tour hướng dẫn, launcher Windows, bộ cài, Docker, CI, sao lưu; đổi ngành từ sửa tại cửa hàng sang **làm tại nhà khách**, thêm phần **điều phối**.
- **Mỗi giai đoạn kết thúc bằng một bản dùng được.**
- Quy tắc nghiệp vụ lấy theo mã trong `02-dac-ta.md`; test đặt tên theo mã (ví dụ `BR-31 chống trùng lịch`).
- Giấy phép và miễn trừ bắt buộc theo khuôn: `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`, ô đồng ý ở màn Thiết lập lần đầu.
- **Phần điều phối là khuôn cho HOLO Cleaning và HOLO Moving**: lượt đến (`visits`), đội đi (`visit_staff`), chống trùng lịch có thời gian di chuyển, gợi ý KTV, check-in / check-out, giờ công, tiền thu hộ. Mã nằm gọn trong `packages/shared/src/dispatch.ts` (kiểu, quy tắc thuần: trùng giờ, gợi ý, cộng tháng), `apps/server/src/app/dispatch.ts` (nghiệp vụ), `apps/web/src/pages/Dispatch.tsx` và `apps/web/src/components/Visits.tsx` (giao diện), test `tests/dispatch.test.ts`. Ngành mới chỉ cần đổi trạng thái phiếu và nhãn, giữ nguyên phần này.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Maintenance |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `MaintenanceHoloAI` |
| Repo | GitHub `sondv18/holo_maintenance` (thư mục máy `D:/ai_code/holo_maintenance`) |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\MaintenanceHoloAI\data` |
| Tiền tố biến môi trường | `MN_` (`MN_DATA_DIR`, `MN_WEB_DIR`, `MN_PORT`, `MN_MODE`, `MN_ALLOW_LAN`, `MN_PUBLIC_HOSTS`, `MN_SECRET`…) |
| Khóa localStorage | `mn.` (`mn.lang`, `mn.mode`, `mn.accent`, `mn.menu`, `mn.nav`); hướng dẫn `holo.onb.v1.maintenance.*` |
| Gói | `@maintenance/shared`, `@maintenance/web`, `@maintenance/server` |
| Cổng mặc định | 48330 |
| Cookie phiên | `mnsid` (`SESSION_COOKIE` trong `apps/server/src/http/app.ts`). Cookie không phân biệt cổng: mỗi bản sao **phải đổi tên cookie**, nếu trùng thì các phần mềm HOLO chạy cùng 127.0.0.1 sẽ đăng xuất lẫn nhau |
| Mã phiếu | `BT-yyMMdd-NNN` |
| Ảnh Docker | `ghcr.io/sondv18/holo_maintenance` |

> Đã phát hành thì **không đổi tên kỹ thuật** (thư mục dữ liệu, exe, registry): máy đã cài sẽ mất dữ liệu. Chỉ đổi tên hiển thị.

## Giai đoạn 0 — Dựng khung (xong)

- Sao chép holo_repair (bỏ `node_modules`, `release`, `.git`, dữ liệu) → đổi tên theo bảng trên, phiên bản 0.1.0, bỏ ghi chú phát hành cũ.
- Vai trò owner / manager / dispatcher (tiếp nhận, điều phối) / tech (kỹ thuật viên) / storekeeper (thủ kho) và bảng quyền mục 9 của `02-dac-ta.md`.

**Xong khi:** typecheck, lint, test, build qua; đăng nhập được.

## Giai đoạn 1 — Lõi dịch vụ tại nhà và điều phối → bản 0.1.0 (xong)

| STT | Màn hình / phần | Quy tắc |
|---|---|---|
| 1 | Nhận yêu cầu (`/jobs/new`): khách, địa chỉ, khu vực, lưu ý khi đến, thiết bị, serial, kỹ năng, lỗi, ảnh, ưu tiên, giờ khách muốn, cọc | BR-01 → BR-05, BR-17 |
| 2 | Danh sách phiếu (`/jobs`): nhóm trạng thái, chưa hẹn lịch, trễ hẹn, khu vực, ưu tiên, KTV, tìm, Excel, tra bảo hành | BR-15, BR-19 |
| 3 | Lịch điều phối (`/dispatch`): ngày / tuần, phiếu chưa hẹn, bấm chỗ trống để hẹn, gợi ý KTV, chống trùng lịch | BR-30 → BR-32 |
| 4 | Chi tiết phiếu (`/jobs/:id`): lịch hẹn và giờ công (hẹn, đổi, hủy, check-in, check-out, sửa giờ công), báo giá, khách duyệt, xuất / hoàn vật tư, cọc, nghiệm thu, hủy, ảnh, lịch sử | BR-06 → BR-14, BR-16 → BR-24, BR-34 |
| 5 | Tiền KTV thu hộ (`/cod`) | BR-33 |
| 6 | Bảo dưỡng định kỳ (`/plans`) | BR-35 |
| 7 | Bảng việc, kho vật tư, in phiếu việc / báo giá / biên bản nghiệm thu | BR-11 → BR-13 |
| 8 | Tổng quan và báo cáo (phản hồi, đúng hẹn, sửa lần đầu, công thợ, lãi), Excel | BR-25, BR-36 |
| 9 | Tiền công có giờ công, chốt kỳ | TC-01 → TC-07, BR-23 |
| 10 | Khách hàng, nhân viên (kỹ năng, khu vực, đơn giá giờ), thu chi, cài đặt (thời gian di chuyển, thời lượng lượt, kỹ năng, khu vực) | |
| 11 | Tiếng Anh đầy đủ, tour hướng dẫn, dữ liệu mẫu `scripts/demo.mjs` | |

**Xong khi:** typecheck, lint, `TZ=UTC pnpm test`, build qua; chạy thử trên trình duyệt ở cổng 48330 với dữ liệu mẫu (sáng / tối, tiếng Anh).

## Giai đoạn 2 — sau 0.1

- App điện thoại cho KTV (PWA): lịch của tôi, check-in kèm vị trí, chụp ảnh, khách ký nghiệm thu trên màn hình.
- Bản đồ và tuyến đi trong ngày; ước lượng thời gian di chuyển theo khoảng cách thay cho một số phút cố định.
- Nhắn tin (SMS / Zalo OA) báo khách: đã hẹn lịch, KTV đang tới, báo giá; khách duyệt báo giá bằng đường dẫn. Nhắc khách trước kỳ bảo dưỡng.
- Hợp đồng bảo trì trọn gói (nhiều thiết bị, nhiều kỳ, thanh toán theo hợp đồng).
- Nhiều chi nhánh; kho theo xe của từng KTV; nhà cung cấp, công nợ nhập hàng.
- Bộ cài Windows và ảnh Docker bản 0.1 (CI khi tạo repo).

## Chạy khi phát triển

```bash
export PATH="/d/ai_code/pos_local/.tools/node:$PATH"
pnpm install
pnpm dev                       # máy chủ + giao diện
pnpm typecheck && pnpm lint && TZ=UTC pnpm test && pnpm build
# Chạy bản đã build với dữ liệu mẫu (thư mục dữ liệu trống):
MN_DATA_DIR=/tmp/mn MN_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
# MN_DEMO_OWNER_PASSWORD đặt mật khẩu chủ cơ sở; các tài khoản khác ghi vào file, không in ra màn hình
node scripts/demo.mjs http://127.0.0.1:48330 /tmp/mn/tai-khoan-mau.txt
```
