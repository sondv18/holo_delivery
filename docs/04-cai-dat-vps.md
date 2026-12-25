# 04 · Cài đặt trên VPS (Docker + Caddy)

Chạy HOLO Delivery trên một máy chủ riêng có tên miền, HTTPS tự động. Cả đội đăng nhập qua trình duyệt: nhận đơn và điều phối ở văn phòng, nhân viên kho quét kiện, tài xế mở chuyến của mình, quét kiện lên xe, báo giao trên điện thoại.

## Cần chuẩn bị

- VPS Ubuntu 22.04/24.04 hoặc Debian 12, tối thiểu 1 CPU, 1 GB RAM, 10 GB ổ đĩa.
- Một tên miền (vd. `giaohang.example.com`) đã trỏ bản ghi **A** về IP của VPS.
- Mở cổng **80** và **443** trên tường lửa (Caddy cần cổng 80 để xin chứng chỉ HTTPS).

## Cài đặt nhanh

```bash
curl -fsSL https://raw.githubusercontent.com/sondv18/holo_delivery/main/deploy/install.sh -o install.sh
sudo bash install.sh
```

Lệnh này:
1. Cài Docker nếu máy chưa có.
2. Tạo thư mục `/opt/delivery-holoai`, hỏi tên miền, tạo file `.env` với một `DL_SECRET` ngẫu nhiên.
3. Tải `docker-compose.yml`, `Caddyfile`, `backup-now.sh`, kéo ảnh `ghcr.io/sondv18/holo_delivery` và khởi động.
4. In ra **mã khởi tạo lần đầu**.

Mở `https://<tên miền>`, nhập mã khởi tạo, đánh dấu đồng ý điều khoản sử dụng, tạo tài khoản chủ. Mã tự xóa sau khi dùng.

> **Giữ `DL_SECRET` cẩn thận.** Chuỗi này mã hóa các thông tin nhạy cảm của cơ sở. Chép nó ra trình quản lý mật khẩu và đừng đổi.

## Thư mục trên VPS

```
/opt/delivery-holoai/
  .env                 cấu hình (tên miền, DL_SECRET, phiên bản)
  docker-compose.yml
  Caddyfile
  backup-now.sh        sao lưu ngay
  data/                cơ sở dữ liệu (file .db duy nhất), nhật ký
  backup/              bản sao lưu tự động
  caddy-data/          chứng chỉ HTTPS
```

## Cấu hình (`.env`)

| Biến | Ý nghĩa |
|---|---|
| `DL_DOMAIN` | Tên miền truy cập |
| `DL_SECRET` | Khóa mã hóa thông tin nhạy cảm |
| `DL_VERSION` | `latest`, hoặc ghim phiên bản như `0.1` / `0.1.0` |
| `DL_BACKUP_KEEP` | Số bản sao lưu hằng ngày giữ lại (mặc định 14) |

Sửa xong chạy `docker compose up -d` để áp dụng.

## Việc thường làm

```bash
cd /opt/delivery-holoai
docker compose ps                         # trạng thái
docker compose logs -f app                # nhật ký
docker compose pull && docker compose up -d   # cập nhật bản mới
./backup-now.sh                           # sao lưu ngay
```

Chạy lại `sudo bash install.sh` cũng là cập nhật: giữ nguyên `.env` và dữ liệu.

## Sao lưu và khôi phục

- Tự sao lưu **mỗi ngày** vào `backup/` (tên file kết thúc bằng `-YYYYMMDD-HHMMSS-hang-ngay.db`), giữ 14 bản.
- Tự sao lưu **trước khi nâng cấp** cấu trúc dữ liệu (`…-truoc-nang-cap.db`); sao lưu ngay bằng `./backup-now.sh` (`…-thu-cong.db`).
- Nên chép thư mục `backup/` sang nơi khác (rclone lên dịch vụ lưu trữ đám mây), kèm `DL_SECRET`.

Khôi phục (chọn bản cần khôi phục trong `backup/`, ví dụ bản sao lưu hằng ngày gần nhất):

```bash
cd /opt/delivery-holoai
docker compose stop app
DB=$(ls data/*.db)                        # file cơ sở dữ liệu đang dùng
BAN=$(ls -t backup/*-hang-ngay.db | head -1)
mv "$DB" "$DB.hong"
rm -f "$DB-wal" "$DB-shm"
cp "$BAN" "$DB"
chown 1000:1000 "$DB"
docker compose start app
```

## Tự build ảnh thay vì kéo từ GHCR

```bash
git clone https://github.com/sondv18/holo_delivery.git && cd holo_delivery
docker build -t delivery-holoai .
```

Rồi đặt `DL_IMAGE=delivery-holoai` và `DL_VERSION=latest` trong `.env`.

## Bảo mật đã có sẵn

- Ứng dụng không mở cổng ra ngoài; chỉ Caddy (HTTPS) truy cập được.
- Chỉ nhận đúng tên miền khai báo (chống DNS rebinding); cookie chỉ gửi qua HTTPS.
- Cần mã khởi tạo để tạo tài khoản chủ đầu tiên.
- Thông tin nhạy cảm mã hóa AES-256-GCM, không trả về trình duyệt.
- Tiến trình chạy bằng người dùng thường (`node`), không phải root.

## Quên mật khẩu chủ hoặc quản trị

Trên máy chủ, vào thư mục cài đặt rồi chạy:

```bash
docker compose exec app node server/main.cjs reset-password
```

Lệnh in ra mật khẩu tạm. Đăng nhập bằng mật khẩu này rồi đổi ngay. Có nhiều tài khoản thì thêm tên đăng nhập ở cuối lệnh. Dữ liệu giữ nguyên.
