// SPDX-License-Identifier: GPL-3.0-or-later
// Bản dịch tiếng Anh của module Hướng dẫn. Khóa = câu tiếng Việt gốc (như packages/shared/src/i18n/en).
// Để riêng trong module để chép sang app HOLO khác chỉ cần chép cả thư mục onboarding/
const en: Record<string, string> = {
  // Giao diện chung
  'Hướng dẫn': 'Guide',
  'Hướng dẫn màn này': 'Guide for this screen',
  'Có gì mới': "What's new",
  'Tiếp': 'Next',
  'Trước': 'Back',
  'Xong': 'Done',
  'Đóng': 'Close',
  'Bước {current}/{total}': 'Step {current}/{total}',
  'Xem': 'Start',
  'Xem lại': 'Replay',
  'Đã xem': 'Viewed',
  'Có cập nhật': 'Updated',
  'Mới': 'New',
  'Tất cả hướng dẫn': 'All guides',
  'Hướng dẫn từng bước': 'Step-by-step guides',
  'Bấm "Xem" để được chỉ từng bước ngay trên màn hình. Chỉ liệt kê các màn tài khoản của bạn được dùng.':
    'Click "Start" for an on-screen walkthrough. Only screens your account can use are listed.',
  'Hiện lại hướng dẫn cho người mới': 'Show beginner guides again',
  'Đã bật lại hướng dẫn cho người mới.': 'Beginner guides are back on.',
  'Bật hướng dẫn và mẹo trên màn hình': 'Show on-screen guides and tips',
  'Tắt thì không tự hiện hướng dẫn, ẩn nút ❓ và danh sách việc cần làm. Lưu riêng trên máy này cho tài khoản của bạn.':
    'When off, guides no longer start on their own and the ❓ button and to-do list are hidden. Saved on this device for your account.',
  'Hướng dẫn đang tắt. Bật lại để dùng nút ❓ và danh sách việc cần làm.': 'Guides are turned off. Turn them on to use the ❓ button and the to-do list.',
  'Hướng dẫn đã bị tắt khi đóng gói phần mềm.': 'Guides were disabled when this build was made.',
  'Hướng dẫn nhanh (văn bản)': 'Quick guide (text)',
  'Bản hướng dẫn dạng chữ hiện có bằng tiếng Việt.': 'The text guide is currently available in Vietnamese only.',
  'Không mở được hướng dẫn trên màn này.': 'Could not open the guide on this screen.',
  'Màn này chưa có hướng dẫn từng bước. Xem tất cả hướng dẫn?': 'This screen has no walkthrough yet. See all guides?',
  // Checklist
  'Việc cần làm để bắt đầu': 'Getting started',
  'Bấm một việc để được hướng dẫn từng bước.': 'Click a task for a step-by-step walkthrough.',
  '{done}/{total} việc': '{done}/{total} tasks',
  'Thu gọn': 'Collapse',
  'Mở rộng': 'Expand',
  'Ẩn': 'Hide',
  'Hiện danh sách việc cần làm': 'Show the to-do list',
  'Đã ẩn danh sách việc cần làm. Mở lại ở trang Hướng dẫn.': 'To-do list hidden. Reopen it from the Guide page.',
  'Tuyệt vời! Bạn đã hoàn thành các bước bắt đầu.': 'Great! You have finished getting started.',
  'Điền thông tin cơ sở': 'Fill in business details',
  'Lập bảng giá công': 'Set up labor prices',
  'Nhận yêu cầu đầu tiên': 'Log your first service request',
  'Hẹn lịch cho kỹ thuật viên': 'Book a visit for a technician',
  'Nghiệm thu, thu tiền lần đầu': 'Complete your first sign-off and payment',
  'Xem tiền công kỹ thuật viên': 'View technician pay',
  // Tour: Chào mừng
  'Chào mừng đến HOLO Maintenance': 'Welcome to HOLO Maintenance',
  'Làm quen menu, các con số của cơ sở và danh sách việc cần làm.': 'Get to know the menu, your key numbers and the to-do list.',
  'Hướng dẫn đi lần lượt qua các màn chính theo đường đi của một phiếu việc: nhận yêu cầu, hẹn lịch cho kỹ thuật viên, làm tại nhà khách, nghiệm thu, thu tiền. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.':
    'The guide follows a work order through the main screens: log the request, book a technician, work at the customer\'s home, sign-off, payment. Click "Next" to continue or "Skip" to stop; reopen and continue anytime from the Guide page.',
  'Menu chính': 'Main menu',
  'Phiếu việc, Lịch điều phối, Bảng việc, Bảo dưỡng định kỳ, Kho vật tư, Thu chi, Tiền công, Cài đặt. Bạn chỉ thấy các màn mà tài khoản được phép dùng.':
    'Work orders, Dispatch schedule, Board, Scheduled maintenance, Materials stock, Cash, Pay, Settings. You only see the screens your account may use.',
  'Phiếu theo từng bước': 'Work orders by step',
  'Số phiếu ở từng bước: mới nhận, đã hẹn lịch, đang khảo sát, chờ khách duyệt, chờ vật tư, đang làm, chờ nghiệm thu. Ô vàng là phiếu chưa hẹn lịch, ô đỏ là phiếu đã qua giờ hẹn mà KTV chưa check-in. Bấm một ô để xem danh sách.':
    'Work orders at each step: new, scheduled, surveying, awaiting approval, waiting for materials, in progress, awaiting sign-off. The yellow box counts orders without a visit, the red box counts visits past their time with no check-in. Click a box to see the list.',
  'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu thật). Bấm một việc để được hướng dẫn từng bước.':
    'Six tasks that tick themselves off as you complete them (based on your real data). Click a task for a step-by-step walkthrough.',
  'Cần trợ giúp?': 'Need help?',
  'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.':
    'The ❓ button in the corner runs the guide from the current screen to the end, or just this screen. The Guide page in the menu replays everything or continues where you stopped.',
  // Tour: Cài đặt cơ sở
  'Cài đặt cơ sở': 'Business settings',
  'Thông tin in trên phiếu, phí khảo sát, bảo hành công, khoảng nghỉ di chuyển giữa hai lượt.': 'Details printed on documents, survey fee, labor warranty, travel buffer between visits.',
  'Thông tin cơ sở': 'Business details',
  'Tên, địa chỉ, số điện thoại, tài khoản nhận chuyển khoản. Các thông tin này in trên phiếu việc, báo giá và biên bản nghiệm thu.':
    'Name, address, phone, bank account for transfers. They are printed on work orders, quotes and sign-off reports.',
  'Quy định dịch vụ': 'Service rules',
  'Phí khảo sát (thu khi khách không làm), số ngày bảo hành công, thời lượng một lượt mặc định và khoảng nghỉ di chuyển giữa hai lượt của cùng KTV (dùng để chặn trùng lịch).':
    "Survey fee (charged when the customer declines the work), labor warranty days, default visit length and the travel buffer between two visits of the same technician (used to block double booking).",
  'Lưu cài đặt': 'Save settings',
  'Bấm "Lưu thay đổi" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.':
    'Click "Save changes" after editing. This to-do item ticks itself off once a phone number or address is set.',
  // Tour: Bảng giá công
  'Bảng giá công': 'Labor prices',
  'Các công việc hay làm: giá công, hoa hồng kỹ thuật viên, số ngày bảo hành.': 'Common jobs: labor price, technician commission, warranty days.',
  'Tab Bảng giá công': 'Labor prices tab',
  'Bấm tab "Bảng giá công" để lập danh sách công việc: vệ sinh điều hòa, nạp gas, thay aptomat, sửa rò nước…':
    'Click the "Labor prices" tab to list your jobs: AC cleaning, gas refill, breaker replacement, leak repair…',
  'Thêm công việc': 'Add a job',
  'Mỗi công việc có giá công, nhóm, hoa hồng cho kỹ thuật viên (theo % hoặc số tiền) và số ngày bảo hành. Lúc báo giá chỉ cần chọn, không phải gõ lại.':
    'Each job has a labor price, group, technician commission (percent or fixed) and warranty days. Pick it when quoting instead of retyping.',
  // Tour: Kỹ năng, khu vực
  'Kỹ năng và khu vực': 'Skills and areas',
  'Kỹ năng, khu vực': 'Skills, areas',
  'Danh mục kỹ năng và khu vực dùng để gợi ý đúng KTV khi hẹn lịch.': 'Skill and area lists used to suggest the right technician when booking.',
  'Tab Kỹ năng, khu vực': 'Skills, areas tab',
  'Bấm tab "Kỹ năng, khu vực". Kỹ năng là loại việc (điện, nước, điều hòa), khu vực là quận hoặc tuyến KTV phụ trách.':
    'Click the "Skills, areas" tab. A skill is a type of work (electrical, plumbing, air conditioning); an area is a district or route a technician covers.',
  'Gắn cho phiếu và cho KTV': 'Tag work orders and technicians',
  'Phiếu ghi kỹ năng cần và khu vực của địa chỉ; hồ sơ KTV ghi kỹ năng và khu vực phụ trách. Lúc hẹn lịch phần mềm gợi ý người rảnh, đúng kỹ năng, đúng khu vực, ít việc trước.':
    "A work order records the skill needed and the address's area; a technician profile records skills and covered areas. When booking, the app suggests technicians who are free, skilled, local and least busy first.",
  // Tour: Nhân viên
  'Nhân viên và kỹ thuật viên': 'Staff and technicians',
  'Nhân viên': 'Staff',
  'Thêm kỹ thuật viên với kỹ năng, khu vực, đơn giá giờ công; tài khoản đăng nhập theo vai trò.': 'Add technicians with skills, areas and hourly rate; sign-in accounts by role.',
  'Thêm nhân viên': 'Add staff',
  'Thêm kỹ thuật viên kèm kỹ năng, khu vực phụ trách và đơn giá giờ công (nếu trả theo giờ). Tạo tài khoản khi người đó cần dùng phần mềm: tiếp nhận điều phối, kỹ thuật viên, thủ kho, quản lý.':
    'Add technicians with their skills, covered areas and hourly rate (if paid by the hour). Create an account when they need the app: intake and dispatch, technician, storekeeper, manager.',
  'Danh sách nhân viên': 'Staff list',
  'Người nghỉ việc thì bỏ chọn Đang làm, lịch sử phiếu, lịch hẹn và tiền công vẫn giữ.': 'When someone leaves, untick Active; their work orders, visits and pay history are kept.',
  // Tour: Kho vật tư
  'Kho vật tư': 'Materials stock',
  'Thêm vật tư, nhập kho, kiểm kê, xem lịch sử xuất nhập.': 'Add materials, receive stock, count stock, view movements.',
  'Thêm vật tư': 'Add a material',
  'Mã, tên, giá bán, mức tồn tối thiểu và số ngày bảo hành của vật tư, ví dụ aptomat, ống đồng, gas, vòi sen.':
    'Code, name, sale price, minimum stock and warranty days, e.g. breakers, copper pipe, refrigerant, shower heads.',
  'Tồn kho và nhập kho': 'Stock and receiving',
  'Các nút cuối mỗi dòng: nhập kho (ghi giá vốn, nhà cung cấp), kiểm kê, lịch sử, sửa. Vật tư sắp hết được báo ở Tổng quan.':
    'Buttons at the end of each row: receive (cost, supplier), count, history, edit. Low-stock materials are flagged on the Overview.',
  'Lịch sử xuất nhập': 'Stock movements',
  'Vật tư xuất theo từng phiếu việc cho KTV mang đi; dùng không hết thì hoàn về kho. Mọi lần nhập, xuất, điều chỉnh đều ghi lại ở đây.':
    'Materials are issued per work order for the technician to carry; leftovers are returned to stock. Every receipt, issue and adjustment is logged here.',
  // Tour: Nhận yêu cầu
  'Nhận yêu cầu': 'New request',
  'Ghi khách, địa chỉ, thiết bị, lỗi, mức ưu tiên và giờ khách muốn.': 'Record the customer, address, equipment, fault, priority and preferred time.',
  'Khách và địa chỉ': 'Customer and address',
  'Gõ số điện thoại: khách cũ tự hiện tên và địa chỉ. Ghi khu vực và lưu ý ra vào (gửi xe, đăng ký với bảo vệ) để KTV biết trước.':
    'Type the phone number: returning customers show their name and address. Add the area and access notes (parking, building security) so the technician knows ahead.',
  'Thiết bị': 'Equipment',
  'Thiết bị hoặc hạng mục (điều hòa, bình nóng lạnh, đường điện), hãng, model, số serial và kỹ năng cần. Serial và số điện thoại dùng để tra bảo hành về sau.':
    'Equipment or item (air conditioner, water heater, wiring), brand, model, serial number and skill needed. Serial and phone are used for warranty lookups later.',
  'Lỗi khách báo': 'Reported fault',
  'Ghi lỗi theo lời khách và chụp ảnh khách gửi nếu có.': "Write down the fault as the customer describes it and attach any photos they sent.",
  'Ưu tiên, giờ khách muốn, cọc': 'Priority, preferred time, deposit',
  'Chọn mức ưu tiên (khẩn cấp lên đầu danh sách), giờ khách muốn KTV đến, chi phí dự kiến và tiền cọc nếu có.':
    'Choose the priority (emergencies go to the top), when the customer wants the technician, the estimate and any deposit.',
  'Lưu phiếu': 'Save the work order',
  'Bấm "Lưu phiếu". Phiếu mới nằm ở mục Chưa hẹn lịch để điều phối phân KTV.': 'Click "Save". New orders wait under Not scheduled for dispatch to assign a technician.',
  // Tour: Lịch điều phối
  'Lịch điều phối': 'Dispatch schedule',
  'Hẹn lịch cho KTV theo ngày, tuần; phần mềm chặn trùng lịch và gợi ý đúng người.': 'Book technicians by day or week; the app blocks double booking and suggests the right person.',
  'Lịch theo kỹ thuật viên': 'Schedule by technician',
  'Mỗi hàng là một KTV, mỗi ô màu là một lượt đến nhà khách: xanh dương đã hẹn, vàng đang làm, xanh lá đã xong, viền đỏ là trễ hẹn. Đổi Ngày / Tuần ở góc trên. KTV chỉ thấy lịch của mình.':
    'Each row is a technician and each colored block is a home visit: blue booked, yellow in progress, green done, red border late. Switch Day / Week at the top. Technicians only see their own schedule.',
  'Phiếu chưa hẹn lịch': 'Unscheduled work orders',
  'Chọn một phiếu rồi bấm vào chỗ trống trên hàng của KTV để hẹn đúng giờ đó, hoặc bấm "Hẹn lịch" để xem gợi ý. Hai lượt của cùng KTV phải cách nhau đủ thời gian di chuyển, trùng thì phần mềm báo lỗi.':
    'Pick an order, then click a free spot on a technician\'s row to book that time, or click "Book visit" for suggestions. Two visits of the same technician need enough travel time between them; overlaps are rejected.',
  // Tour: Bảng việc
  'Bảng việc và xử lý phiếu': 'Board and handling a work order',
  'Bảng việc': 'Board',
  'Theo dõi phiếu theo từng bước, check-in tại nhà khách, báo giá, khách duyệt, xuất vật tư.': 'Track orders by step, check in on site, quote, customer approval, issue materials.',
  'Mỗi cột là một bước: mới nhận, đã hẹn lịch, khảo sát, chờ khách duyệt, chờ vật tư, đang làm, kiểm tra, chờ nghiệm thu. Thẻ đỏ là phiếu trễ hẹn. Bấm một thẻ để mở phiếu.':
    'Each column is a step: new, scheduled, survey, awaiting approval, waiting for materials, in progress, checking, awaiting sign-off. Red cards are late. Click a card to open the order.',
  'Xử lý một phiếu việc': 'Handling a work order',
  'Trong phiếu: KTV check-in khi tới nhà khách, khảo sát, báo giá (công + vật tư), ghi khách đồng ý từng hạng mục, xuất vật tư, làm, kiểm tra rồi chuyển Chờ nghiệm thu. Check-out khi rời đi để tính giờ công. Mọi lần đổi trạng thái, đổi lịch đều ghi ai làm, lúc nào, lý do.':
    'In the order: the technician checks in on arrival, surveys, quotes (labor + materials), records the customer\'s approval per line, gets materials issued, works, checks, then moves it to Awaiting sign-off. Check out when leaving to log labor time. Every status or schedule change records who, when and why.',
  // Tour: Phiếu việc
  'Phiếu việc, nghiệm thu và bảo hành': 'Work orders, sign-off and warranty',
  'Phiếu việc': 'Work orders',
  'Tìm phiếu, nghiệm thu thu tiền, tra bảo hành theo số điện thoại hoặc serial.': 'Find orders, sign off and collect payment, look up warranty by phone or serial.',
  'Lọc phiếu': 'Filter orders',
  'Đang xử lý, Chưa hẹn lịch, Trễ hẹn, Chờ nghiệm thu, Chờ khách duyệt, Đã nghiệm thu, Đã hủy; lọc thêm theo khu vực và mức ưu tiên.':
    'In progress, Not scheduled, Late, Awaiting sign-off, Awaiting approval, Signed off, Cancelled; also filter by area and priority.',
  'Tìm phiếu': 'Search orders',
  'Tìm theo mã phiếu, tên khách, số điện thoại, địa chỉ, thiết bị hoặc số serial.': 'Search by order code, customer name, phone, address, equipment or serial number.',
  'Nghiệm thu, thu tiền': 'Sign-off and payment',
  'Mở phiếu Chờ nghiệm thu, bấm "Nghiệm thu": ghi người ký nhận, thu tiền mặt (KTV thu hộ), chuyển khoản VietQR hoặc thẻ, in biên bản nghiệm thu. Hoa hồng KTV được chốt, phiếu tự tính bảo hành.':
    'Open an order Awaiting sign-off and click "Sign off": record who signed, take cash (collected by the technician), VietQR transfer or card, print the sign-off report. Technician commission is locked and warranty is calculated.',
  'Tra bảo hành': 'Warranty lookup',
  'Khách báo lỗi lại: gõ số điện thoại hoặc serial để xem hạng mục còn bảo hành, rồi mở phiếu bảo hành nối với phiếu gốc.':
    'Customer reports a repeat fault: type the phone or serial to see lines still under warranty, then open a warranty order linked to the original.',
  'Khách gọi điện hoặc nhắn tin: bấm đây để tạo phiếu mới.': 'Customer calls or messages: click here to create a new order.',
  // Tour: Bảo dưỡng định kỳ
  'Bảo dưỡng định kỳ': 'Scheduled maintenance',
  'Lịch bảo dưỡng theo chu kỳ cho thiết bị của khách; đến hạn thì tạo phiếu việc.': "Recurring maintenance plans for customers' equipment; create a work order when due.",
  'Lịch đến hạn': 'Due plans',
  'Danh sách thiết bị đến hạn bảo dưỡng trong 30 ngày. Bấm "Tạo phiếu kỳ này" để lập phiếu việc rồi hẹn lịch cho KTV; kỳ sau tự lùi một chu kỳ.':
    'Equipment due for maintenance within 30 days. Click "Create order for this round" to make a work order and book a technician; the next due date moves forward one cycle.',
  'Lập lịch bảo dưỡng': 'New maintenance plan',
  'Lập tay ở đây, hoặc ngay trên phiếu đã nghiệm thu bằng nút "Lập lịch bảo dưỡng" để lấy sẵn khách, địa chỉ, thiết bị.':
    'Create one here, or from a signed-off order with the "New maintenance plan" button to copy the customer, address and equipment.',
  // Tour: Tiền KTV thu hộ
  'Tiền KTV thu hộ': 'Technician cash',
  'Tiền mặt KTV thu tại nhà khách, nộp lại cuối ca.': 'Cash technicians collect on site and hand in at end of shift.',
  'KTV đang giữ tiền': 'Cash held by technicians',
  'Mỗi KTV một dòng: số tiền mặt đang giữ, từng khoản theo phiếu. Cuối ca KTV nộp đủ, bấm "Nhận tiền nộp"; tiền vào sổ quỹ của ngày nộp.':
    'One row per technician: cash held and each payment by order. At the end of the shift the technician hands in the full amount; click "Receive cash" and it enters the cash book on that day.',
  // Tour: Khách hàng
  'Khách hàng': 'Customers',
  'Danh bạ khách: địa chỉ, ghi chú ra vào, lịch sử phiếu việc, tổng chi tiêu.': 'Customer book: addresses, access notes, work order history, total spent.',
  'Tìm khách': 'Find a customer',
  'Gõ số điện thoại, tên hoặc địa chỉ. Khách tự lưu vào danh bạ khi nhận yêu cầu, không cần nhập trước.':
    'Type a phone number, name or address. Customers are saved automatically when you log a request, no need to enter them first.',
  'Danh sách khách': 'Customer list',
  'Mỗi dòng: số điện thoại, địa chỉ, số lần đến, tổng chi tiêu và lần gần nhất. Bấm một khách để sửa địa chỉ, ghi chú và xem lịch sử từng phiếu việc; bấm một phiếu để mở phiếu đó.':
    'Each row: phone, address, number of visits, total spent and last visit. Click a customer to edit the address and notes and see every work order; click an order to open it.',
  'Thêm khách': 'Add customer',
  'Thêm trước khách quen hoặc khách hợp đồng. Ghi chú những điều KTV cần biết: chung cư phải đăng ký thợ với bảo vệ, giờ có người ở nhà, liên hệ qua Zalo.':
    'Add regular or contract customers in advance. Note what technicians need to know: building security registration, when someone is home, contact via Zalo.',
  // Tour: Thu chi
  'Thu chi và kiểm két': 'Cash book and till count',
  'Thu chi': 'Cash',
  'Sổ quỹ tiền mặt, phiếu thu chi khác, kiểm két cuối ngày.': 'Cash book, other receipts and expenses, end-of-day till count.',
  'Sổ quỹ tiền mặt': 'Cash book',
  'Tiền mặt thu cọc và nghiệm thu tự vào sổ quỹ; tiền KTV thu hộ vào sổ ngày KTV nộp. Tồn đầu, thu, chi và tồn cuối của từng ngày.':
    'Cash deposits and sign-off payments go into the cash book automatically; technician-collected cash enters on the day it is handed in. Opening, in, out and closing balance per day.',
  'Phiếu thu, phiếu chi': 'Receipts and expenses',
  'Ghi các khoản khác: tiền thuê kho, xăng xe, mua dụng cụ, nhập vật tư trả tiền mặt.': 'Record other items: warehouse rent, fuel, tools, materials paid in cash.',
  'Kiểm két': 'Till count',
  'Cuối ngày đếm tiền thật trong két, phần mềm báo thừa hoặc thiếu so với sổ.': 'At the end of the day count the real cash; the app shows any surplus or shortfall against the book.',
  // Tour: Báo cáo
  'Báo cáo': 'Reports',
  'Doanh thu, lãi, thời gian phản hồi, tỷ lệ sửa lần đầu, công thợ, xuất Excel.': 'Revenue, profit, response time, first-time fix rate, technician labor, Excel export.',
  'Chọn khoảng ngày': 'Choose a date range',
  'Báo cáo nằm ở cuối màn Tổng quan: chọn hôm nay, tuần này, tháng này, tháng trước hoặc khoảng tùy ý.': 'Reports are at the bottom of the Overview: choose today, this week, this month, last month or a custom range.',
  'Số liệu tổng': 'Key figures',
  'Doanh thu, lãi gộp, số phiếu nghiệm thu, thời gian phản hồi trung bình (từ lúc nhận yêu cầu tới lúc KTV check-in), tỷ lệ đúng hẹn và sửa lần đầu.':
    'Revenue, gross profit, orders signed off, average response time (from logging the request to the technician checking in), on-time and first-time fix rates.',
  'Doanh thu theo ngày': 'Revenue by day',
  'Cột doanh thu từng ngày trong kỳ để thấy ngày đông việc, ngày vắng. Bên dưới có cơ cấu doanh thu (tiền công, vật tư, phí khảo sát, giá vốn), phản hồi theo mức ưu tiên, theo kỹ năng, khu vực, lãi từng phiếu và bảo hành.':
    'A bar per day of the period shows busy and quiet days. Below: revenue breakdown (labor, materials, inspection fees, cost), response by priority, by skill, by area, profit per order and warranty.',
  'Theo kỹ thuật viên': 'By technician',
  'Mỗi KTV: số phiếu, số lượt đến nhà khách, giờ công (check-in tới check-out), tiền công làm ra và hoa hồng. Dùng để chia việc cho đều và đối chiếu với màn Tiền công.':
    'Per technician: orders, home visits, labor hours (check-in to check-out), labor revenue and commission. Use it to spread work evenly and to cross-check the Pay screen.',
  'Xuất Excel': 'Export to Excel',
  'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.': 'Download the report for your accountant or records.',
  // Tour: Tiền công
  'Tiền công kỹ thuật viên': 'Technician pay',
  'Tiền công': 'Pay',
  'Hoa hồng theo phiếu, giờ công, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ.': 'Commission per order, labor hours, base salary, bonuses, penalties, advances, closing a period.',
  'Chọn kỳ': 'Choose a period',
  'Chọn tháng hoặc khoảng ngày cần xem tiền công.': 'Choose the month or date range to view pay.',
  'Tiền công từng người': 'Pay per person',
  'Còn nhận = hoa hồng + tiền giờ công + thưởng + lương cứng − phạt − tạm ứng. Giờ công tính từ check-in tới check-out của từng lượt. Kỹ thuật viên chỉ thấy tiền công của mình.':
    'Net pay = commission + hourly pay + bonus + base salary − penalties − advances. Labor time runs from check-in to check-out of each visit. Technicians only see their own pay.',
  // Tour: Giao diện
  'Giao diện và ngôn ngữ': 'Appearance and language',
  'Tiếng Việt / English, chế độ tối, màu chủ đạo, menu ngang hoặc dọc.': 'Vietnamese / English, dark mode, accent color, top or side menu.',
  'Ngôn ngữ': 'Language',
  'Đổi giữa tiếng Việt và English. Lưu riêng trên máy này.': 'Switch between Vietnamese and English. Saved on this device.',
  'Giao diện': 'Appearance',
  'Tab "Giao diện & ngôn ngữ": chế độ sáng / tối, màu chủ đạo, màu nền menu, menu ngang hoặc dọc, bật tắt hướng dẫn.':
    'The "Appearance & language" tab: light / dark mode, accent color, menu background, top or side menu, guides on or off.',
  'Tùy chỉnh giao diện': 'Customize the look',
  'Đổi xong áp dụng ngay, lưu riêng trên từng máy.': 'Changes apply at once and are saved per device.',
  // Hành trình
  'Hướng dẫn đầy đủ': 'Complete walkthrough',
  'Đi lần lượt qua các màn chính, từ cài đặt, bảng giá, kỹ thuật viên tới nhận yêu cầu, hẹn lịch, làm tại nhà khách, nghiệm thu và xem báo cáo.':
    'Goes through the main screens in order, from settings, prices and technicians to logging requests, booking visits, on-site work, sign-off and reports.',
  'Tổng quan': 'Overview',
  'Tiếp: {screen} →': 'Next: {screen} →',
  'Màn {screen}/{screens} · Bước {current}/{total}': 'Screen {screen}/{screens} · Step {current}/{total}',
  'Bỏ qua': 'Skip',
  'Dừng hướng dẫn': 'Stop the guide',
  'Xem toàn bộ từ đầu': 'Start from the beginning',
  'Tiếp tục từ chỗ dừng': 'Continue where you left off',
  'Đang dừng ở: {screen}': 'Stopped at: {screen}',
  'Từ màn này đến hết': 'From this screen to the end',
  'Chỉ màn này': 'This screen only',
  'Hướng dẫn theo từng màn': 'Guides by screen',
  'Xem lại một màn riêng lẻ.': 'Replay a single screen.',
  'Chạy liền mạch qua {n} màn; màn tài khoản của bạn không dùng sẽ tự bỏ qua.': 'Runs through {n} screens in one go; screens your account cannot use are skipped.',
};

export default en;
