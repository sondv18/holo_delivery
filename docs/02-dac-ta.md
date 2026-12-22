# 02 · Đặc tả nghiệp vụ và kỹ thuật — HOLO Delivery

Công ty **giao hàng nhỏ**: nhận hàng của người gửi (thường là shop bán hàng trực tuyến), nhập kho, phân tuyến, giao tới người nhận bằng chuyến của tài xế, thu hộ tiền hàng (COD) rồi chuyển trả cho người gửi. Phần mềm quản lý vận đơn và từng kiện, phí, kho, chuyến giao, chống trùng giờ tài xế và xe, lần giao, hoàn hàng, bàn giao giữa tài xế, chi phí chuyến, đối soát tài xế và người gửi, khiếu nại và bồi thường, tiền công, thu chi và báo cáo.

Tiền lưu **số nguyên đồng**. Trọng lượng lưu **số nguyên gam**. Thời gian lưu **mili-giây UTC**, hiển thị theo giờ máy; ngày của đơn, chuyến, khoản thu và kỳ tiền công tính theo múi giờ của cơ sở trong Cài đặt. Máy chủ luôn tự tính lại phí, số tiền phải thu, giờ công và số tiền đối soát (không tin số do giao diện gửi lên). Test đặt tên theo mã quy tắc (`tests/delivery.test.ts`, `packages/shared/src/shared.test.ts`, `tests/api.test.ts`).

---

## 1. Quy trình nghiệp vụ

```
Nhận đơn (Chờ nhận hàng) → quét đủ kiện vào kho: Đã nhận vào kho → Phân tuyến: Đã phân tuyến
   → xếp lên chuyến, quét đủ kiện lên xe, xuất phát: Đang giao
   → Giao thành công                                    (khép)
   → Giao thất bại → kết thúc chuyến, kiện về kho:
         hẹn lại → Đã phân tuyến (chờ chuyến sau)
         hoàn    → Chờ hoàn → trả người gửi: Đã hoàn người gửi (khép)
   kiện mất, khiếu nại thất lạc được chấp nhận → Thất lạc (khép)
   chưa lên xe: Hủy (khép)
Đơn khép → Đối soát tài xế (tiền mặt thu hộ) → Đối soát người gửi (chuyển trả)
```

| Trạng thái (`status`) | Nghĩa |
|---|---|
| `new` Chờ nhận hàng | Vừa nhận đơn, kiện chưa vào kho đủ |
| `in_hub` Đã nhận vào kho | Mọi kiện đã quét nhận vào kho |
| `sorted` Đã phân tuyến | Đã chọn tuyến, chờ xếp chuyến (đơn hẹn lại cũng về đây) |
| `out` Đang giao | Chuyến chở đơn đã xuất phát |
| `failed` Giao thất bại | Lần giao vừa rồi thất bại, kiện còn trên xe |
| `delivered` Giao thành công | Người nhận đã nhận, đã thu đủ tiền. Khép |
| `returning` Chờ hoàn | Kiện ở kho, đợi trả lại người gửi |
| `returned` Đã hoàn người gửi | Đã trả lại hàng, tính phí hoàn. Khép |
| `lost` Thất lạc | Khiếu nại thất lạc được chấp nhận. Khép |
| `cancelled` Đã hủy | Hủy khi chưa lên xe. Khép |

Trạng thái kiện: chưa nhận, trong kho, trên xe, đã giao, đã trả người gửi, thất lạc. Mỗi lần quét (nhận kho, phân tuyến, lên xe, dỡ khỏi xe, bàn giao tài xế, giao người nhận, nhận lại về kho, trả người gửi, ghi thất lạc) ghi `parcel_scans`.

Trạng thái chuyến: đã xếp, đang chạy, đã về, đã hủy. Trên chuyến, mỗi đơn là một điểm giao: chờ giao, đã giao, thất bại, đã bàn giao, bỏ khỏi chuyến.

## 2. Quy tắc nghiệp vụ (BR)

### 2.1. Nhận đơn, phí, kho

| Mã | Quy tắc |
|---|---|
| BR-01 | Đơn bắt buộc có người gửi (chọn hoặc tên + số điện thoại; số đã có thì gắn vào người gửi cũ), tên, số điện thoại, địa chỉ người nhận, tuyến đang dùng và ít nhất một kiện (BR-38). Đơn **nghi trùng** (cùng người gửi, cùng số người nhận, cùng tiền thu hộ, trong ngày) chỉ **cảnh báo**, không chặn. Tài xế không nhận đơn |
| BR-02 | Mã đơn theo ngày của cơ sở: `GH-yyMMdd-NNN`, tăng dần trong ngày, không trùng. Mã kiện `<mã đơn>-n`; tem in mã QR từng kiện (khổ 80 / 58 mm) |
| BR-03 | Mọi thao tác tạo chứng từ (nhận đơn, thu phí, xếp chuyến, giao, báo thất bại, bàn giao, chi phí chuyến, khiếu nại, đối soát tài xế, đối soát người gửi, trả hàng hoàn) mang `clientKey`; gửi lại cùng khóa trả về kết quả cũ, không tạo thêm |
| BR-04 | Yêu cầu giao: cho xem hàng / cho thử / không cho xem, gọi trước, khung giờ (sáng, chiều, tối), hạn giao, ghi chú cho tài xế, nội dung hàng, giá trị khai. Tuyến có phí cơ bản, phí mỗi kg vượt và số giờ cam kết giao (để báo trễ hạn) |
| BR-05 | Ảnh lúc nhận hàng, bằng chứng giao, giao thất bại, hỏng mất: JPEG, PNG hoặc WebP, tối đa 1,5 MB mỗi ảnh, tối đa 20 ảnh mỗi đơn, lưu trong cơ sở dữ liệu (nằm trong bản sao lưu) |
| BR-08 | **Phí**: trọng lượng quy đổi của kiện = dài × rộng × cao (cm) × 1000 / hệ số quy đổi (Cài đặt, mặc định 6000), làm tròn lên gam; không đo thì 0. Trọng lượng tính cước của đơn = tổng từng kiện lấy số lớn hơn giữa cân thực và quy đổi. Phí giao = phí cơ bản của tuyến + số kg vượt mức cơ bản (làm tròn lên kg) × phí mỗi kg; phí thu hộ = tiền thu hộ × phần nghìn, không thấp hơn mức tối thiểu (0 khi không thu hộ); cộng phụ phí giao nhanh. Người gửi trả phí tại quầy được ghi trước |
| BR-38 | **Kiện**: mỗi đơn 1–50 kiện; mỗi kiện có cân thực 1 g – 100 kg, kích thước dài, rộng, cao 0–300 cm (0 là không đo), ghi chú; mỗi kiện có trạng thái và người đang giữ riêng |
| BR-09 | **Quét nhận vào kho** từng kiện; cân lại khác số khai thì tính lại phí và ghi lịch sử. Quét lại kiện đã nhận không ghi trùng (báo đã quét). Đủ kiện thì đơn sang Đã nhận vào kho. Mã không có thì 404, đơn đã hủy thì chặn |
| BR-10 | **Phân tuyến** đơn đã ở kho (chưa lên chuyến); đổi tuyến thì tính lại phí theo bảng phí tuyến mới |

### 2.2. Trạng thái và lịch sử

| Mã | Quy tắc |
|---|---|
| BR-06 | Mỗi yêu cầu đổi trạng thái gửi kèm trạng thái người dùng đang thấy (`from`); khác trạng thái thật thì báo `409 STALE` để tải lại. Đơn đã khép không đổi trạng thái (`409 ORDER_CLOSED`) |
| BR-07 | Mọi thay đổi ghi `order_events` và mọi lần quét ghi `parcel_scans` (chỉ thêm): loại, trạng thái trước và sau, ghi chú, người làm, thời điểm |
| BR-19 | **Hủy** chỉ khi đơn chưa lên xe (Chờ nhận hàng, Đã nhận vào kho, Đã phân tuyến; `409 NOT_CANCELLABLE`), cần quyền `order.cancel` và lý do |
| BR-20 | **Sửa đơn** (người nhận, địa chỉ, tuyến, yêu cầu giao, thu hộ, ai trả phí) bắt buộc lý do, lưu giá trị trước khi sửa. Đơn đang trên xe không đổi tuyến (`409 ON_TRIP`); đổi tiền thu hộ khi đang trên xe cần quyền `order.price` |
| BR-21 | **Phụ phí, giảm phí** cần quyền `order.price` và lý do; phí sau điều chỉnh không âm. Đơn đã đối soát người gửi không đổi phí (`409 SETTLED`); người nhận trả phí thì không đổi phí khi đơn đang trên xe hoặc đã giao |

### 2.3. Chuyến giao

| Mã | Quy tắc |
|---|---|
| BR-30 | Lập **chuyến** `CG-yyMMdd-NN`: giờ đi, giờ về, tài xế (nhân viên đang làm, đánh dấu tài xế), xe (không bắt buộc với tài xế đi xe riêng), tuyến, ghi chú. **Gợi ý tài xế** cho một khung giờ: rảnh trước, quen tuyến, ít phút việc và ít chuyến trong ngày. **Gợi ý xe**: rảnh trước, rồi xe tải trọng nhỏ nhất (đỡ tốn nhiên liệu). Tài xế chưa quen tuyến, đơn khác tuyến, hàng vượt tải trọng xe chỉ là **cảnh báo** |
| BR-31 | **Chống trùng giờ tài xế và xe**: một tài xế hoặc một xe không có hai chuyến (đã xếp hoặc đang chạy) chồng nhau, và giữa hai chuyến phải cách ít nhất **khoảng nghỉ** (Cài đặt, mặc định 15 phút). Trùng thì `409 SCHEDULE_CONFLICT` (tài xế) hoặc `409 VEHICLE_CONFLICT` (xe) kèm chuyến và giờ bị trùng. Chuyến đã về, đã hủy không chặn. Một chuyến dài tối đa 14 giờ |
| BR-32 | Đổi giờ, tài xế, xe của chuyến chưa xuất phát bắt buộc lý do và kiểm trùng lại (`409 TRIP_STARTED` nếu đã xuất phát). Hủy chuyến, bỏ đơn khỏi chuyến cũng cần lý do |
| BR-11 | Chỉ xếp lên chuyến đơn đã ở kho (`409 NOT_IN_HUB`); **một đơn chỉ nằm trên một chuyến** chưa về (`409 ON_OTHER_TRIP`). Tài xế **quét từng kiện lên xe**; quét lại không ghi trùng. Tài xế chỉ thao tác trên chuyến của mình (điều phối làm thay được) |
| BR-12 | **Xuất phát** chỉ khi đã quét đủ mọi kiện của mọi đơn trên chuyến (`409 NOT_LOADED`), chuyến có đơn, tài xế không còn chuyến khác đang chạy, xe không đang chạy chuyến khác. Đơn sang Đang giao |
| BR-13 | **Giao thành công**: ghi tên người nhận (bắt buộc), quan hệ, thu **đúng** số phải thu = tiền thu hộ + phí nếu người nhận trả phí (sai số thì 422); ảnh bằng chứng bắt buộc khi Cài đặt bật (`409 PROOF_REQUIRED`). Tiền mặt nằm ở tài xế tới khi đối soát; chuyển khoản vào thẳng tài khoản cơ sở |
| BR-14 | **Không xác nhận giao trùng**: một đơn chỉ có một lần giao thành công (`409 ALREADY_DELIVERED`); gửi lại cùng `clientKey` trả kết quả cũ |
| BR-15 | **Giao thất bại** phải chọn lý do (vắng nhà, không liên lạc được, từ chối nhận, sai địa chỉ hoặc số điện thoại, hẹn ngày khác, hàng hỏng, khác; lý do khác phải ghi chú) và chọn **hẹn lại** (kèm giờ hẹn, không bắt buộc) hoặc **hoàn hàng**. Đã giao đủ số lần tối đa (Cài đặt, mặc định 3) thì không hẹn lại được nữa (`409 MAX_ATTEMPTS`), phải hoàn. Hàng hỏng, người nhận không nhận thì tự mở khiếu nại hàng hỏng |
| BR-16 | **Kết thúc chuyến**: mọi điểm phải có kết quả (`409 STOPS_OPEN`); quét các kiện mang về kho, thiếu kiện thì phải ghi lý do (`409 COUNT_MISMATCH`), mỗi đơn thiếu kiện tự thành một **khiếu nại thất lạc** chờ xử lý. Đơn thất bại có đủ kiện về kho thì theo lựa chọn: hẹn lại → Đã phân tuyến, hoàn → Chờ hoàn. Kiện tài xế mang về cũng nhận được bằng quét nhận lại ở kho |
| BR-17 | **Bàn giao sang tài xế khác**: chuyển đơn chưa giao từ chuyến đang chạy sang chuyến của tài xế khác; tài xế nhận (hoặc điều phối) phải quét **khớp từng kiện** (`409 HANDOVER_MISMATCH` nếu thiếu hoặc thừa), tài xế giao đi không tự xác nhận thay. Ghi lần quét bàn giao |
| BR-18 | **Hoàn hàng**: trả lại người gửi chỉ khi đơn Chờ hoàn và mọi kiện đã ở kho (`409 PARCELS_NOT_IN_HUB`), ghi tên người nhận lại hàng; **phí hoàn** = phần trăm phí giao (Cài đặt, mặc định 50 %), làm tròn lên nghìn đồng. Người gửi yêu cầu hoàn đơn đang ở kho thì chuyển thẳng sang Chờ hoàn (có lý do) |
| BR-34 | **Giờ công** của tài xế = phút từ xuất phát tới kết thúc chuyến (làm tròn phút). Sửa số phút cần quyền điều phối và lý do, ghi nhật ký; kỳ lương đã chốt thì khóa |

### 2.4. Chi phí chuyến, đối soát

| Mã | Quy tắc |
|---|---|
| BR-41 | **Chi phí chuyến**: nhiên liệu (chỉ loại này ghi số lít), phí đường và cầu, gửi xe và bến bãi, chi phí khác. **Tài xế ứng**: hoàn khi đối soát tài xế. **Cơ sở trả**: cần quyền thu chi, ghi phiếu chi ngay vào sổ quỹ. Nhiên liệu định mức của chuyến = km × định mức lít/100 km của xe, để so với số lít thực đổ |
| BR-33 | **Đối soát tài xế**: tiền mặt thu hộ **chưa vào két** cho tới khi đối soát. Đối soát (`/cod/remit`, quyền `cod.remit`) gửi kèm tiền thu hộ và chi phí đã ứng đang thấy, lệch thì `409 STALE`; **thực nộp = tiền thu hộ − chi phí đã ứng** (âm thì cơ sở trả lại tài xế), vào sổ quỹ của ngày đối soát |
| BR-35 | **Đối soát người gửi** `DS-yyMMdd-NN` (quyền `payout.manage`), gom theo người gửi các đơn đã khép và bồi thường đã chấp nhận: giao thành công = thu hộ − phí (nếu người gửi trả) + phí đã trả trước; đã hoàn = phí đã trả trước − phí giao − phí hoàn; thất lạc = hoàn lại phí đã trả trước; cộng tiền bồi thường. Âm nghĩa là người gửi còn nợ. Đơn có tiền mặt tài xế **chưa nộp** hoặc còn **khiếu nại chờ xử lý** thì chờ. Gửi kèm danh sách đơn và số tiền đang thấy, lệch thì `409 STALE`. Đã đối soát thì khóa đơn; ghi chi vào sổ quỹ; in bảng kê. Tài khoản người gửi lưu tách trường (ngân hàng theo mã BIN, số tài khoản, chủ tài khoản); dữ liệu cũ một chuỗi vẫn đọc được, tự tách và nhận ra ngân hàng theo tên; chuyển khoản thì hiện mã VietQR điền sẵn tài khoản, số tiền, nội dung |
| BR-37 | **Khiếu nại**: hàng hỏng, thất lạc, khiếu nại khác, gắn được với kiện, ghi số tiền người gửi đề nghị. Quyết định (quyền `order.price`, gửi kèm trạng thái đang thấy, bắt buộc lý do): **chấp nhận** thì bồi thường không vượt giá trị khai (không khai thì không vượt mức tối đa trong Cài đặt, mặc định 1 000 000 đ), có thể chọn **người chịu trách nhiệm** và số tiền trừ vào tiền công (ghi khoản phạt, không lớn hơn tiền bồi thường, không chạm kỳ đã chốt); thất lạc hết kiện của đơn chưa giao thì đơn sang Thất lạc; **từ chối** thì không tính tiền. Đã quyết định thì không quyết định lại. Danh sách khiếu nại trả kèm giá trị khai và mức trần của từng đơn |

### 2.5. Tiền công (TC)

| Mã | Quy tắc |
|---|---|
| TC-01 | Còn nhận = tiền theo đơn giao thành công + tiền giờ công + thưởng + lương cứng − phạt − tạm ứng |
| TC-02 | Tiền mỗi đơn giao thành công (theo từng tài xế) chốt trên lần giao lúc giao, tính theo ngày giao; đổi đơn giá sau đó không đổi tiền công cũ |
| TC-04 | Khoản theo kỳ: thưởng, phạt (kể cả phần trừ do bồi thường, BR-37), tạm ứng; lương cứng tháng theo ngày áp dụng, chia theo số ngày của kỳ trong tháng |
| TC-05 | Bảng tiền công theo kỳ: số chuyến, số đơn giao thành công, tiền theo đơn, phút công và tiền giờ công (theo ngày về của chuyến), thưởng, phạt, tạm ứng, lương cứng, còn nhận. Tài xế xem phần của mình; xuất Excel |
| TC-06 | Chốt kỳ (chủ cơ sở): ngày trong kỳ đã chốt thì không kết thúc chuyến, không đối soát tài xế, không sửa giờ công, không thêm hoặc xóa khoản tiền công; đổi lương cứng từ một ngày nằm trước kỳ đã chốt bị chặn; mở chốt bắt buộc lý do và ghi nhật ký |
| TC-07 | Tiền giờ công = phút × đơn giá giờ của tài xế / 60, làm tròn đồng |

### 2.6. Báo cáo

| Mã | Quy tắc |
|---|---|
| BR-25 | Theo kỳ: đơn nhận, giao thành công, đã hoàn, thất lạc, hủy; doanh thu phí (đơn khép trong kỳ, cộng phí hoàn; thất lạc không tính phí), phụ phí, giảm phí, bồi thường và phần trừ tiền công, tiền công theo đơn, giờ công, chi phí chuyến, **lãi gộp**; thu hộ đã thu, tài xế đang giữ, đã về quỹ chưa chuyển trả người gửi, đã chuyển trả; theo cách trả, theo ngày; **lãi theo tuyến** = doanh thu phí của tuyến − tiền công và chi phí các chuyến của tuyến; theo tài xế, theo người gửi; thu chi và lãi lỗ. Xuất Excel báo cáo, danh sách đơn, tiền công |
| BR-36 | **Tỷ lệ giao thành công** = giao thành công / (giao thành công + hoàn + thất lạc) của đơn khép trong kỳ; tỷ lệ thành công lần đầu; **giao đúng hạn** (hạn khách yêu cầu hoặc số giờ cam kết của tuyến); thời gian giao trung bình (nhận đơn → giao, vào kho → giao); số lần thất bại theo lý do; theo tài xế (chuyến, điểm, thành công, thất bại, tỷ lệ, thu hộ, giờ chạy); **công suất xe** = giờ chạy / (số ngày × giờ chạy mỗi ngày trong Cài đặt), km, nhiên liệu thực tế so với định mức; khiếu nại theo trạng thái |

Các mã BR-22 → BR-24, BR-26 → BR-29, BR-39, BR-40 và TC-03 không dùng (để trống, không cấp lại cho quy tắc khác).

## 3. Kiểm soát chung

| Yêu cầu | Cách làm |
|---|---|
| Phân quyền theo vai trò | Bảng mục 9; máy chủ kiểm lại mọi API (`requirePerm`), giao diện chỉ ẩn nút |
| Chi nhánh | Bản 0.1 một cơ sở, một kho. Nhiều kho, nhiều chi nhánh là việc sau 0.1 (`03-ke-hoach.md`) |
| Lưu người, thời điểm, lý do sửa, hủy, giảm phí | `order_events` + `parcel_scans` + `audit_log`; lý do bắt buộc khi sửa đơn, phụ phí, giảm phí, hủy đơn, chuyển hoàn, đổi chuyến, hủy chuyến, bỏ đơn khỏi chuyến, thiếu kiện khi về, sửa giờ công, quyết định khiếu nại, mở chốt kỳ |
| Giao dịch đã chốt điều chỉnh bằng chứng từ liên kết | Đơn đã khép không đổi trạng thái; đơn đã đối soát chỉ điều chỉnh bằng khiếu nại (BR-21, BR-35, BR-37); TC-06 |
| Chống gửi trùng | BR-03, BR-14 |
| Tìm kiếm, lọc, xuất Excel | Danh sách đơn: mã đơn, mã kiện, tên, số điện thoại người gửi và người nhận, địa chỉ; lọc đang xử lý, chờ nhận hàng, trong kho, đang giao, giao thất bại, chờ hoàn, trễ hạn, giao thành công, đã hoàn, đã hủy, tuyến, người gửi, khoảng ngày; Excel ghi giờ theo múi giờ cơ sở |
| Sao lưu | Theo khuôn: tự động hằng ngày, trước khi nâng cấp cấu trúc dữ liệu và khi thoát (bản máy), sao lưu ngay, khôi phục |
| Đối soát cuối ca | Đối soát tài xế (tiền thu hộ − chi phí đã ứng); sổ quỹ theo ngày, kiểm két; chốt kỳ tiền công |

## 4. Các phân hệ

| Phân hệ | Chức năng |
|---|---|
| Vận đơn | Danh sách, lọc, tìm, đếm theo trạng thái, Excel, nhận đơn, chi tiết đơn (từng kiện và nơi đang giữ, lịch sử quét, lần giao, tiền, sửa, phụ phí, giảm phí, hủy, chuyển hoàn, trả người gửi, khiếu nại, ảnh, ghi chú, lịch sử) |
| Kho, phân loại | Quét nhận kiện (cân lại), nhận lại kiện tài xế mang về, phân tuyến hàng loạt, hàng chờ hoàn |
| Chuyến giao | Theo ngày: chuyến của từng tài xế, đơn đã phân tuyến chờ xếp; lập chuyến có gợi ý tài xế và xe; chi tiết chuyến: xếp đơn, quét lên xe, xuất phát, giao, thất bại, bàn giao, kết thúc, chi phí chuyến, giờ công. Tài xế thấy chuyến của mình |
| Đối soát tài xế | Ai đang giữ bao nhiêu tiền thu hộ, chi phí đã ứng, thực nộp, từng khoản, lịch sử |
| Đối soát người gửi | Người gửi chờ đối soát, đơn chờ (tiền chưa nộp, khiếu nại mở), chốt đối soát, lịch sử, in bảng kê |
| Khiếu nại | Lọc theo trạng thái, quyết định bồi thường |
| Tuyến, bảng phí | Tên, mã ngắn in trên tem, phí cơ bản, phí mỗi kg vượt, số giờ cam kết, ngưng dùng |
| Xe giao hàng | Tên, loại (xe máy, xe tải nhỏ, xe tải), biển số, tải trọng (kg), định mức nhiên liệu (lít/100 km), ngưng dùng |
| In | Tem kiện có mã QR, phiếu gửi hàng, bảng kê đối soát người gửi (khổ 80 / 58 mm), điều khoản in do cơ sở soạn |
| Người gửi | Tìm, địa chỉ, tài khoản nhận tiền, lịch sử đơn, số đơn chưa đối soát, đã chuyển trả |
| Nhân viên | Tài xế, tuyến quen, tiền mỗi đơn giao thành công, đơn giá giờ; tài khoản; lương cứng |
| Thu chi, tiền công, tổng quan | Sổ quỹ (gồm thực nộp đối soát tài xế, chi phí chuyến cơ sở trả, chuyển trả người gửi), kiểm két; tiền công; báo cáo mục 2.6 |
| Cài đặt | Thông tin cơ sở, tài khoản nhận chuyển khoản (VietQR), trọng lượng đã gồm trong phí cơ bản, hệ số quy đổi, phí thu hộ, phụ phí giao nhanh, phần trăm phí hoàn, số lần giao tối đa, bắt buộc ảnh bằng chứng, mức bồi thường tối đa, khoảng nghỉ giữa hai chuyến, độ dài chuyến mặc định, giờ chạy xe mỗi ngày, khổ giấy, điều khoản in, giao diện, ngôn ngữ, sao lưu |

## 9. Phân quyền

| Quyền | Chủ cơ sở | Quản lý | Tiếp nhận, điều phối | Tài xế giao hàng | Nhân viên kho, phân loại |
|---|---|---|---|---|---|
| `order.view` xem đơn, theo dõi kiện, chuyến | ✓ | ✓ | ✓ | ✓ (đơn trên chuyến của mình) | ✓ |
| `order.create` nhận đơn, sửa đơn, thu phí tại quầy, ghi khiếu nại | ✓ | ✓ | ✓ | | ✓ |
| `order.price` phụ phí, giảm phí, đổi thu hộ khi đang giao, quyết định bồi thường | ✓ | ✓ | | | |
| `order.cancel` hủy đơn | ✓ | ✓ | | | |
| `hub.scan` quét nhận kho, phân tuyến, nhận hàng về kho, trả hàng hoàn | ✓ | ✓ | ✓ | | ✓ |
| `dispatch.manage` lập chuyến, xếp và bỏ đơn, đổi giờ, hủy chuyến, sửa giờ công | ✓ | ✓ | ✓ | | |
| `trip.work` quét lên xe, xuất phát, giao, thất bại, bàn giao, kết thúc chuyến, chi phí chuyến | ✓ | ✓ | ✓ | ✓ (chuyến của mình) | |
| `cod.remit` đối soát tài xế | ✓ | ✓ | ✓ | | |
| `payout.manage` đối soát người gửi | ✓ | ✓ | | | |
| `customer.manage` người gửi | ✓ | ✓ | ✓ | | |
| `cash.manage` thu chi, kiểm két | ✓ | ✓ | | | |
| `report.view`, `payroll.view_all`, `payroll.manage` | ✓ | ✓ | | | |
| `payroll.close`, `catalog.manage` (tuyến và bảng phí, xe, nhân viên), `settings.manage`, `users.manage` | ✓ | | | | |

Mọi người xem được tiền công của chính mình.

## 10. Dữ liệu

Kiến trúc theo khuôn HOLO: Fastify + `node:sqlite`. Migration chỉ thêm mới (`apps/server/src/db/migrations.ts`).

| Bảng | Nội dung chính |
|---|---|
| `app_meta`, `users`, `sessions`, `settings`, `audit_log` | Theo khuôn |
| `routes` | Tuyến: tên, mã ngắn, phí cơ bản, phí mỗi kg vượt, số giờ cam kết |
| `staff`, `staff_routes`, `staff_salaries` | Nhân viên (`is_driver`, tiền mỗi đơn, đơn giá giờ), tuyến quen, lương cứng |
| `vehicles` | Xe: tên, loại, biển số, tải trọng, định mức nhiên liệu |
| `customers` | Người gửi: tên, số điện thoại, địa chỉ, tài khoản nhận tiền |
| `orders` | Đơn: mã, ngày, trạng thái, người gửi, người nhận, địa chỉ, tuyến, yêu cầu giao, nội dung, giá trị khai, thu hộ, ai trả phí, giao nhanh, trọng lượng, phí, phụ phí, giảm phí, phí hoàn, số lần giao, hẹn lại, chuyến hiện tại, lần đối soát, hủy, `client_key` |
| `parcels`, `parcel_scans` | Kiện: mã, thứ tự, cân, kích thước, trạng thái, chuyến và người đang giữ; lịch sử quét |
| `trips`, `trip_stops` | Chuyến: mã, giờ, trạng thái, tài xế, xe, tuyến, xuất phát, về, km, phút công, đơn giá, tiền giờ công; điểm giao |
| `attempts` | Lần giao: kết quả, lý do, hẹn lại hoặc hoàn, người nhận, tiền thu, ảnh, tiền theo đơn |
| `handovers` | Bàn giao đơn giữa hai chuyến |
| `order_payments` | Phí thu tại quầy, tiền thu khi giao, hoàn: cách trả, người thu, lần đối soát |
| `trip_costs` | Chi phí chuyến: loại, tiền, lít, tài xế ứng hoặc cơ sở trả, phiếu chi liên kết, đã đối soát |
| `cod_remits` | Lần đối soát tài xế: tiền thu hộ, chi phí hoàn, thực nộp |
| `payouts` | Lần đối soát người gửi: đơn, thu hộ, phí, bồi thường, số tiền chuyển |
| `claims` | Khiếu nại: loại, kiện, mô tả, đề nghị, trạng thái, tiền bồi thường, người chịu trách nhiệm, phần trừ tiền công |
| `order_events`, `order_photos` | Lịch sử đơn (BR-07), ảnh |
| `cash_entries`, `cash_counts`, `payroll_items`, `payroll_periods` | Thu chi, kiểm két, khoản tiền công, kỳ đã chốt |

## 11. Cập nhật tức thời giữa các máy

Máy chủ phát sự kiện qua SSE (`/api/v1/events`) với loại `orders`, `trips`, `catalog`; các màn đang mở (danh sách đơn, chi tiết đơn, kho, chuyến, đối soát) tự tải lại.

## 12. Kiểm thử bắt buộc

- Mỗi quy tắc BR và TC đang dùng có ít nhất một test (API qua fastify inject trong `tests/delivery.test.ts`, hoặc hàm thuần trong `packages/shared/src/shared.test.ts`) mang mã trong tên; giờ chuyến dùng mốc UTC cố định, chạy được ở mọi múi giờ (`TZ=UTC pnpm test`).
- Phân quyền theo bảng mục 9 (`tests/api.test.ts`, `packages/shared/src/shared.test.ts`).
- Tiền khớp từng đồng: phí, phí thu hộ, số phải thu, phí hoàn, tiền đối soát tài xế và người gửi, bồi thường, tiền theo đơn, giờ công.
- i18n đủ bản dịch tiếng Anh cho mọi câu `t()` và nhãn trạng thái (`tests/i18n.test.ts`); không còn chữ của các ngành cũ trong bản dịch, mã nguồn và tài liệu (`tests/i18n-nganh.test.ts`).
