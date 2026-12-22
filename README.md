# HOLO Delivery

Phần mềm quản lý **công ty giao hàng nhỏ**: **vận đơn nhiều trạng thái** từ lúc nhận hàng của người gửi tới lúc giao tận tay người nhận, **từng kiện có mã riêng** (tem in mã QR, quét nhận kho, quét lên xe, quét mang về), **phí tính theo tuyến và trọng lượng tính cước** (cân thực hoặc quy đổi theo kích thước) cộng phí thu hộ và phụ phí giao nhanh, **chuyến giao** cho tài xế và xe có **chống trùng giờ tài xế và xe**, giao thành công có ảnh bằng chứng, giao thất bại có lý do để hẹn lại hoặc hoàn hàng, **đối soát tài xế** (tiền thu hộ trừ chi phí đã ứng), **đối soát người gửi** (chuyển trả tiền thu hộ sau khi trừ phí), khiếu nại hỏng, thất lạc và bồi thường, tiền công, thu chi, báo cáo. Chạy trên máy Windows không cần mạng (điện thoại, máy tính bảng vào qua Wi-Fi) hoặc trên VPS gắn tên miền để tài xế báo giao trên điện thoại.

Giấy phép: GPL-3.0-or-later. Cùng khuôn với các phần mềm HOLO khác.

## Cách dùng

```
Nhận đơn (người gửi, người nhận, kiện, thu hộ) → In tem kiện → Quét nhận vào kho (cân lại) → Phân tuyến
  → Lập chuyến (tài xế, xe) → Xếp đơn → Quét đủ kiện lên xe → Xuất phát
  → Giao thành công (thu đúng tiền, ảnh bằng chứng) / Giao thất bại (lý do → hẹn lại hoặc hoàn)
  → Kết thúc chuyến: quét kiện mang về → Đối soát tài xế → Đối soát người gửi (chuyển trả thu hộ)
```

Quy tắc nghiệp vụ: [docs/02-dac-ta.md](docs/02-dac-ta.md). Kế hoạch các giai đoạn: [docs/03-ke-hoach.md](docs/03-ke-hoach.md).

## Trạng thái

Bản 0.1.0: nhận đơn (người gửi tìm theo số điện thoại, người nhận, địa chỉ, tuyến, nhiều kiện có cân và kích thước, nội dung, giá trị khai, ảnh, tiền thu hộ, ai trả phí, cho xem hàng, khung giờ, gọi trước, giao nhanh, ghi chú), mã đơn `GH-yyMMdd-NNN`, mã kiện `<mã đơn>-n`, tem in mã QR, chống gửi trùng và cảnh báo đơn nghi trùng; kho (quét nhận kiện, cân lại tính lại phí, quét lại không ghi trùng, phân tuyến, nhận hàng hoàn về); chuyến giao `CG-yyMMdd-NN` có tài xế và xe, gợi ý tài xế và xe, chống trùng giờ có khoảng nghỉ giữa hai chuyến, một đơn chỉ nằm trên một chuyến, quét đủ kiện mới xuất phát; giao thành công (người nhận, thu đúng số tiền, ảnh bằng chứng nếu bật), không xác nhận giao trùng; giao thất bại có lý do, hẹn lại hoặc hoàn, giới hạn số lần giao; bàn giao đơn sang tài xế khác bằng quét kiện; kết thúc chuyến quét kiện mang về, thiếu kiện phải ghi lý do và tự mở khiếu nại thất lạc; chi phí chuyến; đối soát tài xế; đối soát người gửi `DS-yyMMdd-NN` có in bảng kê; khiếu nại hỏng, thất lạc, khác với mức bồi thường tối đa, trừ tiền công người chịu trách nhiệm; thu chi và kiểm két cuối ca; tiền công (theo đơn giao thành công, giờ chạy, lương cứng, thưởng, phạt, tạm ứng, chốt kỳ); báo cáo (tỷ lệ giao thành công, lần đầu, đúng hạn, thời gian giao, lý do thất bại, thu hộ chưa đối soát, lãi theo tuyến, theo tài xế, xe, người gửi) và Excel; 5 vai trò; sáng/tối; tiếng Việt/English; tour hướng dẫn.

## Chạy khi phát triển

Cần Node 26 và pnpm 10.

```bash
pnpm install
pnpm dev          # máy chủ :48360 (tsx watch) + giao diện Vite :5180
pnpm typecheck && pnpm lint && TZ=UTC pnpm test
pnpm build        # apps/web/dist + apps/server/dist/main.cjs
```

Chạy bản đã build:

```bash
DL_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
```

Mở trình duyệt tại địa chỉ máy chủ in ra, đánh dấu đồng ý điều khoản, tạo tài khoản chủ cơ sở. Dữ liệu mẫu để thử (thư mục dữ liệu trống): `node scripts/demo.mjs http://127.0.0.1:48360 <file ghi tài khoản>` (mật khẩu sinh ngẫu nhiên, ghi vào file, không in ra màn hình; `DL_DEMO_OWNER_PASSWORD` đặt sẵn mật khẩu chủ cơ sở). Tên người, địa chỉ, số điện thoại, biển số trong dữ liệu mẫu đều là giả.

## Cài trên VPS

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_delivery/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Docker + Caddy (HTTPS tự động), sao lưu hằng ngày. Chi tiết: [docs/04-cai-dat-vps.md](docs/04-cai-dat-vps.md).

## Biến môi trường

| Biến | Ý nghĩa | Mặc định |
|---|---|---|
| `DL_DATA_DIR` | Thư mục dữ liệu (file cơ sở dữ liệu, `secret.key`, log) | `%LOCALAPPDATA%\DeliveryHoloAI\data` hoặc `~/.local/share/DeliveryHoloAI/data` |
| `DL_PORT` | Cổng | 48360 (chế độ máy tự tìm cổng trống) |
| `DL_WEB_DIR` | Thư mục giao diện đã build | — |
| `DL_SECRET` | Chuỗi bí mật để mã hóa thông tin nhạy cảm (nên đặt trên VPS); nếu trống tự sinh `secret.key` | — |
| `DL_MODE` | `desktop` hoặc `server` (VPS) | desktop |
| `DL_PUBLIC_HOSTS` | Tên miền được phép (chế độ server) | — |
| `DL_SETUP_TOKEN` | Mã bắt buộc khi tạo tài khoản chủ trên VPS | sinh ngẫu nhiên, in ra log và file `setup-token.txt` |
| `DL_HOST`, `DL_ALLOW_LAN` | Địa chỉ lắng nghe (server); cho máy khác trong LAN truy cập (desktop) | 127.0.0.1 ở desktop, 0.0.0.0 ở server |
| `DL_SECURE_COOKIE`, `DL_TRUST_PROXY` | Cookie chỉ qua HTTPS; IP proxy tin cậy (sau Caddy/Nginx) | 1; loopback,uniquelocal |
| `DL_BACKUP_DIR`, `DL_BACKUP_KEEP` | Thư mục sao lưu hằng ngày; số bản giữ lại | `<dữ liệu>/backups`; 14 |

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

HOLO Delivery được cung cấp **nguyên trạng, không có bảo hành**. Tác giả chỉ chịu trách nhiệm về bản phát hành chính thức tại kho mã này; **bản do người khác sửa đổi, đóng gói lại hoặc tải từ nguồn khác thuộc trách nhiệm của người sửa đổi, phân phối**, kể cả lỗi bảo mật do họ gây ra.

- [MIEN-TRU-TRACH-NHIEM.md](MIEN-TRU-TRACH-NHIEM.md): miễn trừ trách nhiệm (tiếng Việt, có tóm tắt tiếng Anh).
- [DIEU-KHOAN-BO-SUNG.md](DIEU-KHOAN-BO-SUNG.md): điều khoản bổ sung theo Điều 7 GPL-3 (bản sửa đổi phải ghi rõ, không dùng tên và thương hiệu HOLO, bồi hoàn).
- [SECURITY.md](SECURITY.md): cơ chế bảo mật và cách báo lỗ hổng (báo riêng, không mở issue công khai).

The additional terms under GPLv3 section 7 in `DIEU-KHOAN-BO-SUNG.md` apply to this program and all modified versions.
