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
| `ADMIN_API_TOKEN` | Các thao tác quản trị từ xa (mặc định bị chặn) |

Sau khi thêm key, bấm **Redeploy**.

## Giới hạn so với chạy trên máy

- Không có: thông báo đẩy theo lịch, sao lưu DB, nút "Đồng bộ" (cần quyền admin), dữ liệu nhập tay (mất khi khởi động lại).
- Yahoo là nguồn không chính thức; nếu Yahoo chặn máy chủ Vercel, giá sẽ trống — khi đó dùng bản chạy trên máy hoặc Google Cloud (`docs/DEPLOY_GCE.md`).

## Thử trên máy

```bash
node scripts/vercel-build.mjs   # tạo .vercel/output (đã được .gitignore)
```
