// SPDX-License-Identifier: GPL-3.0-or-later
// Nội dung các tour của HOLO Delivery. Chỉ là dữ liệu: câu tiếng Việt gốc (dịch ở ../i18n.en.ts) + tên data-tour.
// Thêm tour mới: viết một TourDef, thêm vào TOURS, gắn data-tour="..." vào JSX của màn tương ứng,
// thêm bản dịch tiếng Anh vào ../i18n.en.ts. onboarding.test.ts tự kiểm tra selector có trong mã nguồn.
// Quyền (perms) lấy đúng quyền của menu / nút trong app (packages/shared/src/roles.ts).
import type { ChecklistItemDef, JourneyDef, TourDef } from '../types.ts';

const welcome: TourDef = {
  id: 'welcome',
  title: 'Chào mừng đến HOLO Delivery',
  screen: 'Tổng quan',
  summary: 'Làm quen menu, các con số của cơ sở và danh sách việc cần làm.',
  routes: ['/dashboard'],
  steps: [
    {
      route: '/dashboard',
      title: 'Chào mừng đến HOLO Delivery',
      body: 'Hướng dẫn đi lần lượt qua các màn chính theo đường đi của một đơn hàng: nhận đơn, quét vào kho, phân tuyến, xếp chuyến cho tài xế, giao và thu tiền, đối soát tài xế, chuyển trả tiền thu hộ cho người gửi. Bấm Tiếp để xem, Bỏ qua để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.',
    },
    {
      target: ['nav-main', 'nav-mobile-menu'],
      title: 'Menu chính',
      body: 'Vận đơn, Kho, Chuyến giao, Đối soát tài xế, Đối soát người gửi, Khiếu nại, Tuyến và bảng phí, Xe, Người gửi, Thu chi, Tiền công, Cài đặt. Bạn chỉ thấy các màn mà tài khoản được phép dùng.',
      side: 'right',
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
  summary: 'Thông tin in trên phiếu, cách tính phí, số lần giao tối đa, phí hoàn, mức bồi thường.',
  routes: ['/settings'],
  perms: ['settings.manage'],
  steps: [
    {
      target: 'settings-shop',
      route: '/settings',
      title: 'Thông tin cơ sở',
      body: 'Tên, địa chỉ, số điện thoại, tài khoản nhận chuyển khoản. Các thông tin này in trên tem kiện, phiếu gửi hàng và bảng kê đối soát.',
      side: 'bottom',
    },
    {
      target: 'settings-fees',
      optional: true,
      title: 'Cách tính phí',
      body: 'Mức trọng lượng đã gồm trong phí cơ bản, hệ số quy đổi kích thước, phí thu hộ (phần nghìn, tối thiểu), phụ phí giao nhanh, phần trăm phí hoàn.',
      side: 'top',
    },
    {
      target: 'settings-delivery',
      optional: true,
      title: 'Quy định giao hàng',
      body: 'Số lần giao tối đa trước khi phải hoàn, bắt buộc chụp ảnh khi giao, mức bồi thường tối đa khi hàng không khai giá trị, khoảng nghỉ giữa hai chuyến (chặn trùng lịch tài xế và xe).',
      side: 'top',
    },
    {
      target: 'settings-save',
      title: 'Lưu cài đặt',
      body: 'Bấm Lưu thay đổi sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.',
      side: 'bottom',
    },
  ],
};

const routes: TourDef = {
  id: 'routes',
  title: 'Tuyến và bảng phí',
  screen: 'Tuyến, bảng phí',
  summary: 'Mỗi tuyến có phí cơ bản, phí mỗi kg vượt, số giờ cam kết giao.',
  routes: ['/routes'],
  perms: ['dispatch.manage'],
  steps: [
    {
      target: 'routes-add',
      route: '/routes',
      optional: true,
      title: 'Thêm tuyến',
      body: 'Tuyến là vùng giao (nội thành, ngoại thành, một huyện…). Phí của đơn = phí cơ bản của tuyến + số kg vượt × phí mỗi kg + phí thu hộ + phụ phí giao nhanh.',
      side: 'left',
    },
    {
      target: 'routes-list',
      title: 'Danh sách tuyến',
      body: 'Số giờ cam kết dùng để báo đơn trễ hạn. Tài xế được gắn tuyến quen để gợi ý khi lập chuyến; báo cáo tính lãi theo từng tuyến.',
      side: 'top',
    },
  ],
};

const staff: TourDef = {
  id: 'staff',
  title: 'Tài xế và nhân viên',
  screen: 'Nhân viên',
  summary: 'Thêm tài xế với tuyến quen, tiền mỗi đơn giao thành công, đơn giá giờ; tài khoản đăng nhập theo vai trò.',
  routes: ['/staff'],
  perms: ['users.manage'],
  steps: [
    {
      target: 'staff-add',
      route: '/staff',
      title: 'Thêm nhân viên',
      body: 'Đánh dấu tài xế để xếp chuyến. Ghi tuyến quen, tiền công mỗi đơn giao thành công và đơn giá giờ chạy; gắn tài khoản đăng nhập để tài xế dùng điện thoại báo giao.',
      side: 'left',
    },
    {
      target: 'staff-list',
      optional: true,
      title: 'Danh sách nhân viên',
      body: 'Người nghỉ việc thì tắt, không xóa, để giữ lịch sử chuyến và tiền công.',
      side: 'top',
    },
  ],
};

const vehicles: TourDef = {
  id: 'vehicles',
  title: 'Xe giao hàng',
  screen: 'Xe giao hàng',
  summary: 'Xe máy, xe van, xe tải với tải trọng và định mức nhiên liệu.',
  routes: ['/vehicles'],
  perms: ['dispatch.manage'],
  steps: [
    {
      target: 'vehicles-add',
      route: '/vehicles',
      title: 'Thêm xe',
      body: 'Tải trọng dùng để cảnh báo khi xếp quá nhiều hàng lên một chuyến. Định mức nhiên liệu để so với số lít tài xế khai trong báo cáo công suất xe.',
      side: 'left',
    },
    {
      target: 'vehicles-list',
      optional: true,
      title: 'Danh sách xe',
      body: 'Một xe không chạy hai chuyến chồng giờ. Xe ngưng dùng thì tắt.',
      side: 'top',
    },
  ],
};

const intake: TourDef = {
  id: 'intake',
  title: 'Nhận đơn',
  screen: 'Nhận đơn',
  summary: 'Người gửi, người nhận, cân từng kiện, tiền thu hộ, ai trả phí, yêu cầu giao; phí tính ngay.',
  routes: ['/orders/new'],
  perms: ['order.create'],
  steps: [
    {
      target: 'intake-sender',
      route: '/orders/new',
      title: 'Người gửi',
      body: 'Gõ số điện thoại: người gửi cũ hiện ra để chọn. Hàng đã ở quầy thì để bật Nhận luôn vào kho.',
      side: 'bottom',
    },
    {
      target: 'intake-receiver',
      title: 'Người nhận và tuyến',
      body: 'Tên, số điện thoại, địa chỉ giao và tuyến. Hạn giao bỏ trống thì theo số giờ cam kết của tuyến.',
      side: 'bottom',
    },
    {
      target: 'intake-parcels',
      title: 'Kiện hàng',
      body: 'Cân từng kiện; hàng nhẹ mà cồng kềnh thì đo kích thước. Mỗi kiện có mã riêng in trên tem để quét ở kho và lên xe.',
      side: 'top',
    },
    {
      target: 'intake-fee',
      title: 'Thu hộ và phí',
      body: 'Phí tính ngay theo tuyến và trọng lượng. Số tài xế phải thu = tiền thu hộ + phí nếu người nhận trả phí.',
      side: 'top',
    },
    {
      target: 'intake-save',
      title: 'Lưu đơn',
      body: 'Lưu xong in tem dán lên từng kiện. Bấm lưu hai lần hoặc mất mạng rồi bấm lại không tạo đơn trùng; đơn nghi trùng được cảnh báo.',
      side: 'bottom',
    },
  ],
};

const hub: TourDef = {
  id: 'hub',
  title: 'Kho, phân loại',
  screen: 'Kho, phân loại',
  summary: 'Quét nhận kiện vào kho, cân lại, nhận lại kiện tài xế mang về, phân tuyến.',
  routes: ['/hub'],
  perms: ['hub.scan'],
  steps: [
    {
      target: 'hub-scan',
      route: '/hub',
      title: 'Quét kiện',
      body: 'Dùng máy quét mã hoặc gõ mã kiện rồi Enter. Cân lại khác số khai thì phí được tính lại. Quét lại một kiện không ghi trùng.',
      side: 'bottom',
    },
    {
      target: 'hub-sort',
      title: 'Phân tuyến',
      body: 'Đơn nhận đủ kiện hiện ở đây. Chọn các đơn, chọn tuyến rồi bấm Phân tuyến; đổi tuyến thì phí tính lại.',
      side: 'top',
    },
    {
      target: 'hub-returning',
      optional: true,
      title: 'Hàng chờ hoàn',
      body: 'Đơn giao không thành phải hoàn. Khi kiện đã về kho, mở đơn và bấm Trả hàng cho người gửi.',
      side: 'top',
    },
  ],
};

const trips: TourDef = {
  id: 'trips',
  title: 'Chuyến giao',
  screen: 'Chuyến giao',
  summary: 'Lập chuyến cho tài xế, xếp đơn, quét kiện lên xe, giao, báo thất bại, kết thúc chuyến.',
  routes: ['/trips'],
  perms: ['order.view'],
  steps: [
    {
      target: 'trips-day',
      route: '/trips',
      title: 'Chọn ngày',
      body: 'Xem chuyến theo ngày. Tài xế chỉ thấy chuyến của mình.',
      side: 'bottom',
    },
    {
      target: 'trips-new',
      optional: true,
      title: 'Lập chuyến',
      body: 'Chọn giờ xuất phát, tuyến; phần mềm gợi ý tài xế rảnh, quen tuyến, ít việc và xe rảnh. Tài xế hoặc xe đã có chuyến chồng giờ thì không chọn được.',
      side: 'left',
    },
    {
      target: 'trips-waiting',
      optional: true,
      title: 'Xếp đơn lên chuyến',
      body: 'Đơn đã ở kho chờ giao hiện ở đây. Chọn đơn, chọn chuyến rồi bấm Xếp. Một đơn chỉ nằm trên một chuyến.',
      side: 'left',
    },
    {
      target: 'trips-list',
      title: 'Mở chuyến',
      body: 'Trong chuyến, tài xế quét đủ kiện lên xe mới xuất phát được; tới nơi bấm Giao thành công (ghi người nhận, thu đúng số tiền, chụp ảnh) hoặc Không giao được (lý do, hẹn lại hoặc hoàn). Về kho thì quét kiện mang về và Kết thúc chuyến.',
      side: 'top',
    },
  ],
};

const orders: TourDef = {
  id: 'orders',
  title: 'Vận đơn',
  screen: 'Vận đơn',
  summary: 'Tìm, lọc đơn; theo dõi từng kiện; sửa, hủy, hoàn, khiếu nại.',
  routes: ['/orders'],
  perms: ['order.view'],
  steps: [
    {
      target: 'orders-filters',
      route: '/orders',
      title: 'Lọc theo trạng thái',
      body: 'Chờ nhận hàng, trong kho, đang giao, giao thất bại, chờ hoàn, trễ hạn… Số bên cạnh là số đơn đang ở nhóm đó.',
      side: 'bottom',
    },
    {
      target: 'orders-search',
      title: 'Tìm đơn',
      body: 'Gõ mã đơn, mã kiện, tên hoặc số điện thoại người gửi, người nhận, địa chỉ.',
      side: 'bottom',
    },
    {
      target: 'orders-list',
      title: 'Chi tiết đơn',
      body: 'Bấm mã đơn để xem từng kiện đang ở đâu, các lần giao, tiền thu hộ, lịch sử. Sửa, hủy, chuyển hoàn đều phải ghi lý do và lưu người làm.',
      side: 'top',
    },
    {
      target: 'orders-new',
      optional: true,
      title: 'Nhận đơn',
      body: 'Bấm Nhận đơn khi người gửi mang hàng tới hoặc gọi tới lấy hàng.',
      side: 'left',
    },
  ],
};

const cod: TourDef = {
  id: 'cod',
  title: 'Đối soát tài xế',
  screen: 'Đối soát tài xế',
  summary: 'Tài xế nộp tiền mặt thu hộ, được hoàn chi phí chuyến đã ứng.',
  routes: ['/cod'],
  perms: ['cod.remit'],
  steps: [
    {
      target: 'cod-list',
      route: '/cod',
      title: 'Tiền tài xế đang giữ',
      body: 'Tiền mặt tài xế thu của người nhận, trừ chi phí chuyến tài xế ứng (nhiên liệu, phí đường). Chuyển khoản vào thẳng tài khoản cơ sở nên không hiện ở đây.',
      side: 'top',
    },
    {
      target: 'cod-remit',
      optional: true,
      title: 'Nhận tiền',
      body: 'Đếm tiền tài xế nộp rồi bấm đối soát. Số tiền phải khớp số máy tính; đơn có tiền mặt chưa nộp thì chưa chuyển trả được cho người gửi.',
      side: 'left',
    },
  ],
};

const payouts: TourDef = {
  id: 'payouts',
  title: 'Đối soát người gửi',
  screen: 'Đối soát người gửi',
  summary: 'Chuyển trả tiền thu hộ cho người gửi sau khi trừ phí, phí hoàn, cộng bồi thường.',
  routes: ['/payouts'],
  perms: ['payout.manage'],
  steps: [
    {
      target: 'payouts-senders',
      route: '/payouts',
      title: 'Người gửi chờ đối soát',
      body: 'Mỗi người gửi có tổng tiền phải chuyển trả (âm là người gửi còn nợ phí). Đơn tài xế chưa nộp tiền hoặc còn khiếu nại thì chờ.',
      side: 'right',
    },
    {
      target: 'payouts-lines',
      optional: true,
      title: 'Các đơn trong lần đối soát',
      body: 'Giao thành công: thu hộ trừ phí. Hoàn: người gửi chịu phí giao và phí hoàn. Thất lạc: trả lại phí đã trả, bồi thường đi riêng.',
      side: 'top',
    },
    {
      target: 'payouts-confirm',
      optional: true,
      title: 'Chốt đối soát',
      body: 'Chuyển khoản cho người gửi rồi bấm chốt. Đơn đã đối soát không đối soát lại được; in bảng kê gửi người gửi.',
      side: 'left',
    },
    {
      target: 'payouts-history',
      optional: true,
      title: 'Lịch sử',
      body: 'Các lần đã chuyển trả, bấm để xem lại và in bảng kê.',
      side: 'top',
    },
  ],
};

const claims: TourDef = {
  id: 'claims',
  title: 'Khiếu nại, bồi thường',
  screen: 'Khiếu nại',
  summary: 'Hàng hỏng, thất lạc, khiếu nại khác; quyết định bồi thường trong mức trần.',
  routes: ['/claims'],
  perms: ['order.create'],
  steps: [
    {
      target: 'claims-filter',
      route: '/claims',
      title: 'Lọc khiếu nại',
      body: 'Khiếu nại tự mở khi tài xế về thiếu kiện hoặc người nhận từ chối vì hàng hỏng; nhân viên cũng ghi được ở chi tiết đơn.',
      side: 'bottom',
    },
    {
      target: 'claims-list',
      title: 'Quyết định',
      body: 'Bồi thường tối đa bằng giá trị hàng khai (không khai thì theo mức trong Cài đặt), có thể trừ tiền công người chịu trách nhiệm. Tiền bồi thường cộng vào lần đối soát người gửi kế tiếp.',
      side: 'top',
    },
  ],
};

const cash: TourDef = {
  id: 'cash',
  title: 'Thu chi, kiểm két',
  screen: 'Thu chi',
  summary: 'Sổ quỹ theo ngày, thu chi khác, đếm két cuối ca.',
  routes: ['/cash'],
  perms: ['cash.manage'],
  steps: [
    {
      target: 'cash-add',
      route: '/cash',
      title: 'Ghi thu chi',
      body: 'Phí thu tại quầy, tiền tài xế nộp, tiền chuyển trả người gửi tự vào sổ. Các khoản khác (thuê kho, xăng xe, văn phòng phẩm…) ghi ở đây.',
      side: 'left',
    },
    {
      target: 'cash-count',
      optional: true,
      title: 'Kiểm két cuối ca',
      body: 'Đếm tiền mặt thực tế, phần mềm so với số trên sổ và lưu chênh lệch.',
      side: 'top',
    },
  ],
};

const reports: TourDef = {
  id: 'reports',
  title: 'Báo cáo',
  screen: 'Báo cáo',
  summary: 'Tỷ lệ giao thành công, thời gian giao, COD chưa đối soát, lãi tuyến.',
  routes: ['/dashboard'],
  perms: ['report.view'],
  steps: [
    {
      target: 'dashboard-period',
      route: '/dashboard',
      title: 'Chọn kỳ',
      body: 'Hôm nay, tuần, tháng hoặc khoảng ngày tùy chọn.',
      side: 'bottom',
    },
    {
      target: 'dashboard-kpi',
      title: 'Các chỉ số chính',
      body: 'Đơn nhận, giao thành công, tỷ lệ thành công lần đầu, đúng hạn, thời gian giao trung bình, tiền tài xế đang giữ, COD chưa đối soát.',
      side: 'bottom',
    },
    {
      target: 'dashboard-routes',
      optional: true,
      title: 'Lãi tuyến',
      body: 'Doanh thu phí của tuyến trừ tiền công tài xế và chi phí chuyến.',
      side: 'top',
    },
    {
      target: 'dashboard-export',
      title: 'Xuất Excel',
      body: 'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.',
      side: 'left',
    },
  ],
};

const payroll: TourDef = {
  id: 'payroll',
  title: 'Tiền công',
  screen: 'Tiền công',
  summary: 'Tiền theo đơn giao thành công, giờ chạy, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ.',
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
      body: 'Còn nhận = tiền theo đơn + tiền giờ chạy + thưởng + lương cứng − phạt − tạm ứng. Tiền theo đơn chốt lúc giao thành công; trừ tiền khi làm hỏng, mất hàng ghi thành khoản phạt. Tài xế chỉ thấy tiền công của mình.',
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
      body: 'Tab Giao diện và ngôn ngữ: chế độ sáng / tối, màu chủ đạo, màu nền menu, menu ngang hoặc dọc, bật tắt hướng dẫn.',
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
export const TOURS: TourDef[] = [welcome, shop, routes, staff, vehicles, intake, hub, trips, orders, cod, payouts, claims, cash, reports, payroll, appearance];

/**
 * Hành trình đầy đủ theo đường đi của một đơn hàng: cài đặt cơ sở → tuyến, bảng phí → nhân viên → xe → nhận đơn → kho
 * → chuyến giao → vận đơn → đối soát tài xế → đối soát người gửi → khiếu nại → thu chi → báo cáo → tiền công.
 * Màn không có quyền thì tự bỏ qua (tài xế: Tổng quan → Chuyến của tôi → Vận đơn → Tiền công).
 */
export const FULL_JOURNEY: JourneyDef = {
  id: 'journey-full',
  title: 'Hướng dẫn đầy đủ',
  summary: 'Đi lần lượt qua các màn chính, từ cài đặt, tuyến, nhân viên, xe tới nhận đơn, kho, chuyến giao, đối soát và báo cáo.',
  tourIds: ['welcome', 'shop', 'routes', 'staff', 'vehicles', 'intake', 'hub', 'trips', 'orders', 'cod', 'payouts', 'claims', 'cash', 'reports', 'payroll'],
  autoStartRoles: ['owner'],
};
export const JOURNEYS: JourneyDef[] = [FULL_JOURNEY];

/** Checklist người mới (chỉ hiện cho chủ cơ sở, xem CHECKLIST_PERM). */
export const CHECKLIST: ChecklistItemDef[] = [
  { id: 'shop-info', title: 'Điền thông tin cơ sở', tourId: 'shop', fact: 'shopInfo' },
  { id: 'routes', title: 'Lập tuyến và bảng phí', tourId: 'routes', fact: 'hasRoute' },
  { id: 'first-order', title: 'Nhận đơn đầu tiên', tourId: 'intake', fact: 'hasOrder' },
  { id: 'first-trip', title: 'Xếp chuyến cho tài xế', tourId: 'trips', fact: 'hasTrip' },
  { id: 'first-delivered', title: 'Giao thành công đơn đầu tiên', tourId: 'orders', fact: 'hasDelivered' },
  { id: 'payroll', title: 'Xem tiền công tài xế', tourId: 'payroll', events: ['visit:/payroll'] },
];

/** Quyền cần có để thấy checklist người mới (chủ cơ sở). */
export const CHECKLIST_PERM = 'settings.manage';
