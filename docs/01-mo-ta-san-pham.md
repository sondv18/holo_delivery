# 01 · Mô tả sản phẩm — HOLO Delivery

> Phần mềm quản lý **công ty giao hàng nhỏ**: giao nội thành, ngoại thành, giao cho các shop bán hàng trực tuyến. Một vận đơn đi từ lúc nhận hàng của người gửi, qua kho và phân tuyến, lên chuyến của tài xế, tới tay người nhận (hoặc hoàn về người gửi), rồi đối soát tiền với tài xế và chuyển trả tiền thu hộ cho người gửi. Miễn phí, mã nguồn mở (GPL-3.0-or-later).

## 1. Vấn đề

Đơn vị giao hàng nhỏ thường điều phối bằng điện thoại, nhóm chat và bảng tính:

- **Phí tính tay, mỗi người một kiểu.** Không cân lại ở kho, không quy đổi kiện cồng kềnh nhẹ cân; giảm phí cho khách quen không ai ghi lý do.
- **Không biết kiện đang ở đâu.** Đơn nhiều kiện, tài xế mang đi thiếu một kiện, về kho không ai đếm; người gửi hỏi thì không trả lời được.
- **Tài xế và xe chồng giờ.** Một tài xế nhận hai chuyến cùng lúc, một xe được xếp cho hai người.
- **Giao thất bại không rõ lý do.** Người nhận vắng, từ chối, sai địa chỉ đều chỉ ghi giao không được; giao lại bao nhiêu lần, khi nào phải hoàn thì tùy hứng.
- **Tiền thu hộ thất lạc.** Tài xế cầm tiền mặt cả ngày, tự ứng tiền xăng, phí gửi xe; cuối ngày không ai biết ai còn giữ bao nhiêu, người gửi hỏi bao giờ nhận tiền.
- **Đối soát người gửi sai.** Trừ phí, phí hoàn, bồi thường bằng tay; chuyển tiền cho đơn tài xế chưa nộp tiền về.
- **Không biết lãi thật.** Không biết tuyến nào lãi, tài xế nào giao tỷ lệ thành công thấp, lý do thất bại nào hay gặp.

## 2. Giải pháp

```
Nhận đơn → In tem kiện → Quét nhận vào kho (cân lại) → Phân tuyến → Lập chuyến (tài xế, xe) → Xếp đơn
  → Quét đủ kiện lên xe → Xuất phát → Giao thành công / Giao thất bại (hẹn lại hoặc hoàn)
  → Kết thúc chuyến, quét kiện mang về → Đối soát tài xế → Đối soát người gửi
```

1. **Nhận đơn trong một màn:** người gửi (tìm theo số điện thoại, số đã có thì gắn vào khách cũ), người nhận, địa chỉ giao, tuyến, nhiều kiện (cân, kích thước), nội dung hàng, giá trị khai, ảnh, tiền thu hộ, ai trả phí, cho xem hàng, khung giờ, gọi trước, giao nhanh, ghi chú cho tài xế. Mã đơn `GH-yyMMdd-NNN`, mã kiện `<mã đơn>-n`, tem in mã QR dán lên từng kiện. Gửi lại hai lần không tạo trùng; đơn nghi trùng (cùng người gửi, cùng người nhận, cùng tiền thu hộ trong ngày) thì cảnh báo.
2. **Phí tính ngay:** phí cơ bản của tuyến + số kg vượt × phí mỗi kg (trọng lượng tính cước là số lớn hơn giữa cân thực và quy đổi theo kích thước) + phí thu hộ (phần nghìn, có mức tối thiểu) + phụ phí giao nhanh. Phụ phí, giảm phí phải có quyền và lý do.
3. **Kho:** quét nhận từng kiện, cân lại thì tính lại phí, quét lại không ghi trùng; đủ kiện thì đơn sang Đã nhận vào kho; phân tuyến (đổi tuyến tính lại phí); nhận lại hàng tài xế mang về.
4. **Chuyến giao `CG-yyMMdd-NN`:** tài xế và xe, giờ đi giờ về. Phần mềm **gợi ý** tài xế rảnh, quen tuyến, ít việc và **xe nhỏ nhất còn rảnh**; **chặn trùng giờ tài xế và xe**, tính cả khoảng nghỉ giữa hai chuyến. Chỉ xếp đơn đã ở kho, một đơn chỉ nằm trên một chuyến; phải quét đủ kiện lên xe mới xuất phát.
5. **Giao thành công:** tên người nhận, thu **đúng** số tiền phải thu (thu hộ, cộng phí nếu người nhận trả), ảnh bằng chứng nếu Cài đặt bắt buộc; không xác nhận giao trùng.
6. **Giao thất bại:** chọn lý do (vắng nhà, không liên lạc được, từ chối nhận, sai địa chỉ, hẹn ngày khác, hàng hỏng, khác), **hẹn lại** hoặc **hoàn hàng**; quá số lần giao tối đa thì bắt buộc hoàn.
7. **Bàn giao giữa tài xế:** chuyển đơn chưa giao sang chuyến của tài xế khác, người nhận quét khớp từng kiện.
8. **Kết thúc chuyến:** quét kiện mang về kho; thiếu kiện phải ghi lý do và tự mở **khiếu nại thất lạc**. Giờ chạy tính tiền giờ công; chi phí chuyến (nhiên liệu, phí đường, gửi xe) tài xế ứng hoặc cơ sở trả.
9. **Hoàn hàng:** khi mọi kiện đã về kho thì trả lại người gửi, tính phí hoàn theo phần trăm phí giao.
10. **Đối soát tài xế:** tiền mặt thu hộ chưa vào két cho tới khi tài xế nộp; thực nộp = tiền thu hộ − chi phí đã ứng.
11. **Đối soát người gửi `DS-yyMMdd-NN`:** đơn giao thành công trả thu hộ trừ phí; đơn hoàn trừ phí giao và phí hoàn; đơn thất lạc hoàn lại phí đã trả; cộng bồi thường đã chấp nhận. Đơn tài xế chưa nộp tiền hoặc còn khiếu nại thì chờ. In bảng kê.
12. **Khiếu nại:** hàng hỏng, thất lạc, khiếu nại khác; bồi thường tối đa bằng giá trị khai (không khai thì theo mức trong Cài đặt); có thể trừ tiền công người chịu trách nhiệm.
13. **Tiền công, thu chi, báo cáo:** tiền theo đơn giao thành công, giờ chạy, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ; sổ quỹ và kiểm két cuối ca; tỷ lệ giao thành công, lần đầu, đúng hạn, thời gian giao, lý do thất bại, thu hộ chưa đối soát, lãi theo tuyến, theo tài xế, xe, người gửi; xuất Excel.
14. **Lưu vết:** mọi lần quét kiện, đổi trạng thái, sửa đơn, phụ phí, giảm phí, hủy, đổi chuyến, sửa giờ công, quyết định bồi thường đều ghi người, thời điểm, lý do.

## 3. Hai cách chạy

| | Chạy trên máy | Chạy trên VPS |
|---|---|---|
| Cài đặt | Bộ cài Windows `DeliveryHoloAI-Setup.exe` | Docker, xem `04-cai-dat-vps.md` |
| Dữ liệu | `%LOCALAPPDATA%\DeliveryHoloAI\data` | Thư mục `/data` của container |
| Dùng nhiều máy | Bật chia sẻ mạng LAN | Truy cập qua tên miền, HTTPS; tài xế báo giao trên điện thoại |

## 4. Ai dùng

| Vai trò | Việc chính |
|---|---|
| Chủ cơ sở | Mọi việc, cài đặt, tài khoản, tuyến và bảng phí, xe, nhân viên, chốt kỳ tiền công |
| Quản lý | Nhận đơn, phụ phí, giảm phí, hủy đơn, quyết định bồi thường, điều phối, đối soát tài xế và người gửi, thu chi, báo cáo |
| Tiếp nhận, điều phối | Nhận đơn, sửa đơn, quét kho, lập chuyến, xếp đơn, đổi chuyến, đối soát tài xế, danh sách người gửi; có thể chạy chuyến thay tài xế |
| Tài xế giao hàng | Chuyến của mình: quét lên xe, xuất phát, giao, báo thất bại, nhận bàn giao, kết thúc chuyến, chi phí chuyến, xem tiền công của mình |
| Nhân viên kho, phân loại | Nhận đơn tại quầy, quét nhận kho, cân lại, phân tuyến, nhận hàng hoàn về, ghi khiếu nại |

## 5. Phạm vi

- **Bản 0.1 (đã làm):** toàn bộ vòng đời vận đơn ở mục 2, theo dõi từng kiện, chuyến giao và chống trùng giờ tài xế và xe, giờ công, chi phí chuyến, đối soát tài xế và người gửi, khiếu nại và bồi thường, tiền công, thu chi, báo cáo, Excel, sao lưu, tiếng Việt và tiếng Anh.
- **Sau 0.1:** giao diện điện thoại gọn cho tài xế (quét mã bằng camera, chụp ảnh nhanh, vị trí khi giao), bản đồ và thứ tự điểm giao, nhắn tin báo người nhận, trang tra cứu đơn cho người gửi, nhập đơn hàng loạt từ Excel, nhiều kho, nhiều chi nhánh.
