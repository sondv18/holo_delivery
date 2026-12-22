# 03 · Kế hoạch xây dựng — HOLO Delivery

Nguyên tắc:
- **Dựng từ khuôn HOLO**: sao chép phần mềm dịch vụ cùng khuôn có chuyến, xe, tài xế, chống trùng lịch, giờ công, chi phí chuyến, đối soát tài xế, tiền công, thu chi; giữ đăng nhập, phân quyền, i18n, giao diện sáng / tối và màu, tour hướng dẫn, launcher Windows, bộ cài, Docker, CI, sao lưu; đổi ngành sang **công ty giao hàng nhỏ**, thêm **vận đơn và từng kiện**, **phí theo tuyến và trọng lượng tính cước**, **kho và phân tuyến**, **lần giao** (thành công, thất bại, hẹn lại, hoàn), **bàn giao giữa tài xế**, **đối soát người gửi** và **khiếu nại**.
- **Mỗi giai đoạn kết thúc bằng một bản dùng được.**
- Quy tắc nghiệp vụ lấy theo mã trong `02-dac-ta.md`; test đặt tên theo mã (ví dụ `BR-31: một tài xế, một xe không chạy hai chuyến chồng giờ`).
- Giấy phép và miễn trừ bắt buộc theo khuôn: `MIEN-TRU-TRACH-NHIEM.md`, `DIEU-KHOAN-BO-SUNG.md`, `SECURITY.md`, ô đồng ý điều khoản ở màn Thiết lập lần đầu.
- **Phần chuyến giao** nằm gọn trong `packages/shared/src/trips.ts` (kiểu, quy tắc thuần: trùng giờ, giờ công, gợi ý tài xế và xe, định mức nhiên liệu, công suất xe), `apps/server/src/app/trips.ts` (nghiệp vụ), `apps/web/src/pages/Trips.tsx`, `TripDetail.tsx`, `Cod.tsx` (giao diện). Phần vận đơn, kiện, phí, đối soát người gửi: `packages/shared/src/orders.ts`, `apps/server/src/app/orders.ts`, `hub.ts`, `claims.ts`, `payouts.ts`. Test nghiệp vụ `tests/delivery.test.ts`.

## Tên

| | Giá trị |
|---|---|
| Tên hiển thị | HOLO Delivery |
| Tên kỹ thuật (exe, thư mục dữ liệu, registry, mutex) | `DeliveryHoloAI` |
| Repo | GitHub `sondv18/holo_delivery` (thư mục máy `D:/ai_code/holo_delivery`) |
| Thư mục dữ liệu Windows | `%LOCALAPPDATA%\DeliveryHoloAI\data` |
| Tiền tố biến môi trường | `DL_` (`DL_DATA_DIR`, `DL_WEB_DIR`, `DL_PORT`, `DL_MODE`, `DL_ALLOW_LAN`, `DL_PUBLIC_HOSTS`, `DL_SECRET`…) |
| Khóa localStorage | `dl.` (`dl.lang`, `dl.mode`, `dl.accent`, `dl.menu`, `dl.nav`); hướng dẫn `holo.onb.v1:delivery:shop:<mã người dùng>` |
| Gói | `@delivery/shared`, `@delivery/web`, `@delivery/server` |
| Cổng mặc định | 48360 |
| Cookie phiên | `dlsid` (`SESSION_COOKIE` trong `apps/server/src/http/app.ts`). Cookie không phân biệt cổng: mỗi bản sao **phải đổi tên cookie**, nếu trùng thì các phần mềm HOLO chạy cùng 127.0.0.1 sẽ đăng xuất lẫn nhau |
| Mã đơn, mã kiện | `GH-yyMMdd-NNN`, `<mã đơn>-n` |
| Mã chuyến, mã đối soát người gửi | `CG-yyMMdd-NN`, `DS-yyMMdd-NN` |
| Phiên bản | 0.1.0 |
| Ảnh Docker | `ghcr.io/sondv18/holo_delivery` |
| Thư mục cài trên VPS | `/opt/delivery-holoai` |

> Đã phát hành thì **không đổi tên kỹ thuật** (thư mục dữ liệu, exe, registry, tên file cơ sở dữ liệu): máy đã cài sẽ mất dữ liệu. Chỉ đổi tên hiển thị.

## Giai đoạn 0 — Dựng khung (xong)

- Sao chép khuôn (bỏ `node_modules`, `release`, `.git`, dữ liệu) → đổi tên theo bảng trên, phiên bản 0.1.0, bỏ ghi chú phát hành cũ.
- Vai trò owner (chủ cơ sở) / manager (quản lý) / dispatcher (tiếp nhận, điều phối) / driver (tài xế giao hàng) / hub (nhân viên kho, phân loại) và bảng quyền mục 9 của `02-dac-ta.md`.

**Xong khi:** typecheck, lint, test, build qua; đăng nhập được.

## Giai đoạn 1 — Lõi giao hàng → bản 0.1.0 (xong)

| STT | Màn hình / phần | Quy tắc |
|---|---|---|
| 1 | Nhận đơn (`/orders/new`): người gửi, người nhận, tuyến, kiện, thu hộ, ai trả phí, yêu cầu giao, phí tính ngay, thu phí tại quầy, in tem | BR-01 → BR-05, BR-08, BR-38 |
| 2 | Vận đơn (`/orders`): lọc theo trạng thái, trễ hạn, tuyến, người gửi, tìm theo mã và số điện thoại, đếm, Excel | BR-06 |
| 3 | Chi tiết đơn (`/orders/:id`): kiện và lịch sử quét, lần giao, tiền, sửa, phụ phí, giảm phí, hủy, chuyển hoàn, trả người gửi, khiếu nại, ảnh, lịch sử | BR-07, BR-18 → BR-21 |
| 4 | Kho, phân loại (`/hub`): quét nhận, cân lại, nhận lại kiện mang về, phân tuyến | BR-09, BR-10, BR-16 |
| 5 | Chuyến giao (`/trips`, `/trips/:id`): lập chuyến, gợi ý tài xế và xe, chống trùng giờ, xếp đơn, quét lên xe, xuất phát, giao, thất bại, bàn giao, kết thúc, chi phí chuyến, giờ công | BR-11 → BR-17, BR-30 → BR-32, BR-34, BR-41 |
| 6 | Tuyến và bảng phí (`/routes`), xe (`/vehicles`), nhân viên (`/staff`) | BR-04, BR-30 |
| 7 | Đối soát tài xế (`/cod`), đối soát người gửi (`/payouts`) có in bảng kê | BR-33, BR-35 |
| 8 | Khiếu nại (`/claims`) | BR-37 |
| 9 | Tổng quan và báo cáo, Excel | BR-25, BR-36 |
| 10 | Tiền công theo đơn và giờ chạy, khoản trừ do bồi thường, chốt kỳ | TC-01 → TC-07 |
| 11 | Người gửi, thu chi và kiểm két, cài đặt (cách tính phí, số lần giao tối đa, phí hoàn, ảnh bằng chứng, mức bồi thường, khoảng nghỉ giữa hai chuyến) | |
| 12 | Tiếng Anh đầy đủ, tour hướng dẫn và nút ❓, dữ liệu mẫu `scripts/demo.mjs` | |

**Xong khi:** typecheck, lint, `TZ=UTC pnpm test`, build qua; chạy thử trên trình duyệt ở cổng 48360 với dữ liệu mẫu (sáng / tối, tiếng Anh).

## Giai đoạn 2 — sau 0.1

- Giao diện điện thoại gọn cho tài xế (PWA): chuyến của tôi, quét mã kiện bằng camera, chụp ảnh bằng chứng nhanh, gọi người nhận, vị trí khi giao.
- Bản đồ và thứ tự điểm giao trong chuyến.
- Nhắn tin báo người nhận (đang giao, hẹn lại), trang tra cứu đơn theo mã cho người gửi và người nhận.
- Nhập đơn hàng loạt từ Excel cho người gửi nhiều đơn; bảng phí riêng theo người gửi.
- Nhiều kho, nhiều chi nhánh, chuyển kiện giữa các kho.
- Quản lý xe: hạn đăng kiểm, bảo hiểm, chi phí sửa xe theo từng xe.
- Bộ cài Windows và ảnh Docker bản 0.1 (CI khi tạo repo).

## Chạy khi phát triển

```bash
export PATH="/d/ai_code/pos_local/.tools/node:$PATH"
pnpm install
pnpm dev                       # máy chủ + giao diện
pnpm typecheck && pnpm lint && TZ=UTC pnpm test && pnpm build
# Chạy bản đã build với dữ liệu mẫu (thư mục dữ liệu trống):
DL_DATA_DIR=/tmp/dl DL_WEB_DIR=apps/web/dist node apps/server/dist/main.cjs
# DL_DEMO_OWNER_PASSWORD đặt mật khẩu chủ cơ sở; các tài khoản khác ghi vào file, không in ra màn hình
node scripts/demo.mjs http://127.0.0.1:48360 /tmp/dl/tai-khoan-mau.txt
```
