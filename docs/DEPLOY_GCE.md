# Chạy server miễn phí trên Google Cloud e2-micro

Bản trên Vercel chỉ có giao diện. Phần server (`/api/...`, dữ liệu `data/market.db`, tự đồng bộ) cần một máy chạy liên tục. Hướng dẫn này dùng máy ảo e2-micro trong gói miễn phí của Google Cloud.

> Gói miễn phí (theo trang Google Cloud Free Tier, kiểm tra lại trước khi tạo): 1 máy e2-micro/tháng ở **us-west1, us-central1 hoặc us-east1**, 30 GB ổ **Standard persistent disk**, 1 GB dữ liệu ra ngoài/tháng. Chọn sai vùng hoặc sai loại ổ sẽ bị tính tiền.

## 1. Tạo tài khoản và đặt cảnh báo chi phí

1. Vào https://console.cloud.google.com, đăng nhập Gmail, thêm thẻ để xác minh.
2. Vào **Billing → Budgets & alerts → Create budget**, đặt mức **$1**, bật email cảnh báo. Có phát sinh tiền là biết ngay.

## 2. Tạo máy ảo

Vào **Compute Engine → VM instances → Create instance** (lần đầu phải bấm Enable API):

| Mục | Chọn |
|---|---|
| Name | `commodity` |
| Region | `us-west1` (Oregon) hoặc `us-central1` hoặc `us-east1` |
| Machine type | **e2-micro** |
| Boot disk | Debian GNU/Linux 12, loại **Standard persistent disk**, 30 GB |
| Firewall | Tick **Allow HTTP traffic** và **Allow HTTPS traffic** |

Bấm **Create**. Chờ có **External IP** (vd `34.82.10.20`).

Nên giữ IP cố định: **VPC network → IP addresses**, dòng IP của máy, bấm **Promote to static**. (Đọc kỹ giá IP tĩnh trong trang Pricing; IP tĩnh không gắn vào máy đang chạy sẽ bị tính tiền.)

## 3. Cài app (1 lệnh)

Ở danh sách VM, bấm nút **SSH** của máy `commodity`. Trong cửa sổ đen, dán:

```bash
curl -fsSL https://raw.githubusercontent.com/ducmanh2802/COMMODITY_TRADING_AIPRO/main/deploy/gce/setup.sh | sudo bash
```

Chờ 10–15 phút. Cuối cùng sẽ in ra địa chỉ dạng `https://34-82-10-20.sslip.io`.

## 4. Thêm API key

Không dán key vào chat hay commit lên GitHub.

1. Trong cửa sổ SSH, bấm biểu tượng bánh răng / **Upload file**, chọn file `.env` trên máy tính (thư mục `COMMODITY_TRADING_AIPRO`).
2. Chạy:

```bash
sudo mv ~/.env /opt/commodity/.env
sudo chown commodity:commodity /opt/commodity/.env
sudo chmod 600 /opt/commodity/.env
sudo systemctl restart commodity
```

3. Mở `https://<ip-dạng-gạch>.sslip.io` để kiểm tra. App đầy đủ cũng chạy luôn ở địa chỉ này.

## 5. Nối với Vercel

Gửi địa chỉ `https://....sslip.io` cho Claude để thêm vào `vercel.json`:

```json
{ "source": "/api/:path*", "destination": "https://34-82-10-20.sslip.io/api/:path*" }
```

## Cập nhật code mới

```bash
sudo bash /opt/commodity/deploy/gce/update.sh
```

## Xem log / xử lý sự cố

```bash
sudo systemctl status commodity          # đang chạy?
sudo journalctl -u commodity -n 100      # log app
sudo journalctl -u caddy -n 50           # log HTTPS
```

## Lưu ý

- Máy chỉ có 1 GB RAM; script đã thêm 2 GB swap.
- Nút "Đồng bộ" trên giao diện không chạy từ xa (endpoint chỉ cho admin). Server tự đồng bộ theo lịch (`AUTO_SYNC_ENABLED`, mặc định bật).
- 1 GB dữ liệu ra ngoài/tháng đủ cho một người dùng; nhiều người dùng có thể vượt và bị tính tiền.
- Dữ liệu nằm ở `/opt/commodity/data/market.db` trên ổ của máy ảo; xoá máy là mất dữ liệu.
