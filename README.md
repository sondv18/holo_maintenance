# HOLO Maintenance

Phần mềm quản lý dịch vụ sửa chữa, bảo trì **tại nhà khách** (điện, nước, điều hòa, thiết bị gia dụng): **phiếu việc nhiều trạng thái** từ lúc khách gọi báo hỏng đến lúc nghiệm thu, **lịch điều phối** kỹ thuật viên theo kỹ năng và khu vực có **chống trùng lịch**, check-in / check-out tính **giờ công**, báo giá cho khách duyệt từng hạng mục, vật tư xuất theo phiếu, tiền KTV thu hộ, bảo hành, **bảo dưỡng định kỳ**, tiền công, thu chi, báo cáo. Chạy trên máy Windows không cần mạng (điện thoại, máy tính bảng vào qua Wi-Fi) hoặc trên VPS gắn tên miền để KTV mở lịch trên điện thoại.

Giấy phép: GPL-3.0-or-later. Cùng khuôn với HOLO POS, HOLO Repair và HOLO Content.

## Cách dùng

```
Nhận yêu cầu → Hẹn lịch, phân KTV → Check-in: Khảo sát → Báo giá → Khách duyệt → (Chờ vật tư, hẹn lại) → Đang làm → Kiểm tra
  → Chờ nghiệm thu → Check-out → Nghiệm thu, thu tiền → Bảo hành, bảo dưỡng định kỳ
```

Quy tắc nghiệp vụ: [docs/02-dac-ta.md](docs/02-dac-ta.md). Kế hoạch các giai đoạn: [docs/03-ke-hoach.md](docs/03-ke-hoach.md).

## Trạng thái

Bản 0.1.0: nhận yêu cầu (địa chỉ, khu vực, lưu ý khi đến, thiết bị, serial, kỹ năng, ảnh, ưu tiên, giờ khách muốn, cọc), lịch điều phối theo ngày và tuần, gợi ý KTV rảnh / đúng kỹ năng / đúng khu vực, chống trùng lịch có thời gian di chuyển, đổi lịch có lý do, đội nhiều KTV, check-in / check-out, giờ công và tiền giờ công theo đơn giá từng KTV, trễ hẹn, báo giá vật tư và công, khách duyệt từng hạng mục, phát sinh, phí khảo sát khi không làm, xuất / hoàn vật tư theo phiếu, giá vốn bình quân, nghiệm thu có biên bản (nhiều cách trả, VietQR), tiền KTV thu hộ và nộp cuối ca, bảo hành theo hạng mục, phiếu bảo hành liên kết phiếu gốc, lịch bảo dưỡng định kỳ, lịch sử phiếu, tiền công (hoa hồng, giờ công, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ), khách hàng, thu chi, báo cáo (thời gian phản hồi, đúng hẹn, sửa lần đầu, công thợ, lãi từng phiếu) và Excel, 5 vai trò, sáng/tối, tiếng Việt/English, tour hướng dẫn.

## Chạy khi phát triển

Cần Node 26 và pnpm 10.

```bash
pnpm install
pnpm dev          # máy chủ :48330 (tsx watch) + giao diện Vite :5180
pnpm typecheck && pnpm lint && TZ=UTC pnpm test
pnpm build        # apps/web/dist + apps/server/dist/main.cjs
```

Chạy bản đã build:

```bash
MN_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
```

Mở trình duyệt tại địa chỉ máy chủ in ra, tạo tài khoản chủ cơ sở. Dữ liệu mẫu để thử (thư mục dữ liệu trống): `node scripts/demo.mjs http://127.0.0.1:48330 <file ghi tài khoản>` (mật khẩu sinh ngẫu nhiên, ghi vào file, không in ra màn hình; `MN_DEMO_OWNER_PASSWORD` đặt sẵn mật khẩu chủ cơ sở).

## Cài trên VPS

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_maintenance/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Docker + Caddy (HTTPS tự động), sao lưu hằng ngày. Chi tiết: [docs/04-cai-dat-vps.md](docs/04-cai-dat-vps.md).

## Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `MN_DATA_DIR` | Thư mục dữ liệu (`maintenance.db`, `secret.key`, log) | `%LOCALAPPDATA%\MaintenanceHoloAI\data` hoặc `~/.local/share/MaintenanceHoloAI/data` |
| `MN_PORT` | Cổng | 48330 (chế độ máy tự tìm cổng trống) |
| `MN_WEB_DIR` | Thư mục giao diện đã build | — |
| `MN_SECRET` | Chuỗi bí mật để mã hóa thông tin nhạy cảm (nên đặt trên VPS); nếu trống tự sinh `secret.key` | — |
| `MN_MODE` | `desktop` hoặc `server` (VPS) | desktop |
| `MN_PUBLIC_HOSTS` | Tên miền được phép (chế độ server) | — |
| `MN_SETUP_TOKEN` | Mã bắt buộc khi tạo tài khoản chủ trên VPS | sinh ngẫu nhiên, in ra log và file `setup-token.txt` |
| `MN_HOST`, `MN_ALLOW_LAN` | Địa chỉ lắng nghe (server); cho máy khác trong LAN truy cập (desktop) | 127.0.0.1 ở desktop, 0.0.0.0 ở server |
| `MN_SECURE_COOKIE`, `MN_TRUST_PROXY` | Cookie chỉ qua HTTPS; IP proxy tin cậy (sau Caddy/Nginx) | 1; loopback,uniquelocal |
| `MN_BACKUP_DIR`, `MN_BACKUP_KEEP` | Thư mục sao lưu hằng ngày; số bản giữ lại | `<dữ liệu>/backups`; 14 |

## Cấu trúc

```
apps/server     Fastify 5 + node:sqlite, API /api/v1
apps/web        React 19 + Vite + Tailwind 4 + TanStack Query
packages/shared Kiểu dữ liệu, Zod, vai trò/quyền, bản dịch
tests           Test API bằng vitest
docs            Mô tả, đặc tả, kế hoạch
```

Tài liệu chi tiết: [docs/README.md](docs/README.md).

## Miễn trừ trách nhiệm, điều khoản bổ sung, bảo mật

HOLO Maintenance được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
