# 01 · Mô tả sản phẩm — HOLO Maintenance

> Phần mềm quản lý dịch vụ sửa chữa, bảo trì **tại nhà khách**: điện, nước, điều hòa, thiết bị gia dụng. Một phiếu việc đi từ lúc khách gọi báo hỏng, qua hẹn lịch và điều phối kỹ thuật viên, khảo sát, báo giá, làm, nghiệm thu, thu tiền, tới bảo hành và bảo dưỡng định kỳ. Miễn phí, mã nguồn mở (GPL-3.0-or-later).

## 1. Vấn đề

Cơ sở sửa điện nước, điều hòa nhỏ thường điều phối bằng điện thoại, nhóm chat và trí nhớ:

- **Lịch thợ chồng chéo.** Hẹn hai nhà cùng giờ, hoặc hai nhà sát giờ ở hai đầu thành phố; khách chờ, thợ chạy không kịp.
- **Không biết thợ nào hợp việc.** Việc điều hòa giao cho thợ điện, việc ở Cầu Giấy giao cho thợ đang ở Ba Đình.
- **Giờ công không rõ.** Thợ đến lúc nào, về lúc nào, làm mấy tiếng, tính lương theo giờ dựa vào lời kể.
- **Tiền thợ thu hộ thất lạc.** Thợ cầm tiền mặt của khách, cuối ngày không ai đối chiếu được ai đang giữ bao nhiêu.
- **Vật tư mang đi không về.** Xuất vật tư cho thợ không theo phiếu, dùng thừa không hoàn kho, cuối tháng không biết lãi thật.
- **Báo giá miệng, khách cãi.** Không có báo giá từng hạng mục, không có biên bản nghiệm thu.
- **Quên khách bảo dưỡng.** Điều hòa cần vệ sinh 6 tháng một lần nhưng không ai nhắc, mất khách quen.

## 2. Giải pháp

```
Nhận yêu cầu → Hẹn lịch, phân KTV → Check-in: Khảo sát → Báo giá → Khách duyệt → (Chờ vật tư, hẹn lại) → Làm → Kiểm tra
  → Chờ nghiệm thu → Check-out → Nghiệm thu, thu tiền → Bảo hành, bảo dưỡng định kỳ
```

1. **Nhận yêu cầu trong một màn:** khách (tự nhận khách cũ theo số điện thoại), địa chỉ, khu vực, lưu ý khi đến, thiết bị, serial, kỹ năng cần, lỗi, ảnh khách gửi, mức ưu tiên, giờ khách muốn.
2. **Lịch điều phối:** mỗi KTV một hàng theo giờ, phiếu chưa hẹn ở bên trái; bấm vào chỗ trống để hẹn. Phần mềm **gợi ý** người rảnh, đúng kỹ năng, đúng khu vực, ít việc; **chặn trùng lịch** có tính thời gian di chuyển giữa hai nhà. Đổi lịch phải ghi lý do.
3. **Check-in, check-out tại nhà khách:** tính phút công từng người trong đội, tiền giờ công theo đơn giá của từng KTV; trễ hẹn tô đỏ.
4. **Báo giá theo hạng mục** (vật tư từ kho, công từ bảng giá), khách duyệt **từng hạng mục**; phát sinh là báo giá bổ sung.
5. **Vật tư xuất theo phiếu**, chỉ cho hạng mục đã duyệt; hoàn vật tư thừa; giá vốn bình quân; nhập kho, kiểm kê.
6. **Nghiệm thu có biên bản:** người ký, thu đủ số còn lại (VietQR), ghi đã trả vật tư cũ. Phiếu chốt bảo hành từng hạng mục và hoa hồng KTV.
7. **Tiền KTV thu hộ:** tiền mặt thu tại nhà khách chưa vào két cho tới khi KTV nộp đủ cuối ca.
8. **Bảo hành liên kết phiếu gốc**, **bảo dưỡng định kỳ** theo chu kỳ tháng: đến hạn thì tạo phiếu và hẹn lịch.
9. **Tiền công, thu chi, báo cáo:** thời gian phản hồi, tỷ lệ đúng hẹn, tỷ lệ sửa lần đầu, công thợ, lãi từng phiếu, theo kỹ năng và khu vực; xuất Excel.
10. **Lưu vết:** mọi lần đổi trạng thái, đổi lịch, sửa giờ công, giảm giá, hủy đều ghi người, thời điểm, lý do.

## 3. Hai cách chạy

| | Chạy trên máy | Chạy trên VPS |
|---|---|---|
| Cài đặt | Bộ cài Windows `MaintenanceHoloAI-Setup.exe` | Docker, xem `04-cai-dat-vps.md` |
| Dữ liệu | `%LOCALAPPDATA%\MaintenanceHoloAI\data` | Thư mục `/data` của container |
| Dùng nhiều máy | Bật chia sẻ mạng LAN | Truy cập qua tên miền, HTTPS; KTV mở trên điện thoại |

## 4. Ai dùng

| Vai trò | Việc chính |
|---|---|
| Chủ cơ sở | Mọi việc, cài đặt, tài khoản, chốt kỳ tiền công |
| Quản lý | Điều phối, sửa giá, giảm giá, hủy phiếu, kho, thu chi, báo cáo |
| Tiếp nhận, điều phối | Nhận yêu cầu, hẹn lịch, phân KTV, đổi lịch, ghi nhận khách duyệt, nhận tiền KTV nộp, bảo dưỡng định kỳ |
| Kỹ thuật viên | Lịch của mình, check-in / check-out, khảo sát, báo giá, làm, xuất vật tư, nghiệm thu, thu tiền tại nhà khách |
| Thủ kho | Danh mục vật tư, nhập kho, kiểm kê, xuất vật tư theo phiếu |

## 5. Phạm vi

- **Bản 0.1 (đã làm):** toàn bộ vòng đời phiếu việc ở mục 2, điều phối và chống trùng lịch, giờ công, tiền thu hộ, kho vật tư, bảo hành, bảo dưỡng định kỳ, tiền công, thu chi, báo cáo, Excel, sao lưu, tiếng Việt và tiếng Anh.
- **Sau 0.1:** app KTV trên điện thoại (vị trí khi check-in, khách ký trên màn hình), bản đồ và tuyến đi, nhắn tin báo khách, hợp đồng bảo trì trọn gói, nhiều chi nhánh, kho theo xe.

## 6. Khuôn cho các phần mềm khác

Phần **điều phối** (lượt đến, đội đi, chống trùng lịch có thời gian di chuyển, gợi ý theo kỹ năng và khu vực, check-in / check-out, giờ công, tiền thu hộ) là khuôn cho **HOLO Cleaning** và **HOLO Moving**. Chỗ cần đổi khi nhân bản: trạng thái phiếu và bảng chuyển (`JOB_FLOW` trong `packages/shared/src/service.ts`), loại lượt (`VISIT_KINDS` trong `packages/shared/src/dispatch.ts`), nhãn và mẫu in. Xem `03-ke-hoach.md`.
