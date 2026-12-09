# Hướng dẫn nguồn dữ liệu MIỄN PHÍ (cho người mới, chưa có tài khoản môi giới)

Cập nhật: 2026-12-09. Đối chiếu với tài liệu chính thức của từng nhà cung cấp. Giới hạn miễn phí có thể đổi, hãy kiểm tra lại trang đăng ký.

Nguyên tắc của app: không có khóa (key) thì ô dữ liệu hiển thị "Chưa có dữ liệu", không bao giờ bịa số. Khóa chỉ đặt trong file `.env` ở máy chủ (xem tên biến ở `.env.example`), không đưa lên trình duyệt, không commit.

## Sự thật cần biết trước

- Không có nguồn miễn phí nào cho giá hợp đồng tương lai (futures) thời gian thực. Gói miễn phí hoặc là giá tham chiếu (spot, bình quân tháng), hoặc là dữ liệu cuối ngày.
- Twelve Data gói Basic KHÔNG gồm dữ liệu thị trường hàng hóa/futures (chỉ có danh mục tham chiếu). Chỉ thử kim loại quý (XAU/USD, XAG/USD, XPT/USD) vì có thể được tính như cặp ngoại hối. Các mã như KC, SB, ZS, CL thường sẽ báo lỗi gói; app sẽ tạm nghỉ 5 phút trước khi thử lại mã đó.
- Alpha Vantage chỉ có dữ liệu NGÀY cho WTI, Brent, Khí tự nhiên. Đồng, lúa mì, ngô, bông, đường, cà phê chỉ có THÁNG/QUÝ/NĂM nên app không lưu thành nến ngày (đã sửa lỗi này).

## Bảng từng nguồn

| Nguồn | Cho gì trong app | Giới hạn miễn phí | Đăng ký (URL chính thức) | Biến môi trường |
|---|---|---|---|---|
| FRED (St. Louis Fed) | Brent giao ngay hằng ngày (EIA qua FRED), giá bình quân tháng cà phê Robusta, bông, cao su, quặng sắt (IMF qua FRED), DXY, lãi suất Fed, lợi suất 10Y, CPI. Brent/IMF chạy được KHÔNG cần khóa (CSV công khai); khóa chỉ cần cho chuỗi vĩ mô qua API | Khóa miễn phí; trang tài liệu không nêu hạn mức, dùng vừa phải | https://fredaccount.stlouisfed.org/apikeys | `FRED_API_KEY` (tùy chọn) |
| EIA Open Data v2 | Giá giao ngay WTI và Brent hằng ngày, giá khí Henry Hub kỳ hạn 1, tồn kho dầu thô tuần, tồn kho khí Lower 48 tuần, sản lượng ethanol tuần. Chính thức, trễ vài ngày | Khóa miễn phí; có giới hạn theo giây và theo giờ (tài liệu không nêu số), vượt thì khóa bị tạm ngưng rồi tự mở lại | https://www.eia.gov/opendata/register.php | `EIA_API_KEY` |
| USDA NASS QuickStats | Sản lượng nông sản Mỹ hằng năm (đậu tương, ngô, lúa mì, bông, gạo) | Khóa miễn phí; mỗi lần gọi tối đa 50.000 dòng; không nêu hạn mức khác, bị chặn nếu lạm dụng | https://quickstats.nass.usda.gov/api (nút "Request API Key") | `USDA_API_KEY` |
| USDA FAS Export Sales | Lượng xuất khẩu hằng tuần của ngô, đậu tương, lúa mì Mỹ | Khóa api.data.gov miễn phí (gửi qua header `API_KEY`) | https://api.data.gov/signup/ | `FAS_API_KEY` |
| Alpha Vantage | Giá ngày WTI, Brent, khí tự nhiên (số chuẩn EIA, mở=cao=thấp=đóng, không có khối lượng); tỷ giá USD/VND | 25 yêu cầu mỗi ngày | https://www.alphavantage.co/support/#api-key | `ALPHAVANTAGE_API_KEY` |
| Twelve Data | Kim loại quý XAU/XAG/XPT (có thể), tỷ giá USD/VND | Basic: 8 yêu cầu mỗi phút, 800 mỗi ngày; không gồm futures hàng hóa | https://twelvedata.com/register | `TWELVEDATA_API_KEY` |
| Financial Modeling Prep | Báo giá và nến ngày hàng hóa (GCUSD, CLUSD, KCUSX...) | Gói miễn phí khoảng 250 yêu cầu mỗi ngày; một số endpoint chỉ trả phí (app báo "Premium endpoint" rõ ràng). Cần thử bằng khóa thật | https://site.financialmodelingprep.com/ (mục Developer / đăng ký) | `FMP_API_KEY` |

Ghi chú: Commodities-API không nằm trong danh sách ưu tiên vì gói miễn phí rất nhỏ; dùng khi bạn đã có khóa.

## Thứ tự khuyến nghị cho người mới (không tài khoản môi giới)

1. FRED: không cần khóa, có ngay Brent hằng ngày và bình quân tháng cà phê, bông, cao su, quặng sắt. Nhãn "Giá tham chiếu", không phải giá futures.
2. EIA: khóa miễn phí, dữ liệu chính thức cho dầu và khí (giá giao ngay và tồn kho).
3. USDA QuickStats và FAS: hai khóa miễn phí, cho bối cảnh cung cầu nông sản.
4. Alpha Vantage: chỉ khi cần thêm WTI/Brent/khí ngày và USD/VND (nhớ chỉ 25 lượt mỗi ngày).
5. FMP: thử một mã trước; nếu trả phí thì bỏ qua.
6. Twelve Data: chỉ cho vàng, bạc, bạch kim và USD/VND.
7. Yahoo (không chính thức, `YAHOO_ENABLED=true`): chỉ để xem tham khảo, luôn gắn nhãn "Không chính thức" và trễ; không dùng làm căn cứ giao dịch.

## Cách app hiển thị nguồn và độ trễ

- Mỗi giá có `source` (ví dụ `FMP:GCUSD`, `FRED_MACRO:DCOILBRENTEU`), `timestamp` (giờ của nguồn) và `retrievedAt` (giờ app lấy). Hai mốc này hiện trong khối "Xem giải thích" của trang công cụ.
- Huy hiệu trạng thái: Đang cập nhật / Trễ ~N phút / Lịch sử / Cũ / Không có dữ liệu. Giá tham chiếu (spot, bình quân tháng) có nhãn riêng "Giá tham chiếu".
- Nguồn không chính thức có thẻ "Không chính thức" thứ hai. Nguồn API trả phí/freemium được gắn `LICENSED_VENDOR` (không hiện thẻ cảnh báo vì có điều khoản sử dụng rõ ràng).
- Tiết kiệm lượt gọi: báo giá thành công được giữ 60 giây; nguồn lỗi hoặc hết hạn mức bị tạm nghỉ 5 phút cho từng mã; nút "Sync Feeds" xóa tạm nghỉ và chỉ gọi tối đa 4 mã Twelve Data, 5 mã FMP, 2 mã Alpha Vantage mỗi lần.

## Tự động đồng bộ (không cần bấm "Sync Feeds")

Máy chủ tự gọi từng nguồn theo lịch riêng, có độ lệch ngẫu nhiên (jitter), không chạy chồng, và lùi dần khi lỗi (5 phút, gấp đôi mỗi lần, tối đa 2 giờ). Chỉ nguồn đã có khóa mới chạy (Yahoo cần `YAHOO_ENABLED=true`). Lỗi chỉ được ghi lại trạng thái, không bao giờ tạo số liệu giả.

| Nguồn | Chu kỳ mặc định | Tối đa lần chạy/24 giờ | Ghi chú hạn mức |
| --- | --- | --- | --- |
| Yahoo (không chính thức) | 30 phút | 60 | dùng bộ giới hạn sẵn có của Yahoo |
| Twelve Data | 60 phút | 24 | gói miễn phí tối đa 8 credit/phút |
| Alpha Vantage | 8 giờ | 3 | mỗi lần tối đa 3 lệnh gọi, hạn mức 25/ngày |
| EIA | 12 giờ | 4 | |
| USDA | 12 giờ | 4 | |

FRED (CSV công khai), COT, WASDE, tỷ giá vẫn do bộ lập lịch `SCHEDULER_ENABLED` xử lý theo chu kỳ riêng.

- `AUTO_SYNC_ENABLED=false` tắt hẳn (mặc định bật; luôn tắt khi chạy test và Playwright).
- `AUTO_SYNC_INTERVALS="YAHOO=15,TWELVE_DATA=90"` đổi chu kỳ theo phút (tối thiểu 1). Mã: YAHOO, TWELVE_DATA, ALPHA_VANTAGE, EIA, USDA. Giới hạn số lần/24 giờ vẫn áp dụng.
- Trạng thái: `GET /api/providers/health` có thêm `lastAutoSyncAt`, `nextAutoSyncAt`, `lastResult` cho từng nguồn (rỗng nếu nguồn không có lịch tự động). Trạng thái nằm trong bộ nhớ, mất khi khởi động lại; dữ liệu đã đồng bộ thì vẫn lưu như cũ.
- Khi bật, tác vụ Yahoo 30 phút thay thế việc đồng bộ lịch sử Yahoo 12 giờ cũ của bộ lập lịch.

## Nguồn không cần khóa đã cân nhắc

- Stooq (CSV): không triển khai. Chưa xác minh được điều khoản cho phép tải tự động; có báo cáo về hạn mức ngày rất thấp và yêu cầu khóa/CAPTCHA; dữ liệu có thể thuộc điều khoản của sàn gốc. Chỉ dùng thủ công, không tự động hóa.
- World Bank Pink Sheet (bình quân tháng): không đáng làm, vì FRED đã cung cấp cùng nhóm số liệu IMF hằng tháng qua đường dẫn ổn định hơn (tệp Excel của World Bank có đường dẫn đổi theo từng kỳ).
- CFTC COT: app đã dùng.

Các số liệu "Ví dụ minh họa" trong bài học không phải dữ liệu thật.
