// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Maintenance. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.en.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector có trong mã nguồn.
// Quyền (perms) lấy đúng quyền của menu / nút trong app (packages/shared/src/roles.ts).
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Maintenance',
  screen: 'Tổng quan',
  summary: 'Làm quen menu, các con số của cơ sở và danh sách việc cần làm.',
  routes: ['/dashboard'],
  steps: [
    {
      route: '/dashboard',
      title: 'Chào mừng đến HOLO Maintenance',
      body: 'Hướng dẫn đi lần lượt qua các màn chính theo đường đi của một phiếu việc: nhận yêu cầu, hẹn lịch cho kỹ thuật viên, làm tại nhà khách, nghiệm thu, thu tiền. Bấm "Tiếp" để xem, "Bỏ qua" để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Phiếu việc, Lịch điều phối, Bảng việc, Bảo dưỡng định kỳ, Kho vật tư, Thu chi, Tiền công, Cài đặt. Bạn chỉ thấy các màn mà tài khoản được phép dùng.',
      side: 'right',
    },
    {
      target: 'dash-status',
      optional: true,
      title: 'Phiếu theo từng bước',
      body: 'Số phiếu ở từng bước: mới nhận, đã hẹn lịch, đang khảo sát, chờ khách duyệt, chờ vật tư, đang làm, chờ nghiệm thu. Ô vàng là phiếu chưa hẹn lịch, ô đỏ là phiếu đã qua giờ hẹn mà KTV chưa check-in. Bấm một ô để xem danh sách.',
      side: 'bottom',
    },
    {
      target: 'onb-checklist',
      optional: true,
      title: 'Việc cần làm để bắt đầu',
      body: 'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu thật). Bấm một việc để được hướng dẫn từng bước.',
      side: 'bottom',
    },
    {
      target: 'onb-help',
      title: 'Cần trợ giúp?',
      body: 'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.',
      side: 'left',
    },
  ],
};

const shop: TourDef = {
  id: 'shop',
  title: 'Cài đặt cơ sở',
  screen: 'Cài đặt cơ sở',
  summary: 'Thông tin in trên phiếu, phí khảo sát, bảo hành công, khoảng nghỉ di chuyển giữa hai lượt.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-shop',
      route: '/settings',
      title: 'Thông tin cơ sở',
      body: 'Tên, địa chỉ, số điện thoại, tài khoản nhận chuyển khoản. Các thông tin này in trên phiếu việc, báo giá và biên bản nghiệm thu.',
      side: 'bottom',
    },
    {
      target: 'settings-rules',
      title: 'Quy định dịch vụ',
      body: 'Phí khảo sát (thu khi khách không làm), số ngày bảo hành công, thời lượng một lượt mặc định và khoảng nghỉ di chuyển giữa hai lượt của cùng KTV (dùng để chặn trùng lịch).',
      side: 'top',
    },
    {
      target: 'settings-save',
      title: 'Lưu cài đặt',
      body: 'Bấm "Lưu thay đổi" sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.',
      side: 'bottom',
    },
  ],
};

const services: TourDef = {
  id: 'services',
  title: 'Bảng giá công',
  screen: 'Bảng giá công',
  summary: 'Các công việc hay làm: giá công, hoa hồng kỹ thuật viên, số ngày bảo hành.',
  routes: ['/settings'],
  perms: ['catalog.manage'],
  steps: [
    {
      target: 'settings-tabs',
      route: '/settings',
      title: 'Tab Bảng giá công',
      body: 'Bấm tab "Bảng giá công" để lập danh sách công việc: vệ sinh điều hòa, nạp gas, thay aptomat, sửa rò nước…',
      side: 'bottom',
      advanceWhen: { appear: 'services-add' },
    },
    {
      target: 'services-add',
      optional: true,
      title: 'Thêm công việc',
      body: 'Mỗi công việc có giá công, nhóm, hoa hồng cho kỹ thuật viên (theo % hoặc số tiền) và số ngày bảo hành. Lúc báo giá chỉ cần chọn, không phải gõ lại.',
      side: 'left',
    },
  ],
};

const skills: TourDef = {
  id: 'skills',
  title: 'Kỹ năng và khu vực',
  screen: 'Kỹ năng, khu vực',
  summary: 'Danh mục kỹ năng và khu vực dùng để gợi ý đúng KTV khi hẹn lịch.',
  routes: ['/settings'],
  perms: ['catalog.manage'],
  steps: [
    {
      target: 'settings-tabs',
      route: '/settings',
      title: 'Tab Kỹ năng, khu vực',
      body: 'Bấm tab "Kỹ năng, khu vực". Kỹ năng là loại việc (điện, nước, điều hòa), khu vực là quận hoặc tuyến KTV phụ trách.',
      side: 'bottom',
      advanceWhen: { appear: 'settings-dispatch' },
    },
    {
      target: 'settings-dispatch',
      optional: true,
      title: 'Gắn cho phiếu và cho KTV',
      body: 'Phiếu ghi kỹ năng cần và khu vực của địa chỉ; hồ sơ KTV ghi kỹ năng và khu vực phụ trách. Lúc hẹn lịch phần mềm gợi ý người rảnh, đúng kỹ năng, đúng khu vực, ít việc trước.',
      side: 'top',
    },
  ],
};

const staff: TourDef = {
  id: 'staff',
  title: 'Nhân viên và kỹ thuật viên',
  screen: 'Nhân viên',
  summary: 'Thêm kỹ thuật viên với kỹ năng, khu vực, đơn giá giờ công; tài khoản đăng nhập theo vai trò.',
  routes: ['/staff'],
  perms: ['users.manage'],
  steps: [
    {
      target: 'staff-add',
      route: '/staff',
      title: 'Thêm nhân viên',
      body: 'Thêm kỹ thuật viên kèm kỹ năng, khu vực phụ trách và đơn giá giờ công (nếu trả theo giờ). Tạo tài khoản khi người đó cần dùng phần mềm: tiếp nhận điều phối, kỹ thuật viên, thủ kho, quản lý.',
      side: 'left',
    },
    {
      target: 'staff-list',
      title: 'Danh sách nhân viên',
      body: 'Người nghỉ việc thì bỏ chọn Đang làm, lịch sử phiếu, lịch hẹn và tiền công vẫn giữ.',
      side: 'top',
    },
  ],
};

const parts: TourDef = {
  id: 'parts',
  title: 'Kho vật tư',
  screen: 'Kho vật tư',
  summary: 'Thêm vật tư, nhập kho, kiểm kê, xem lịch sử xuất nhập.',
  routes: ['/parts'],
  perms: ['stock.manage'],
  steps: [
    {
      target: 'parts-add',
      route: '/parts',
      title: 'Thêm vật tư',
      body: 'Mã, tên, giá bán, mức tồn tối thiểu và số ngày bảo hành của vật tư, ví dụ aptomat, ống đồng, gas, vòi sen.',
      side: 'left',
    },
    {
      target: 'parts-list',
      title: 'Tồn kho và nhập kho',
      body: 'Các nút cuối mỗi dòng: nhập kho (ghi giá vốn, nhà cung cấp), kiểm kê, lịch sử, sửa. Vật tư sắp hết được báo ở Tổng quan.',
      side: 'top',
    },
    {
      target: 'parts-tabs',
      title: 'Lịch sử xuất nhập',
      body: 'Vật tư xuất theo từng phiếu việc cho KTV mang đi; dùng không hết thì hoàn về kho. Mọi lần nhập, xuất, điều chỉnh đều ghi lại ở đây.',
      side: 'bottom',
    },
  ],
};

const intake: TourDef = {
  id: 'intake',
  title: 'Nhận yêu cầu',
  screen: 'Nhận yêu cầu',
  summary: 'Ghi khách, địa chỉ, thiết bị, lỗi, mức ưu tiên và giờ khách muốn.',
  routes: ['/jobs/new'],
  perms: ['job.create'],
  steps: [
    {
      target: 'intake-customer',
      route: '/jobs/new',
      title: 'Khách và địa chỉ',
      body: 'Gõ số điện thoại: khách cũ tự hiện tên và địa chỉ. Ghi khu vực và lưu ý ra vào (gửi xe, đăng ký với bảo vệ) để KTV biết trước.',
      side: 'bottom',
    },
    {
      target: 'intake-device',
      title: 'Thiết bị',
      body: 'Thiết bị hoặc hạng mục (điều hòa, bình nóng lạnh, đường điện), hãng, model, số serial và kỹ năng cần. Serial và số điện thoại dùng để tra bảo hành về sau.',
      side: 'bottom',
    },
    {
      target: 'intake-condition',
      title: 'Lỗi khách báo',
      body: 'Ghi lỗi theo lời khách và chụp ảnh khách gửi nếu có.',
      side: 'top',
    },
    {
      target: 'intake-promise',
      title: 'Ưu tiên, giờ khách muốn, cọc',
      body: 'Chọn mức ưu tiên (khẩn cấp lên đầu danh sách), giờ khách muốn KTV đến, chi phí dự kiến và tiền cọc nếu có.',
      side: 'top',
    },
    {
      target: 'intake-save',
      title: 'Lưu phiếu',
      body: 'Bấm "Lưu phiếu". Phiếu mới nằm ở mục Chưa hẹn lịch để điều phối phân KTV.',
      side: 'bottom',
    },
  ],
};

const dispatch: TourDef = {
  id: 'dispatch',
  title: 'Lịch điều phối',
  screen: 'Lịch điều phối',
  summary: 'Hẹn lịch cho KTV theo ngày, tuần; phần mềm chặn trùng lịch và gợi ý đúng người.',
  routes: ['/dispatch'],
  perms: ['job.view'],
  steps: [
    {
      target: 'dispatch-board',
      route: '/dispatch',
      title: 'Lịch theo kỹ thuật viên',
      body: 'Mỗi hàng là một KTV, mỗi ô màu là một lượt đến nhà khách: xanh dương đã hẹn, vàng đang làm, xanh lá đã xong, viền đỏ là trễ hẹn. Đổi Ngày / Tuần ở góc trên. KTV chỉ thấy lịch của mình.',
      side: 'top',
    },
    {
      target: 'dispatch-unscheduled',
      optional: true,
      title: 'Phiếu chưa hẹn lịch',
      body: 'Chọn một phiếu rồi bấm vào chỗ trống trên hàng của KTV để hẹn đúng giờ đó, hoặc bấm "Hẹn lịch" để xem gợi ý. Hai lượt của cùng KTV phải cách nhau đủ thời gian di chuyển, trùng thì phần mềm báo lỗi.',
      side: 'right',
    },
  ],
};

const board: TourDef = {
  id: 'board',
  title: 'Bảng việc và xử lý phiếu',
  screen: 'Bảng việc',
  summary: 'Theo dõi phiếu theo từng bước, check-in tại nhà khách, báo giá, khách duyệt, xuất vật tư.',
  routes: ['/board'],
  perms: ['job.view'],
  steps: [
    {
      target: 'board-columns',
      route: '/board',
      title: 'Phiếu theo từng bước',
      body: 'Mỗi cột là một bước: mới nhận, đã hẹn lịch, khảo sát, chờ khách duyệt, chờ vật tư, đang làm, kiểm tra, chờ nghiệm thu. Thẻ đỏ là phiếu trễ hẹn. Bấm một thẻ để mở phiếu.',
      side: 'bottom',
    },
    {
      title: 'Xử lý một phiếu việc',
      body: 'Trong phiếu: KTV check-in khi tới nhà khách, khảo sát, báo giá (công + vật tư), ghi khách đồng ý từng hạng mục, xuất vật tư, làm, kiểm tra rồi chuyển Chờ nghiệm thu. Check-out khi rời đi để tính giờ công. Mọi lần đổi trạng thái, đổi lịch đều ghi ai làm, lúc nào, lý do.',
    },
  ],
};

const jobs: TourDef = {
  id: 'jobs',
  title: 'Phiếu việc, nghiệm thu và bảo hành',
  screen: 'Phiếu việc',
  summary: 'Tìm phiếu, nghiệm thu thu tiền, tra bảo hành theo số điện thoại hoặc serial.',
  routes: ['/jobs'],
  perms: ['job.view'],
  steps: [
    {
      target: 'jobs-filters',
      route: '/jobs',
      title: 'Lọc phiếu',
      body: 'Đang xử lý, Chưa hẹn lịch, Trễ hẹn, Chờ nghiệm thu, Chờ khách duyệt, Đã nghiệm thu, Đã hủy; lọc thêm theo khu vực và mức ưu tiên.',
      side: 'bottom',
    },
    {
      target: 'jobs-search',
      title: 'Tìm phiếu',
      body: 'Tìm theo mã phiếu, tên khách, số điện thoại, địa chỉ, thiết bị hoặc số serial.',
      side: 'bottom',
    },
    {
      target: 'jobs-list',
      title: 'Nghiệm thu, thu tiền',
      body: 'Mở phiếu Chờ nghiệm thu, bấm "Nghiệm thu": ghi người ký nhận, thu tiền mặt (KTV thu hộ), chuyển khoản VietQR hoặc thẻ, in biên bản nghiệm thu. Hoa hồng KTV được chốt, phiếu tự tính bảo hành.',
      side: 'top',
    },
    {
      target: 'jobs-warranty',
      title: 'Tra bảo hành',
      body: 'Khách báo lỗi lại: gõ số điện thoại hoặc serial để xem hạng mục còn bảo hành, rồi mở phiếu bảo hành nối với phiếu gốc.',
      side: 'bottom',
    },
    {
      target: 'jobs-new',
      optional: true,
      title: 'Nhận yêu cầu',
      body: 'Khách gọi điện hoặc nhắn tin: bấm đây để tạo phiếu mới.',
      side: 'left',
    },
  ],
};

const customers: TourDef = {
  id: 'customers',
  title: 'Khách hàng',
  screen: 'Khách hàng',
  summary: 'Danh bạ khách: địa chỉ, ghi chú ra vào, lịch sử phiếu việc, tổng chi tiêu.',
  routes: ['/customers'],
  perms: ['customer.manage'],
  steps: [
    {
      target: 'customers-search',
      route: '/customers',
      title: 'Tìm khách',
      body: 'Gõ số điện thoại, tên hoặc địa chỉ. Khách tự lưu vào danh bạ khi nhận yêu cầu, không cần nhập trước.',
      side: 'bottom',
    },
    {
      target: 'customers-list',
      optional: true,
      title: 'Danh sách khách',
      body: 'Mỗi dòng: số điện thoại, địa chỉ, số lần đến, tổng chi tiêu và lần gần nhất. Bấm một khách để sửa địa chỉ, ghi chú và xem lịch sử từng phiếu việc; bấm một phiếu để mở phiếu đó.',
      side: 'top',
    },
    {
      target: 'customers-add',
      title: 'Thêm khách',
      body: 'Thêm trước khách quen hoặc khách hợp đồng. Ghi chú những điều KTV cần biết: chung cư phải đăng ký thợ với bảo vệ, giờ có người ở nhà, liên hệ qua Zalo.',
      side: 'left',
    },
  ],
};

const plans: TourDef = {
  id: 'plans',
  title: 'Bảo dưỡng định kỳ',
  screen: 'Bảo dưỡng định kỳ',
  summary: 'Lịch bảo dưỡng theo chu kỳ cho thiết bị của khách; đến hạn thì tạo phiếu việc.',
  routes: ['/plans'],
  perms: ['plan.manage'],
  steps: [
    {
      target: 'plans-list',
      route: '/plans',
      title: 'Lịch đến hạn',
      body: 'Danh sách thiết bị đến hạn bảo dưỡng trong 30 ngày. Bấm "Tạo phiếu kỳ này" để lập phiếu việc rồi hẹn lịch cho KTV; kỳ sau tự lùi một chu kỳ.',
      side: 'top',
    },
    {
      target: 'plans-new',
      title: 'Lập lịch bảo dưỡng',
      body: 'Lập tay ở đây, hoặc ngay trên phiếu đã nghiệm thu bằng nút "Lập lịch bảo dưỡng" để lấy sẵn khách, địa chỉ, thiết bị.',
      side: 'left',
    },
  ],
};

const cod: TourDef = {
  id: 'cod',
  title: 'Tiền KTV thu hộ',
  screen: 'Tiền KTV thu hộ',
  summary: 'Tiền mặt KTV thu tại nhà khách, nộp lại cuối ca.',
  routes: ['/cod'],
  perms: ['cod.remit'],
  steps: [
    {
      target: 'cod-held',
      route: '/cod',
      title: 'KTV đang giữ tiền',
      body: 'Mỗi KTV một dòng: số tiền mặt đang giữ, từng khoản theo phiếu. Cuối ca KTV nộp đủ, bấm "Nhận tiền nộp"; tiền vào sổ quỹ của ngày nộp.',
      side: 'right',
    },
  ],
};

const cash: TourDef = {
  id: 'cash',
  title: 'Thu chi và kiểm két',
  screen: 'Thu chi',
  summary: 'Sổ quỹ tiền mặt, phiếu thu chi khác, kiểm két cuối ngày.',
  routes: ['/cash'],
  perms: ['cash.manage'],
  steps: [
    {
      target: 'cash-book',
      route: '/cash',
      title: 'Sổ quỹ tiền mặt',
      body: 'Tiền mặt thu cọc và nghiệm thu tự vào sổ quỹ; tiền KTV thu hộ vào sổ ngày KTV nộp. Tồn đầu, thu, chi và tồn cuối của từng ngày.',
      side: 'right',
    },
    {
      target: 'cash-entry',
      title: 'Phiếu thu, phiếu chi',
      body: 'Ghi các khoản khác: tiền thuê kho, xăng xe, mua dụng cụ, nhập vật tư trả tiền mặt.',
      side: 'bottom',
    },
    {
      target: 'cash-count',
      title: 'Kiểm két',
      body: 'Cuối ngày đếm tiền thật trong két, phần mềm báo thừa hoặc thiếu so với sổ.',
      side: 'bottom',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo',
  screen: 'Báo cáo',
  summary: 'Doanh thu, lãi, thời gian phản hồi, tỷ lệ sửa lần đầu, công thợ, xuất Excel.',
  routes: ['/dashboard', '/reports'],
  perms: ['report.view'],
  steps: [
    {
      target: 'reports-period',
      route: '/dashboard',
      title: 'Chọn khoảng ngày',
      body: 'Báo cáo nằm ở cuối màn Tổng quan: chọn hôm nay, tuần này, tháng này, tháng trước hoặc khoảng tùy ý.',
      side: 'bottom',
    },
    {
      target: 'reports-stats',
      optional: true,
      title: 'Số liệu tổng',
      body: 'Doanh thu, lãi gộp, số phiếu nghiệm thu, thời gian phản hồi trung bình (từ lúc nhận yêu cầu tới lúc KTV check-in), tỷ lệ đúng hẹn và sửa lần đầu.',
      side: 'bottom',
    },
    {
      target: 'reports-days',
      optional: true,
      title: 'Doanh thu theo ngày',
      body: 'Cột doanh thu từng ngày trong kỳ để thấy ngày đông việc, ngày vắng. Bên dưới có cơ cấu doanh thu (tiền công, vật tư, phí khảo sát, giá vốn), phản hồi theo mức ưu tiên, theo kỹ năng, khu vực, lãi từng phiếu và bảo hành.',
      side: 'top',
    },
    {
      target: 'reports-tech',
      optional: true,
      title: 'Theo kỹ thuật viên',
      body: 'Mỗi KTV: số phiếu, số lượt đến nhà khách, giờ công (check-in tới check-out), tiền công làm ra và hoa hồng. Dùng để chia việc cho đều và đối chiếu với màn Tiền công.',
      side: 'top',
    },
    {
      target: 'reports-export',
      title: 'Xuất Excel',
      body: 'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.',
      side: 'left',
    },
  ],
};

const payroll: TourDef = {
  id: 'payroll',
  title: 'Tiền công kỹ thuật viên',
  screen: 'Tiền công',
  summary: 'Hoa hồng theo phiếu, giờ công, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ.',
  routes: ['/payroll'],
  steps: [
    {
      target: 'payroll-period',
      route: '/payroll',
      title: 'Chọn kỳ',
      body: 'Chọn tháng hoặc khoảng ngày cần xem tiền công.',
      side: 'bottom',
    },
    {
      target: 'payroll-table',
      optional: true,
      title: 'Tiền công từng người',
      body: 'Còn nhận = hoa hồng + tiền giờ công + thưởng + lương cứng − phạt − tạm ứng. Giờ công tính từ check-in tới check-out của từng lượt. Kỹ thuật viên chỉ thấy tiền công của mình.',
      side: 'top',
    },
  ],
};

const appearance: TourDef = {
  id: 'appearance',
  title: 'Giao diện và ngôn ngữ',
  summary: 'Tiếng Việt / English, chế độ tối, màu chủ đạo, menu ngang hoặc dọc.',
  routes: ['/settings'],
  steps: [
    {
      target: 'lang-switch',
      route: '/settings',
      title: 'Ngôn ngữ',
      body: 'Đổi giữa tiếng Việt và English. Lưu riêng trên máy này.',
      side: 'bottom',
    },
    {
      target: 'settings-tabs',
      title: 'Giao diện',
      body: 'Tab "Giao diện & ngôn ngữ": chế độ sáng / tối, màu chủ đạo, màu nền menu, menu ngang hoặc dọc, bật tắt hướng dẫn.',
      side: 'bottom',
    },
    {
      target: 'settings-appearance',
      optional: true,
      title: 'Tùy chỉnh giao diện',
      body: 'Đổi xong áp dụng ngay, lưu riêng trên từng máy.',
      side: 'top',
    },
  ],
};

// Chưa có tour "Có gì mới": 0.1.0 là bản đầu tiên. Bản sau thêm TourDef với whatsNewVersion (xem docs/onboarding.md).
export const TOURS: TourDef[] = [welcome, shop, services, skills, staff, parts, intake, dispatch, board, jobs, customers, plans, cod, cash, reports, payroll, appearance];

/**
 * Hành trình đầy đủ theo đường đi của một phiếu việc: cài đặt cơ sở → bảng giá công → kỹ năng, khu vực → nhân viên
 * → kho vật tư → nhận yêu cầu → lịch điều phối → bảng việc → phiếu việc (nghiệm thu, bảo hành) → khách hàng → bảo dưỡng định kỳ
 * → tiền KTV thu hộ → thu chi → báo cáo → tiền công. Màn không có quyền thì tự bỏ qua
 * (kỹ thuật viên: Tổng quan → Lịch của tôi → Bảng việc → Phiếu việc → Tiền công).
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn chính, từ cài đặt, bảng giá, kỹ thuật viên tới nhận yêu cầu, hẹn lịch, làm tại nhà khách, nghiệm thu và xem báo cáo.',
  tourIds: ['welcome', 'shop', 'services', 'skills', 'staff', 'parts', 'intake', 'dispatch', 'board', 'jobs', 'customers', 'plans', 'cod', 'cash', 'reports', 'payroll'],
  autoStartRoles: ['owner'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ cơ sở, xem CHECKLIST_PERM). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'shop-info', title: 'Điền thông tin cơ sở', tourId: 'shop', fact: 'shopInfo' },
  { id: 'services', title: 'Lập bảng giá công', tourId: 'services', fact: 'hasService' },
  { id: 'first-job', title: 'Nhận yêu cầu đầu tiên', tourId: 'intake', fact: 'hasJob' },
  { id: 'first-visit', title: 'Hẹn lịch cho kỹ thuật viên', tourId: 'dispatch', fact: 'hasVisit' },
  { id: 'first-done', title: 'Nghiệm thu, thu tiền lần đầu', tourId: 'jobs', fact: 'hasDone' },
  { id: 'payroll', title: 'Xem tiền công kỹ thuật viên', tourId: 'payroll', events: ['visit:/payroll'] },
];

/** Quyền cần có để thấy checklist người mới (chủ cơ sở). */
export const CHECKLIST_PERM = 'settings.manage';
