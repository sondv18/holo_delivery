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
  // Tour: Chào mừng
  'Chào mừng đến HOLO Delivery': 'Welcome to HOLO Delivery',
  'Làm quen menu, các con số của cơ sở và danh sách việc cần làm.': 'Get to know the menu, your business figures and the to-do list.',
  'Menu chính': 'Main menu',
  'Danh sách 6 việc tự đánh dấu khi bạn làm xong (tính từ dữ liệu thật). Bấm một việc để được hướng dẫn từng bước.':
    'Six tasks that tick themselves off as you complete them (based on real data). Click a task for a step-by-step walkthrough.',
  'Cần trợ giúp?': 'Need help?',
  'Nút ❓ ở góc màn hình mở hướng dẫn từ màn đang xem đến hết, hoặc chỉ màn đó. Trang Hướng dẫn trong menu cho xem lại toàn bộ hoặc tiếp tục từ chỗ dừng.':
    'The ❓ button in the corner opens the guide from the current screen to the end, or for this screen only. The Guide page in the menu replays everything or continues where you left off.',
  // Tour: Cài đặt cơ sở
  'Cài đặt cơ sở': 'Business settings',
  'Thông tin cơ sở': 'Business details',
  'Lưu cài đặt': 'Save settings',
  // Tour: Nhân viên
  'Nhân viên': 'Staff',
  'Thêm nhân viên': 'Add staff',
  'Danh sách nhân viên': 'Staff list',
  // Tour: Xe giao hàng
  'Thêm xe': 'Add vehicle',
  // Tour: Nhận đơn
  'Lưu đơn': 'Save order',
  // Tour: Vận đơn
  'Tìm đơn': 'Search orders',
  // Tour: Đối soát tài xế
  'Đối soát tài xế': 'Driver reconciliation',
  // Tour: Thu chi
  'Thu chi': 'Cash book',
  // Tour: Báo cáo
  'Báo cáo': 'Reports',
  'Xuất Excel': 'Export to Excel',
  'Tải báo cáo về máy để gửi kế toán hoặc lưu trữ.': 'Download the report to send to your accountant or keep on file.',
  // Tour: Tiền công
  'Tiền công': 'Pay',
  'Chọn kỳ': 'Pick a period',
  'Chọn tháng hoặc khoảng ngày cần xem tiền công.': 'Pick the month or date range to view pay for.',
  'Tiền công từng người': 'Pay per person',
  // Tour: Giao diện
  'Giao diện và ngôn ngữ': 'Appearance and language',
  'Tiếng Việt / English, chế độ tối, màu chủ đạo, menu ngang hoặc dọc.': 'Vietnamese / English, dark mode, accent color, top or side menu.',
  'Ngôn ngữ': 'Language',
  'Đổi giữa tiếng Việt và English. Lưu riêng trên máy này.': 'Switch between Vietnamese and English. Saved on this device.',
  'Giao diện': 'Appearance',
  'Tùy chỉnh giao diện': 'Customize the look',
  'Đổi xong áp dụng ngay, lưu riêng trên từng máy.': 'Changes apply at once and are saved per device.',
  // Hành trình
  'Hướng dẫn đầy đủ': 'Complete walkthrough',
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
  // Tour HOLO Delivery (giao hàng)
  'Hướng dẫn đi lần lượt qua các màn chính theo đường đi của một đơn hàng: nhận đơn, quét vào kho, phân tuyến, xếp chuyến cho tài xế, giao và thu tiền, đối soát tài xế, chuyển trả tiền thu hộ cho người gửi. Bấm Tiếp để xem, Bỏ qua để dừng; mở lại và tiếp tục bất cứ lúc nào ở mục Hướng dẫn.':
    'This guide walks through the main screens along the path of one order: take the order, scan it into the hub, assign a route, plan a trip for a driver, deliver and collect payment, reconcile the driver, pay COD out to the sender. Click Next to continue or Skip to stop; reopen and continue any time from the Guide page.',
  'Vận đơn, Kho, Chuyến giao, Đối soát tài xế, Đối soát người gửi, Khiếu nại, Tuyến và bảng phí, Xe, Người gửi, Thu chi, Tiền công, Cài đặt. Bạn chỉ thấy các màn mà tài khoản được phép dùng.':
    'Orders, Hub, Delivery trips, Driver reconciliation, Sender payouts, Claims, Routes and rates, Vehicles, Senders, Cash book, Pay, Settings. You only see the screens your account may use.',
  'Thông tin in trên phiếu, cách tính phí, số lần giao tối đa, phí hoàn, mức bồi thường.':
    'Details printed on documents, fee calculation, maximum delivery attempts, return fee, compensation limits.',
  'Tên, địa chỉ, số điện thoại, tài khoản nhận chuyển khoản. Các thông tin này in trên tem kiện, phiếu gửi hàng và bảng kê đối soát.':
    'Name, address, phone, bank account for transfers. These are printed on parcel labels, consignment notes and payout statements.',
  'Cách tính phí': 'Fee calculation',
  'Mức trọng lượng đã gồm trong phí cơ bản, hệ số quy đổi kích thước, phí thu hộ (phần nghìn, tối thiểu), phụ phí giao nhanh, phần trăm phí hoàn.':
    'Weight included in the base fee, volumetric divisor, COD fee (per mille, minimum), express surcharge, return fee percentage.',
  'Quy định giao hàng': 'Delivery rules',
  'Số lần giao tối đa trước khi phải hoàn, bắt buộc chụp ảnh khi giao, mức bồi thường tối đa khi hàng không khai giá trị, khoảng nghỉ giữa hai chuyến (chặn trùng lịch tài xế và xe).':
    'Maximum attempts before returning, required delivery photo, maximum compensation when no value is declared, gap between two trips (prevents double-booking drivers and vehicles).',
  'Bấm Lưu thay đổi sau khi sửa. Việc này trong danh sách tự đánh dấu xong khi đã có số điện thoại hoặc địa chỉ.':
    'Click Save changes after editing. This task is checked off automatically once a phone number or address is set.',
  'Tuyến và bảng phí': 'Routes and rates',
  'Mỗi tuyến có phí cơ bản, phí mỗi kg vượt, số giờ cam kết giao.':
    'Each route has a base fee, a fee per extra kg and committed delivery hours.',
  'Thêm tuyến': 'Add route',
  'Tuyến là vùng giao (nội thành, ngoại thành, một huyện…). Phí của đơn = phí cơ bản của tuyến + số kg vượt × phí mỗi kg + phí thu hộ + phụ phí giao nhanh.':
    'A route is a delivery area (inner city, suburbs, a district…). Order fee = route base fee + extra kg × per-kg fee + COD fee + express surcharge.',
  'Danh sách tuyến': 'Route list',
  'Số giờ cam kết dùng để báo đơn trễ hạn. Tài xế được gắn tuyến quen để gợi ý khi lập chuyến; báo cáo tính lãi theo từng tuyến.':
    'Committed hours are used to flag overdue orders. Drivers are tagged with usual routes for trip suggestions; reports show profit per route.',
  'Tuyến, bảng phí': 'Routes, rates',
  'Tài xế và nhân viên': 'Drivers and staff',
  'Thêm tài xế với tuyến quen, tiền mỗi đơn giao thành công, đơn giá giờ; tài khoản đăng nhập theo vai trò.':
    'Add drivers with usual routes, pay per delivered order and hourly rate; login accounts by role.',
  'Đánh dấu tài xế để xếp chuyến. Ghi tuyến quen, tiền công mỗi đơn giao thành công và đơn giá giờ chạy; gắn tài khoản đăng nhập để tài xế dùng điện thoại báo giao.':
    'Mark someone as a driver to assign trips. Set usual routes, pay per delivered order and hourly rate; link a login account so the driver can report deliveries by phone.',
  'Người nghỉ việc thì tắt, không xóa, để giữ lịch sử chuyến và tiền công.':
    'Deactivate people who leave instead of deleting them, so trip and pay history is kept.',
  'Xe giao hàng': 'Delivery vehicles',
  'Xe máy, xe van, xe tải với tải trọng và định mức nhiên liệu.':
    'Motorbikes, vans and trucks with capacity and fuel norm.',
  'Tải trọng dùng để cảnh báo khi xếp quá nhiều hàng lên một chuyến. Định mức nhiên liệu để so với số lít tài xế khai trong báo cáo công suất xe.':
    'Capacity is used to warn when a trip is overloaded. The fuel norm is compared with the litres drivers report in the vehicle utilization report.',
  'Danh sách xe': 'Vehicle list',
  'Một xe không chạy hai chuyến chồng giờ. Xe ngưng dùng thì tắt.':
    'A vehicle cannot run two overlapping trips. Deactivate vehicles no longer in use.',
  'Nhận đơn': 'New order',
  'Người gửi, người nhận, cân từng kiện, tiền thu hộ, ai trả phí, yêu cầu giao; phí tính ngay.':
    'Sender, recipient, weight of each parcel, COD, who pays, delivery requirements; the fee is calculated instantly.',
  'Người gửi': 'Sender',
  'Gõ số điện thoại: người gửi cũ hiện ra để chọn. Hàng đã ở quầy thì để bật Nhận luôn vào kho.':
    'Type a phone number: existing senders appear to pick from. If the goods are at the counter, leave Receive into hub now switched on.',
  'Người nhận và tuyến': 'Recipient and route',
  'Tên, số điện thoại, địa chỉ giao và tuyến. Hạn giao bỏ trống thì theo số giờ cam kết của tuyến.':
    'Name, phone, delivery address and route. If the deadline is blank, the route\'s committed hours apply.',
  'Kiện hàng': 'Parcels',
  'Cân từng kiện; hàng nhẹ mà cồng kềnh thì đo kích thước. Mỗi kiện có mã riêng in trên tem để quét ở kho và lên xe.':
    'Weigh each parcel; measure light but bulky items. Each parcel gets its own code on the label for scanning at the hub and onto vehicles.',
  'Thu hộ và phí': 'COD and fees',
  'Phí tính ngay theo tuyến và trọng lượng. Số tài xế phải thu = tiền thu hộ + phí nếu người nhận trả phí.':
    'The fee is calculated from the route and weight. Amount the driver collects = COD + fee if the recipient pays.',
  'Lưu xong in tem dán lên từng kiện. Bấm lưu hai lần hoặc mất mạng rồi bấm lại không tạo đơn trùng; đơn nghi trùng được cảnh báo.':
    'After saving, print a label for each parcel. Clicking save twice or retrying after a dropped connection does not create a duplicate; suspected duplicates are flagged.',
  'Kho, phân loại': 'Hub, sorting',
  'Quét nhận kiện vào kho, cân lại, nhận lại kiện tài xế mang về, phân tuyến.':
    'Scan parcels into the hub, reweigh, take back parcels drivers return, assign routes.',
  'Quét kiện': 'Scan parcels',
  'Dùng máy quét mã hoặc gõ mã kiện rồi Enter. Cân lại khác số khai thì phí được tính lại. Quét lại một kiện không ghi trùng.':
    'Use a barcode scanner or type the parcel code and press Enter. If the reweighed weight differs, the fee is recalculated. Scanning a parcel again does not duplicate it.',
  'Phân tuyến': 'Assign routes',
  'Đơn nhận đủ kiện hiện ở đây. Chọn các đơn, chọn tuyến rồi bấm Phân tuyến; đổi tuyến thì phí tính lại.':
    'Orders with all parcels received appear here. Select orders, choose a route and click Route; changing the route recalculates the fee.',
  'Hàng chờ hoàn': 'Awaiting return',
  'Đơn giao không thành phải hoàn. Khi kiện đã về kho, mở đơn và bấm Trả hàng cho người gửi.':
    'Undeliverable orders go back to the sender. Once the parcels are back at the hub, open the order and click Return goods to sender.',
  'Chuyến giao': 'Delivery trips',
  'Lập chuyến cho tài xế, xếp đơn, quét kiện lên xe, giao, báo thất bại, kết thúc chuyến.':
    'Create trips for drivers, add orders, scan parcels on board, deliver, report failures, end trips.',
  'Chọn ngày': 'Pick a day',
  'Xem chuyến theo ngày. Tài xế chỉ thấy chuyến của mình.': 'View trips by day. Drivers only see their own trips.',
  'Lập chuyến': 'New trip',
  'Chọn giờ xuất phát, tuyến; phần mềm gợi ý tài xế rảnh, quen tuyến, ít việc và xe rảnh. Tài xế hoặc xe đã có chuyến chồng giờ thì không chọn được.':
    'Pick the departure time and route; the app suggests free drivers who know the route and have a light day, plus free vehicles. Drivers or vehicles with an overlapping trip cannot be picked.',
  'Xếp đơn lên chuyến': 'Add orders to a trip',
  'Đơn đã ở kho chờ giao hiện ở đây. Chọn đơn, chọn chuyến rồi bấm Xếp. Một đơn chỉ nằm trên một chuyến.':
    'Orders at the hub awaiting delivery appear here. Select orders, choose a trip and click Add. An order can only be on one trip.',
  'Mở chuyến': 'Open a trip',
  'Trong chuyến, tài xế quét đủ kiện lên xe mới xuất phát được; tới nơi bấm Giao thành công (ghi người nhận, thu đúng số tiền, chụp ảnh) hoặc Không giao được (lý do, hẹn lại hoặc hoàn). Về kho thì quét kiện mang về và Kết thúc chuyến.':
    'On a trip, the driver must scan every parcel on board before departing; at each stop click Delivered (recipient, exact amount collected, photo) or Failed (reason, reschedule or return). Back at the hub, scan returned parcels and End trip.',
  'Vận đơn': 'Orders',
  'Tìm, lọc đơn; theo dõi từng kiện; sửa, hủy, hoàn, khiếu nại.':
    'Search and filter orders; track each parcel; edit, cancel, return, claims.',
  'Lọc theo trạng thái': 'Filter by status',
  'Chờ nhận hàng, trong kho, đang giao, giao thất bại, chờ hoàn, trễ hạn… Số bên cạnh là số đơn đang ở nhóm đó.':
    'Awaiting intake, at hub, out for delivery, failed, awaiting return, overdue… The number beside each is how many orders are in it.',
  'Gõ mã đơn, mã kiện, tên hoặc số điện thoại người gửi, người nhận, địa chỉ.':
    'Type an order code, parcel code, sender or recipient name or phone, or address.',
  'Chi tiết đơn': 'Order details',
  'Bấm mã đơn để xem từng kiện đang ở đâu, các lần giao, tiền thu hộ, lịch sử. Sửa, hủy, chuyển hoàn đều phải ghi lý do và lưu người làm.':
    'Click an order code to see where each parcel is, delivery attempts, COD and history. Edits, cancellations and returns require a reason and record who did them.',
  'Bấm Nhận đơn khi người gửi mang hàng tới hoặc gọi tới lấy hàng.':
    'Click New order when a sender drops off goods or calls for a pickup.',
  'Tài xế nộp tiền mặt thu hộ, được hoàn chi phí chuyến đã ứng.':
    'Drivers hand in collected COD cash and are reimbursed for trip expenses they advanced.',
  'Tiền tài xế đang giữ': 'Cash held by drivers',
  'Tiền mặt tài xế thu của người nhận, trừ chi phí chuyến tài xế ứng (nhiên liệu, phí đường). Chuyển khoản vào thẳng tài khoản cơ sở nên không hiện ở đây.':
    'Cash drivers collected from recipients, minus trip expenses they advanced (fuel, tolls). Bank transfers go straight to the company account so they are not shown here.',
  'Nhận tiền': 'Receive cash',
  'Đếm tiền tài xế nộp rồi bấm đối soát. Số tiền phải khớp số máy tính; đơn có tiền mặt chưa nộp thì chưa chuyển trả được cho người gửi.':
    'Count the cash the driver hands in, then click Reconcile. The amount must match the calculated figure; orders with cash not yet handed in cannot be paid out to senders.',
  'Đối soát người gửi': 'Sender payouts',
  'Chuyển trả tiền thu hộ cho người gửi sau khi trừ phí, phí hoàn, cộng bồi thường.':
    'Pay COD out to senders after deducting fees and return fees, plus compensation.',
  'Người gửi chờ đối soát': 'Senders awaiting payout',
  'Mỗi người gửi có tổng tiền phải chuyển trả (âm là người gửi còn nợ phí). Đơn tài xế chưa nộp tiền hoặc còn khiếu nại thì chờ.':
    'Each sender shows the total to pay out (negative means the sender owes fees). Orders whose cash the driver has not handed in, or with open claims, wait.',
  'Các đơn trong lần đối soát': 'Orders in this payout',
  'Giao thành công: thu hộ trừ phí. Hoàn: người gửi chịu phí giao và phí hoàn. Thất lạc: trả lại phí đã trả, bồi thường đi riêng.':
    'Delivered: COD minus fees. Returned: the sender pays the delivery and return fees. Lost: fees paid are refunded; compensation is handled separately.',
  'Chốt đối soát': 'Confirm payout',
  'Chuyển khoản cho người gửi rồi bấm chốt. Đơn đã đối soát không đối soát lại được; in bảng kê gửi người gửi.':
    'Transfer the money to the sender, then confirm. Settled orders cannot be settled again; print the statement for the sender.',
  'Lịch sử': 'History',
  'Các lần đã chuyển trả, bấm để xem lại và in bảng kê.': 'Past payouts; click one to review and print the statement.',
  'Khiếu nại, bồi thường': 'Claims, compensation',
  'Hàng hỏng, thất lạc, khiếu nại khác; quyết định bồi thường trong mức trần.':
    'Damaged or lost goods and other claims; decide compensation within the cap.',
  'Lọc khiếu nại': 'Filter claims',
  'Khiếu nại tự mở khi tài xế về thiếu kiện hoặc người nhận từ chối vì hàng hỏng; nhân viên cũng ghi được ở chi tiết đơn.':
    'Claims open automatically when a driver returns with missing parcels or a recipient refuses damaged goods; staff can also record them in order details.',
  'Quyết định': 'Decide',
  'Bồi thường tối đa bằng giá trị hàng khai (không khai thì theo mức trong Cài đặt), có thể trừ tiền công người chịu trách nhiệm. Tiền bồi thường cộng vào lần đối soát người gửi kế tiếp.':
    'Compensation is capped at the declared value (or the Settings limit if none was declared) and can be deducted from the responsible person\'s pay. Compensation is added to the next sender payout.',
  'Khiếu nại': 'Claims',
  'Thu chi, kiểm két': 'Cash book, till count',
  'Sổ quỹ theo ngày, thu chi khác, đếm két cuối ca.':
    'Daily cash book, other income and expenses, end-of-shift till count.',
  'Ghi thu chi': 'Record income and expenses',
  'Phí thu tại quầy, tiền tài xế nộp, tiền chuyển trả người gửi tự vào sổ. Các khoản khác (thuê kho, xăng xe, văn phòng phẩm…) ghi ở đây.':
    'Counter fees, driver hand-ins and sender payouts are booked automatically. Record other items (hub rent, fuel, stationery…) here.',
  'Kiểm két cuối ca': 'End-of-shift till count',
  'Đếm tiền mặt thực tế, phần mềm so với số trên sổ và lưu chênh lệch.':
    'Count the actual cash; the app compares it with the book and records any difference.',
  'Tỷ lệ giao thành công, thời gian giao, COD chưa đối soát, lãi tuyến.':
    'Delivery success rate, delivery time, unsettled COD, route profit.',
  'Hôm nay, tuần, tháng hoặc khoảng ngày tùy chọn.': 'Today, this week, this month or a custom range.',
  'Các chỉ số chính': 'Key figures',
  'Đơn nhận, giao thành công, tỷ lệ thành công lần đầu, đúng hạn, thời gian giao trung bình, tiền tài xế đang giữ, COD chưa đối soát.':
    'Orders taken, delivered, first-attempt success rate, on-time rate, average delivery time, cash held by drivers, unsettled COD.',
  'Lãi tuyến': 'Route profit',
  'Doanh thu phí của tuyến trừ tiền công tài xế và chi phí chuyến.':
    'Route fee revenue minus driver pay and trip expenses.',
  'Tiền theo đơn giao thành công, giờ chạy, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ.':
    'Pay per delivered order, running hours, base salary, bonuses, penalties, advances, period closing.',
  'Còn nhận = tiền theo đơn + tiền giờ chạy + thưởng + lương cứng − phạt − tạm ứng. Tiền theo đơn chốt lúc giao thành công; trừ tiền khi làm hỏng, mất hàng ghi thành khoản phạt. Tài xế chỉ thấy tiền công của mình.':
    'Net pay = per-order pay + hourly pay + bonuses + base salary − penalties − advances. Per-order pay is fixed on delivery; deductions for damaged or lost goods are recorded as penalties. Drivers only see their own pay.',
  'Tab Giao diện và ngôn ngữ: chế độ sáng / tối, màu chủ đạo, màu nền menu, menu ngang hoặc dọc, bật tắt hướng dẫn.':
    'The Appearance and language tab: light / dark mode, accent color, menu background, top or side menu, guides on or off.',
  'Lập tuyến và bảng phí': 'Set up routes and rates',
  'Nhận đơn đầu tiên': 'Take your first order',
  'Xếp chuyến cho tài xế': 'Plan a trip for a driver',
  'Giao thành công đơn đầu tiên': 'Deliver your first order',
  'Xem tiền công tài xế': 'View driver pay',
  'Đi lần lượt qua các màn chính, từ cài đặt, tuyến, nhân viên, xe tới nhận đơn, kho, chuyến giao, đối soát và báo cáo.':
    'Goes through the main screens in order, from settings, routes, staff and vehicles to taking orders, the hub, delivery trips, reconciliation and reports.',
};

export default en;
