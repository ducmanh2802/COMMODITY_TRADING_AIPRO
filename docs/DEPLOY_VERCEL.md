# Chạy cả giao diện và server trên Vercel (miễn phí)

`vercel.json` gọi `node scripts/vercel-build.mjs` (Build Output API v3):

- Giao diện: `vite build` → `.vercel/output/static`.
- Server: toàn bộ Express API được đóng gói thành 1 Node function (`server/vercel/handler.ts` → `.vercel/output/functions/api.func`, Node 24, tối đa 60 giây/lần gọi). Mọi đường dẫn `/api/*` đi vào function này.

## Cách dữ liệu được cập nhật

- SQLite nằm ở `/tmp` của Vercel nên **mất khi function khởi động lại** (cold start). Khi đó server tự lấy lại dữ liệu từ nguồn miễn phí.
- Không có hẹn giờ chạy nền. Khi có người mở trang, server kiểm tra: nếu dữ liệu Yahoo cũ hơn 15 phút thì lấy lại (lần đầu sau khi khởi động mất khoảng 30–40 giây, các lần sau nhanh).
- FRED (CSV công khai) và EIA/USDA (nếu có key) được lấy nền tối đa 6 giờ/lần.
- Twelve Data và Alpha Vantage **không** được gọi trên Vercel (mỗi lần khởi động lại sẽ tốn lượt miễn phí ít ỏi).

## Thêm key (tuỳ chọn)

Vercel → Project → Settings → Environment Variables. Chỉ cần nếu muốn dùng thêm:

| Biến | Dùng cho |
|---|---|
| `GEMINI_API_KEY` / `OPENROUTER_API_KEY` | AI phân tích |
| `EIA_API_KEY`, `USDA_API_KEY` | Tồn kho năng lượng, sản lượng nông sản |
| `YAHOO_ENABLED` | Đặt `true` để bật nguồn Yahoo và nạp lịch sử khi khởi động nguội |
| `SERVERLESS_HISTORY_SEED`, `SERVERLESS_SEED_SYMBOLS` | Tắt (`false`) hoặc đổi danh sách mã nạp lịch sử |
| `ADMIN_API_TOKEN` | Các thao tác quản trị từ xa (mặc định bị chặn, trả 403) |

Sau khi thêm key, bấm **Redeploy**.

## Bản web khác gì bản chạy trên máy

**Tính năng bị ẩn.** Vì SQLite nằm ở `/tmp` (tạm thời), bản web ẩn các tính năng cần lưu dữ liệu lâu dài, để người dùng không nhập dữ liệu rồi mất:
- Cuộc đua Giao dịch thử (contest).
- Thông báo (Telegram, Web Push, email).
- Form nhập tay: nhập CSV, nhập giá trong nước, bản ghi cơ bản (fundamental).

Giao diện đọc cờ `capabilities.persistentStorage` từ `/api/status` (false khi chạy trên Vercel). Các route `/api/contest` và `/api/notify` trả `503` với mã `unavailable_on_web`. Có test e2e kiểm tra việc ẩn này.

**Route quản trị.** Không đặt `ADMIN_API_TOKEN` thì các route admin (nhập dữ liệu, xoá dataset, đồng bộ COT, sao lưu) bị chặn với `403` (chỉ cho phép loopback, mà trên Vercel không có loopback).

**SSE đổi thành polling.** `/api/fundamental/stream` trả `204` trên Vercel (function không giữ kết nối mở được); `204` báo `EventSource` không tự kết nối lại, nên giao diện chuyển sang gọi định kỳ (polling) để lấy tin mới.

**Nạp lịch sử khi khởi động nguội (cold start).** Do `/tmp` mất khi khởi động lại, server nạp nền dữ liệu nến ngày cho các mã mặc định để biểu đồ không trống:
- Chỉ chạy khi `YAHOO_ENABLED=true` (bắt buộc); tắt bằng `SERVERLESS_HISTORY_SEED=false`.
- `SERVERLESS_SEED_SYMBOLS=ZS,ZC,...` ghi đè danh sách mã nạp.
- Trong lúc nạp, lần làm mới Yahoo theo yêu cầu được hoãn.
- Trạng thái nạp có trong `/api/status` (trường `historySeed`: `seeding`, `status`, `pending`, `seeded`, `failed`).

**Độ tươi dữ liệu.** `/api/status` báo độ tươi theo nhịp riêng của từng chuỗi. Giá ngũ cốc CBOT (ZC, ZS, ZW, ZM, ZL, ZR) tính tuổi theo số phút phiên CME đang mở, nên nghỉ giữa phiên, ban đêm, cuối tuần, ngày lễ không bị coi là cũ: ≤ 40 phút mở cửa là `DELAYED`, ngoài giờ giao dịch là `HISTORICAL`.

## Giới hạn so với chạy trên máy

- Không có: thông báo đẩy theo lịch, sao lưu DB, nút "Đồng bộ" (cần quyền admin), dữ liệu nhập tay (mất khi khởi động lại). Chi tiết ở mục "Bản web khác gì bản chạy trên máy" bên dưới.
- Yahoo là nguồn không chính thức; nếu Yahoo chặn máy chủ Vercel, giá sẽ trống — khi đó dùng bản chạy trên máy hoặc Google Cloud (`docs/DEPLOY_GCE.md`).

## Thử trên máy

```bash
node scripts/vercel-build.mjs   # tạo .vercel/output (đã được .gitignore)
```
