# 02 · Đặc tả nghiệp vụ và kỹ thuật — HOLO Maintenance

Dịch vụ sửa chữa, bảo trì **tại nhà khách**: điện, nước, điều hòa, thiết bị gia dụng. Kỹ thuật viên (KTV) đi đến địa chỉ của khách theo lịch hẹn; phần mềm điều phối lịch, chống trùng lịch, ghi giờ công, vật tư mang đi, nghiệm thu, thu tiền và bảo dưỡng định kỳ.

Tiền lưu **số nguyên đồng**. Thời gian lưu **mili-giây UTC**, hiển thị theo giờ máy; "ngày" của phiếu, lượt hẹn, khoản thu và kỳ tiền công tính theo múi giờ của cơ sở trong Cài đặt. Máy chủ luôn tự tính lại tiền và giờ công (không tin số do giao diện gửi lên). Test đặt tên theo mã quy tắc (`tests/jobs.test.ts`, `tests/dispatch.test.ts`, `tests/api.test.ts`).

---

## 1. Quy trình nghiệp vụ

```
Nhận yêu cầu → Hẹn lịch (lượt đến) → KTV check-in: Khảo sát → Báo giá → Khách duyệt → (Chờ vật tư, hẹn lại) ⇄ Đang làm ⇄ Kiểm tra
   → Chờ nghiệm thu → KTV check-out → Nghiệm thu, thu tiền → Đã nghiệm thu → (bảo hành / bảo dưỡng định kỳ)
       khách không làm / không sửa được → Chờ nghiệm thu, thu phí khảo sát (BR-10)
       mọi trạng thái chưa nghiệm thu: Hủy (BR-20)
```

| Trạng thái (`status`) | Nghĩa |
|---|---|
| `new` Mới nhận | Vừa nhận yêu cầu, chưa có lượt hẹn |
| `scheduled` Đã hẹn lịch | Có lượt đến đã hẹn, KTV chưa tới |
| `surveying` Đang khảo sát | KTV đã check-in, đang xem tại chỗ |
| `quoted` Chờ khách duyệt | Có hạng mục chờ khách đồng ý |
| `waiting_parts` Chờ vật tư, hẹn lại | Khách đã duyệt, kho chưa đủ vật tư; cần hẹn lượt sau |
| `working` Đang làm | |
| `checking` Kiểm tra | Làm xong, đang thử lại |
| `ready` Chờ nghiệm thu | Sẵn sàng để khách nghiệm thu (đã làm, hoặc không làm: `result = not_repaired`) |
| `done` Đã nghiệm thu | Khách ký nghiệm thu, đã thu tiền, chốt bảo hành và hoa hồng. Không sửa được nữa |
| `cancelled` Đã hủy | Hủy trước khi nghiệm thu |

Bảng chuyển trạng thái bằng tay (`JOB_FLOW`, `packages/shared/src/service.ts`): `scheduled → surveying`; `surveying → ready`; `waiting_parts → working, ready`; `working → checking, waiting_parts, ready`; `checking → ready, working`; `ready → working`. Các bước khác đi qua thao tác riêng: Hẹn lịch (`new → scheduled`), Check-in (`scheduled → surveying`), Lập báo giá (→ `quoted`), Ghi nhận khách duyệt (→ `working` / `waiting_parts` / `ready`), Nghiệm thu (→ `done`), Hủy (→ `cancelled`). Hủy lượt hẹn cuối cùng của phiếu `scheduled` thì phiếu về `new`.

## 2. Quy tắc nghiệp vụ (BR)

### 2.1. Nhận yêu cầu

| Mã | Quy tắc |
|---|---|
| BR-01 | Phiếu bắt buộc có khách (tên hoặc số điện thoại), **địa chỉ làm việc**, thiết bị hoặc hạng mục và lỗi khách báo. Số điện thoại đã có thì gắn vào khách cũ. Ghi khu vực, kỹ năng cần, hãng, serial, lưu ý khi đến (gửi xe, bảo vệ), chi phí dự kiến. Serial đang có phiếu chưa xong thì **cảnh báo** (không chặn) |
| BR-02 | Mã phiếu theo ngày của cơ sở: `BT-yyMMdd-NNN`, tăng dần trong ngày, không trùng |
| BR-03 | Mọi thao tác tạo chứng từ (tạo phiếu, hẹn lượt, cọc, thu tiền, xuất kho, nhập kho, nghiệm thu, nộp tiền thu hộ, tạo phiếu bảo dưỡng) mang `clientKey`; gửi lại cùng khóa trả về kết quả cũ, không tạo thêm |
| BR-04 | Khu vực và kỹ năng phải có trong danh mục (Cài đặt › Kỹ năng, khu vực). Mức ưu tiên: không gấp, bình thường, gấp, khẩn cấp. Giờ khách mong KTV đến lưu mili-giây UTC |
| BR-05 | Ảnh hiện trường trước, trong, sau khi làm: JPEG, PNG hoặc WebP, tối đa 1,5 MB mỗi ảnh (giao diện tự thu nhỏ), tối đa 8 ảnh mỗi phiếu, lưu trong cơ sở dữ liệu (nằm trong bản sao lưu) |

### 2.2. Trạng thái và lịch sử

| Mã | Quy tắc |
|---|---|
| BR-06 | Chỉ chuyển theo bảng ở mục 1. Mỗi yêu cầu đổi trạng thái gửi kèm trạng thái người dùng đang thấy (`from`); khác trạng thái thật thì báo `409 STALE` để tải lại |
| BR-07 | Mọi thay đổi ghi `job_events` (chỉ thêm): loại, trạng thái trước và sau, ghi chú, dữ liệu kèm, người làm, thời điểm. Sửa thông tin phiếu bắt buộc lý do và lưu giá trị trước khi sửa |
| BR-15 | Lượt hẹn đã qua giờ đến mà KTV chưa check-in là **trễ hẹn**: tô đỏ ở lịch điều phối, danh sách, bảng việc, tổng quan; có bộ lọc riêng. Phiếu chưa có lượt hẹn nằm ở bộ lọc **Chưa hẹn lịch** |

### 2.3. Điều phối kỹ thuật viên (khuôn cho HOLO Cleaning, HOLO Moving)

| Mã | Quy tắc |
|---|---|
| BR-30 | Hẹn **lượt đến** (`visits`): loại lượt (khảo sát, sửa chữa thi công, hẹn lại, bảo hành, bảo dưỡng), giờ đến, giờ kết thúc (tối đa 12 giờ), **đội đi** 1–10 KTV, trưởng nhóm (mặc định người đầu tiên), ghi chú. KTV đầu tiên của lượt đầu tiên thành KTV chính của phiếu. **Gợi ý KTV** cho một khung giờ (`/dispatch/suggest`): người rảnh trước, rồi đúng kỹ năng, đúng khu vực, ít phút việc trong ngày; khác kỹ năng / khác khu vực chỉ là **cảnh báo**, không chặn |
| BR-31 | **Chống trùng lịch**: một KTV không có hai lượt (đã hẹn hoặc đang làm) chồng nhau, và giữa hai nhà khách phải cách nhau ít nhất **thời gian di chuyển** (Cài đặt, mặc định 30 phút). Trùng thì máy chủ trả `409 SCHEDULE_CONFLICT` kèm danh sách lượt trùng. Lượt đã hủy, đã xong không chặn |
| BR-32 | Đổi giờ, đổi đội của lượt chưa bắt đầu bắt buộc **lý do**, kiểm trùng lại, ghi lịch sử phiếu và nhật ký thao tác. Hủy lượt cũng cần lý do |
| BR-34 | **Giờ công**: KTV có tên trong đội check-in khi tới, check-out khi rời; mỗi KTV một dòng `visit_staff` ghi số phút và tiền giờ công = phút × đơn giá giờ của KTV (làm tròn đồng). Chưa check-out lượt trước thì không check-in nhà khác (`STILL_ON_SITE`). Sửa số phút cần quyền điều phối và lý do, ghi nhật ký; kỳ lương đã chốt thì khóa. Điều phối được check-in/out thay KTV |
| — | Lịch theo ngày, tuần của cơ sở (`/schedule`, tối đa 62 ngày): KTV chỉ thấy lượt của mình; điều phối thấy mọi KTV và danh sách phiếu chưa hẹn |

### 2.4. Báo giá và khách duyệt

| Mã | Quy tắc |
|---|---|
| BR-08 | Báo giá gồm dòng vật tư (chọn từ kho) và dòng công (chọn từ bảng giá công hoặc tự nhập tên). Giá mặc định lấy từ danh mục; giá khác cần quyền `job.price`; công tự nhập phải có giá. Lập lại chỉ thay các dòng **chờ duyệt**. **Phát sinh** giữa lúc làm là báo giá bổ sung (`quote_round` tăng), phiếu quay về Chờ khách duyệt |
| BR-09 | Khách duyệt hoặc từ chối **từng hạng mục**, ghi kênh xác nhận (tại nhà khách, gọi điện, tin nhắn). Sau duyệt: thiếu kho thì Chờ vật tư, đủ thì Đang làm. Dòng chưa duyệt không xuất kho được |
| BR-10 | Khách từ chối hết, hoặc báo **không sửa được**: phiếu sang Chờ nghiệm thu với `result = not_repaired`, khách trả **phí khảo sát** (Cài đặt, sửa trên phiếu cần quyền). Báo không sửa được thì phải hoàn kho vật tư đã xuất trước |
| BR-21 | Giảm giá cần quyền `job.price` và lý do, không lớn hơn tổng hạng mục đã duyệt; ghi nhật ký. Giảm giá phân bổ theo tỉ lệ vào các dòng khi nghiệm thu |

Tiền phải trả = tổng dòng đã duyệt − giảm giá; nếu không có dòng nào được duyệt thì bằng phí khảo sát.

### 2.5. Vật tư và kho

| Mã | Quy tắc |
|---|---|
| BR-11 | Chỉ xuất vật tư cho **dòng đã duyệt**, khi phiếu Chờ vật tư hoặc Đang làm; không vượt số lượng của dòng; tồn kho không âm. Mỗi lần xuất ghi `stock_moves` và chốt giá vốn bình quân vào dòng |
| BR-12 | **Hoàn vật tư thừa** về kho bắt buộc lý do. Hủy phiếu tự hoàn hết vật tư đã xuất |
| BR-13 | Giá vốn **bình quân gia quyền** cập nhật mỗi lần nhập kho. Kiểm kê: số đếm thực tế và lý do, ghi điều chỉnh chênh lệch. Giá vốn chỉ chủ cơ sở, quản lý, thủ kho thấy |
| BR-24 | Khi nghiệm thu ghi nhận đã trả vật tư cũ tháo ra cho khách hay không |

### 2.6. Nghiệm thu, tiền, tiền KTV thu hộ

| Mã | Quy tắc |
|---|---|
| BR-14 | Đổi KTV chính cần quyền `job.assign`; dòng công của KTV cũ (chưa nghiệm thu) chuyển sang KTV mới; ghi lịch sử |
| BR-16 | Nghiệm thu chỉ từ Chờ nghiệm thu và khi **không còn lượt đang làm** (KTV phải check-out trước, `409 VISIT_OPEN`): ghi người ký nghiệm thu (bắt buộc), số điện thoại; thu **đúng** số còn phải trả (tối đa 3 cách trả, có VietQR); khách trả trước dư thì hoàn tiền thừa. Lúc nghiệm thu chốt: giảm giá phân bổ, hoa hồng từng dòng công, **hạn bảo hành từng dòng**; các lượt hẹn chưa đến tự hủy. In biên bản nghiệm thu |
| BR-17 | Cọc lúc nhận yêu cầu hoặc thu trước bất kỳ lúc nào (quyền `job.accept`). Hủy phiếu đã thu tiền thì lập chứng từ hoàn tiền |
| BR-18 | Phiếu đã nghiệm thu **không sửa, không hủy**. Điều chỉnh bằng chứng từ liên kết: hoàn tiền (quyền `job.cancel`, lý do) hoặc phiếu bảo hành |
| BR-20 | Hủy phiếu cần quyền `job.cancel` và lý do; không được khi KTV đang ở nhà khách (`VISIT_OPEN`) hoặc KTV còn giữ tiền thu hộ của phiếu (`COD_HELD`); tự hoàn kho, hoàn tiền đã thu, hủy lịch hẹn |
| BR-22 | Hoa hồng dòng công: phần trăm trên tiền công sau giảm giá, hoặc số tiền cố định; mức riêng của KTV ghi đè mức chung. Chốt lúc nghiệm thu |
| BR-33 | **Tiền KTV thu hộ**: khoản tiền mặt có `collector_staff_id` (KTV thu tại nhà khách) **chưa vào két** cho tới khi nộp. Nộp (`/cod/remit`, quyền `cod.remit`) phải đúng tổng số KTV đang giữ, sai thì `409 STALE` để tải lại; tiền vào sổ quỹ của ngày nộp. Chỉ tiền mặt mới ghi thu hộ |

### 2.7. Bảo hành và bảo dưỡng định kỳ

| Mã | Quy tắc |
|---|---|
| BR-19 | Tra bảo hành theo serial, số điện thoại, địa chỉ hoặc mã phiếu (chỉ phiếu đã nghiệm thu). Phiếu bảo hành **liên kết phiếu gốc** (`warranty_of`), không tính phí khảo sát. Dòng chọn hạng mục bảo hành còn hạn thì giá 0, hết hạn tính như thường |
| BR-35 | **Lịch bảo dưỡng định kỳ** (`maintenance_plans`): khách, địa chỉ, khu vực, kỹ năng, thiết bị, chu kỳ 1–60 tháng, kỳ tới, công việc mặc định. Lập từ phiếu đã nghiệm thu (mỗi thiết bị một lịch đang chạy) hoặc lập tay. **Tạo phiếu cho kỳ đến hạn**: gửi kèm kỳ đang thấy (khác thì `STALE`), mỗi kỳ một phiếu, kỳ sau lùi một chu kỳ (cộng tháng giữ ngày cuối tháng: 31/1 + 1 tháng = 28 hoặc 29/2) |

### 2.8. Tiền công (TC)

| Mã | Quy tắc |
|---|---|
| TC-01 | Mỗi công việc có hoa hồng (phần trăm hoặc cố định); đặt mức riêng cho từng KTV |
| TC-02 | Hoa hồng lưu cố định trên dòng lúc nghiệm thu; đổi mức sau đó không đổi tiền công cũ |
| TC-04 | Khoản theo kỳ: thưởng, phạt, tạm ứng; lương cứng tháng theo ngày áp dụng |
| TC-05 | Bảng tiền công theo kỳ: số phiếu nghiệm thu, tiền công làm ra, hoa hồng, **phút công và tiền giờ công** (theo ngày check-out), thưởng, phạt, tạm ứng, lương cứng, còn nhận. KTV xem của mình; xuất Excel |
| TC-06 / BR-23 | Chốt kỳ (chủ cơ sở): sau khi chốt không nghiệm thu, không check-out, không sửa giờ công, không hoàn tiền, không sửa khoản tiền công vào ngày trong kỳ; mở chốt có ghi nhật ký |
| TC-07 | Đội nhiều KTV: mỗi người có phút công và tiền giờ công riêng theo đơn giá của mình |

### 2.9. Báo cáo (BR-25, BR-36)

Theo kỳ: phiếu nhận, nghiệm thu, hủy, không sửa; doanh thu (công, vật tư, phí khảo sát), giảm giá, giá vốn vật tư, lãi gộp, hoàn tiền; theo cách trả; theo ngày; **theo KTV** (phiếu, lượt, giờ công, tiền công, hoa hồng); **theo kỹ năng, theo khu vực**; **thời gian phản hồi** (nhận yêu cầu → check-in đầu tiên) trung bình và theo mức ưu tiên; **tỷ lệ đúng hẹn** (check-in không trễ quá 15 phút so với giờ hẹn); **tỷ lệ sửa lần đầu** (phiếu nghiệm thu chỉ cần một lượt, không phát sinh bảo hành); **lãi từng phiếu** (doanh thu − giá vốn vật tư − hoa hồng − tiền giờ công); phiếu bảo hành và lỗi lặp theo thiết bị; vật tư dùng nhiều, dưới tồn tối thiểu; tiền KTV đang giữ; thu chi và lãi lỗ. Xuất Excel báo cáo, danh sách phiếu, tiền công.

## 3. Kiểm soát chung

| Yêu cầu | Cách làm |
|---|---|
| Phân quyền theo vai trò | Bảng mục 9; máy chủ kiểm lại mọi API (`requirePerm`), giao diện chỉ ẩn nút |
| Chi nhánh | Bản 0.1 một cơ sở. Nhiều chi nhánh là việc sau 0.1 (`03-ke-hoach.md`) |
| Lưu người, thời điểm, lý do sửa, hủy, giảm giá | `job_events` + `audit_log`; lý do bắt buộc khi sửa thông tin, đổi lịch, hủy lịch, sửa giờ công, giảm giá, hủy, hoàn tiền, hoàn kho, kiểm kê |
| Giao dịch đã chốt điều chỉnh bằng chứng từ liên kết | BR-18, TC-06 |
| Chống gửi trùng | BR-03 |
| Tìm kiếm, lọc, xuất Excel | Danh sách phiếu: mã, tên, số điện thoại, địa chỉ, thiết bị, serial; lọc nhóm trạng thái, chưa hẹn lịch, trễ hẹn, khu vực, ưu tiên, KTV; Excel ghi giờ theo múi giờ cơ sở |
| Sao lưu | Theo khuôn: tự động hằng ngày và trước khi nâng cấp, tải bản sao lưu, khôi phục |
| Đối soát cuối ca | Tiền KTV thu hộ nộp lại cuối ca; sổ quỹ theo ngày, kiểm két; chốt kỳ tiền công |

## 4. Các phân hệ

| Phân hệ | Chức năng |
|---|---|
| Phiếu việc | Danh sách, lọc, tìm, Excel, tra bảo hành, nhận yêu cầu, chi tiết phiếu (thao tác theo trạng thái, lịch hẹn và giờ công, báo giá, duyệt, xuất/hoàn kho, tiền, ảnh, lịch sử) |
| Lịch điều phối | Theo ngày (trục giờ theo KTV) và theo tuần; phiếu chưa hẹn bên trái; bấm chỗ trống để hẹn; gợi ý KTV; KTV xem Lịch của tôi |
| Bảng việc | Cột theo trạng thái đang mở, trễ hẹn tô đỏ |
| Bảo dưỡng định kỳ | Lịch đến hạn 30 ngày, tất cả; lập, sửa, ngưng; tạo phiếu cho kỳ |
| Tiền KTV thu hộ | KTV đang giữ bao nhiêu, từng khoản, nhận tiền nộp, lịch sử nộp |
| Kho vật tư | Danh mục, tồn, đang chờ, giá bán, giá vốn, nhập kho, kiểm kê, lịch sử |
| In | Phiếu việc, báo giá, biên bản nghiệm thu và bảo hành (khổ 80 / 58 mm, KTV mang máy in nhỏ) |
| Khách hàng | Tìm, địa chỉ, ghi chú, lịch sử phiếu, tổng chi tiêu |
| Nhân viên | KTV có kỹ năng, khu vực, đơn giá giờ công; tài khoản; lương cứng; hoa hồng riêng |
| Thu chi, tiền công, tổng quan | Sổ quỹ (gồm tiền KTV nộp), kiểm két; tiền công có giờ công; báo cáo mục 2.9 |
| Cài đặt | Thông tin cơ sở, phí khảo sát, bảo hành công, thời gian di chuyển, thời lượng lượt mặc định, điều khoản in, bảng giá công, kỹ năng và khu vực, VietQR, giao diện, ngôn ngữ, sao lưu |

## 9. Phân quyền

| Quyền | Chủ cơ sở | Quản lý | Tiếp nhận, điều phối | Kỹ thuật viên | Thủ kho |
|---|---|---|---|---|---|
| `job.view` xem phiếu, bảng việc, lịch | ✓ | ✓ | ✓ | ✓ (lịch của mình) | ✓ |
| `job.create` nhận yêu cầu, sửa phiếu | ✓ | ✓ | ✓ | | |
| `job.work` khảo sát, báo giá, tiến độ | ✓ | ✓ | | ✓ | |
| `job.assign` đổi KTV chính | ✓ | ✓ | ✓ | | |
| `job.approve` ghi nhận khách duyệt | ✓ | ✓ | ✓ | ✓ | |
| `job.accept` cọc, nghiệm thu, thu tiền | ✓ | ✓ | ✓ | ✓ | |
| `job.price` sửa giá, giảm giá, phí khảo sát | ✓ | ✓ | | | |
| `job.cancel` hủy phiếu, hoàn tiền | ✓ | ✓ | | | |
| `dispatch.manage` hẹn lịch, đổi lịch, sửa giờ công | ✓ | ✓ | ✓ | | |
| `visit.work` check-in, check-out | ✓ | ✓ | ✓ | ✓ (lượt có tên) | |
| `plan.manage` bảo dưỡng định kỳ | ✓ | ✓ | ✓ | | |
| `cod.remit` nhận tiền KTV nộp | ✓ | ✓ | ✓ | | |
| `part.issue` xuất, hoàn vật tư | ✓ | ✓ | | ✓ | ✓ |
| `stock.manage` vật tư, nhập kho, kiểm kê | ✓ | ✓ | | | ✓ |
| `customer.manage` khách hàng | ✓ | ✓ | ✓ | | |
| `cash.manage` thu chi | ✓ | ✓ | | | |
| `report.view`, `payroll.view_all`, `payroll.manage` | ✓ | ✓ | | | |
| `payroll.close`, `catalog.manage`, `settings.manage`, `users.manage` | ✓ | | | | |

Mọi người xem được tiền công của chính mình.

## 10. Dữ liệu

Kiến trúc theo khuôn HOLO: Fastify + `node:sqlite`. Migration chỉ thêm mới (`apps/server/src/db/migrations.ts`).

| Bảng | Nội dung chính |
|---|---|
| `users`, `sessions`, `settings`, `audit_log` | Theo khuôn |
| `services` | Bảng giá công: nhóm, giá, hoa hồng, ngày bảo hành |
| `skills`, `areas` | Danh mục kỹ năng, khu vực |
| `staff`, `staff_skills`, `staff_areas`, `staff_service_rates`, `staff_salaries` | Nhân viên (`is_tech`, đơn giá giờ công), kỹ năng, khu vực phụ trách, hoa hồng riêng, lương cứng |
| `customers` | Khách hàng, địa chỉ |
| `parts` | Vật tư: mã, tên, giá bán, tồn (`CHECK >= 0`), giá vốn bình quân, tồn tối thiểu, ngày bảo hành |
| `jobs` | Phiếu: mã, ngày, trạng thái, kết quả, khách, địa chỉ, khu vực, kỹ năng, thiết bị, serial, lỗi, ưu tiên, giờ khách muốn, lưu ý khi đến, KTV chính, lần check-in đầu, phiếu gốc bảo hành, lịch bảo dưỡng, chẩn đoán, báo giá, phí khảo sát, giảm giá, người ký nghiệm thu, hủy, `client_key` |
| `visits`, `visit_staff` | Lượt đến: loại, giờ đến, giờ kết thúc, trạng thái, check-in, check-out, kết quả, lý do hủy; đội đi, trưởng nhóm, phút công, đơn giá, tiền giờ công, ngày tính lương |
| `job_lines` | Dòng báo giá: vật tư hoặc công, số lượng, giá, duyệt, lần báo giá, KTV, đã xuất, giá vốn, bảo hành, giảm giá phân bổ, hoa hồng |
| `stock_moves` | Nhập, xuất theo phiếu, hoàn, điều chỉnh |
| `job_payments` | Cọc, thu, hoàn: cách trả, số tiền, ngày, KTV thu hộ, lần nộp |
| `cod_remits` | Lần KTV nộp tiền thu hộ |
| `maintenance_plans` | Lịch bảo dưỡng định kỳ |
| `job_events`, `job_photos` | Lịch sử phiếu (BR-07), ảnh hiện trường |
| `cash_entries`, `cash_counts`, `payroll_items`, `payroll_periods` | Thu chi, kiểm két, khoản tiền công, kỳ đã chốt |

## 11. Cập nhật tức thời giữa các máy

Máy chủ phát sự kiện qua SSE (`/api/v1/events`) với loại `jobs`, `schedule`, `plans`, `stock`, `catalog`; các màn đang mở (lịch điều phối, danh sách, bảng việc, chi tiết phiếu, kho) tự tải lại. Sau khi lưu giờ hẹn, màn chi tiết tải lại phiếu và lượt hẹn ngay.

## 12. Kiểm thử bắt buộc

- Mỗi quy tắc BR-01 đến BR-36 và TC có ít nhất một test API (fastify inject) mang mã trong tên; giờ hẹn dùng mốc UTC cố định, chạy được ở mọi múi giờ (`TZ=UTC pnpm test`).
- Phân quyền theo bảng mục 9 (`tests/api.test.ts`).
- Tiền khớp từng đồng: phải trả, đã thu, hoàn, hoa hồng, giờ công, giá vốn bình quân, tiền thu hộ.
- i18n đủ bản dịch tiếng Anh cho mọi câu `t()` và nhãn trạng thái (`tests/i18n.test.ts`); không còn chữ ngành của khuôn (`tests/i18n-nganh.test.ts`).
