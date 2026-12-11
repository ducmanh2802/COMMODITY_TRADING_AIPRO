# Học viện Hàng hoá — lộ trình học phái sinh hàng hoá

> Tài liệu giáo dục, **không phải tư vấn đầu tư**. Nội dung đầy đủ (bài học, ví dụ số, câu hỏi trắc nghiệm, nguồn) nằm trong code tại `src/components/views/learn/curriculum/level1.ts` đến `level7.ts`; thuật ngữ ở `glossary.ts` (~70 mục, thêm 22 thuật ngữ cho các bài mới); phép tính ở `learnMath.ts` (có test). Trong ứng dụng: module **Học** (tiến độ, điểm quiz và checklist lưu trong `localStorage`).
>
> Quy tắc chính xác: không bịa số liệu, phí, quy định. Đặc tả hợp đồng (khối lượng, tick, giá trị tick) lấy từ Instrument Master (`server/data/instruments.ts`, `/api/instruments`), chỉ mã `VERIFIED` mới dùng để tính. Mục nào chưa chắc đều ghi **"cần kiểm tra lại với MXV/công ty môi giới"** (https://mxv.com.vn).

Mỗi bài có: mục tiêu, nội dung ngắn, ví dụ số (tính bằng `learnMath`) hoặc ví dụ chữ, hộp "Ghi nhớ", 3–5 câu trắc nghiệm có giải thích, nguồn (cmegroup.com, theice.com, mxv.com.vn, cftc.gov, usda.gov, eia.gov), liên kết sang module của ứng dụng.

## Cấu trúc: 8 cấp, 58 bài

Kế hoạch khoá học nằm ở `COURSE_PLAN` trong `src/components/views/learn/curriculum/structure.ts`. Các bài trùng nội dung được gộp: nội dung bài phụ hiện thành mục **"Kiến thức chuyên sâu"** (thu gọn được) trong bài chính. ID bài/cấp cũ vẫn dùng được qua `LESSON_ALIASES` và `LEVEL_ALIASES` (`l9`, `l10` → `l7`), tiến độ đã lưu được chuyển sang ID mới.

| Cấp | Tên | Số bài |
|---|---|---|
| 1 | Nền tảng | 7 |
| 2 | Thị trường Việt Nam (MXV) | 9 |
| 3 | Từng nhóm hàng | 6 |
| 4 | Phân tích | 10 |
| 5 | Đọc biểu đồ: Lý thuyết Dow, Price Action, Khối lượng | 4 |
| 6 | Quản trị rủi ro, phòng hộ và tâm lý | 8 |
| 7 | Quy trình phân tích một mã trong ứng dụng | 4 |
| 8 | Trading thực hành | 10 |

Nội dung chính từng cấp:
1. **Nền tảng**: hàng hoá, giao ngay/futures, đặc tả hợp đồng, ký quỹ, lãi lỗ, đáo hạn và roll, nhà phòng hộ và đầu cơ.
2. **Thị trường Việt Nam (MXV)**: MXV và môi giới, giờ giao dịch, USD/VND và phí, mở tài khoản, pháp lý (NĐ 302/2026/NĐ-CP, hiệu lực 15/09/2026, chấm dứt hiệu lực NĐ 158/2006 và 51/2018 theo Điều 40 — đối chiếu LuatVietnam 20/11/2026; bản gốc chinhphu.vn chưa đối chiếu), biên độ và trượt giá, margin call, nguồn dữ liệu, hợp đồng liên tục và roll.
3. **Từng nhóm hàng**: ngô/lúa mì, đậu tương, cà phê, mềm (đường, ca cao, bông, cao su), kim loại, năng lượng.
4. **Phân tích**: cơ bản, báo cáo USDA, EIA hàng tuần, DXY và Fed, FX/VND, kỹ thuật, cấu trúc kỳ hạn và calendar spread, spread liên thị trường, COT, mùa vụ và tương quan.
5. **Đọc biểu đồ**: Dow, Price Action, khối lượng và hợp đồng mở, kết hợp. Công cụ quan sát để học, không phải tín hiệu.
6. **Rủi ro, phòng hộ, tâm lý**: khối lượng vị thế, cắt lỗ, nhật ký, sai lầm và bẫy tâm lý, ai hưởng lợi, basis và phòng hộ, ba ca nghiên cứu (WTI giá âm, niken LME, ca cao 2023–2024), lừa đảo.
7. **Quy trình phân tích một mã**: nhãn dữ liệu, chỉ báo, đọc thẻ "Xu hướng & triển vọng", quy trình 7 bước kèm ví dụ ngô (ZC).
8. **Trading thực hành**: sống bằng giao dịch (kỳ vọng thực tế), lướt sóng và setup, đa khung thời gian, kỳ vọng toán học và backtest, kế hoạch, tài khoản, ví dụ ngô và robusta, các con đường, lộ trình và checklist trước khi dùng tiền thật.

Lưu ý id nội bộ khác số cấp hiển thị: cấp 5 là `l8`, cấp 6 là `l5`, cấp 7 là `l6`, cấp 8 là `l7`. Khi sửa bài, tìm theo id bài (ví dụ `l5-sizing`).

### Kiểm thử khung bằng công cụ backtest (liên quan cấp 8)
Chiến lược gần nhất: **EMA Pullback Continuation** (EMA 9/20/50, RSI 14, ATR 14, stop ~1,25×ATR14). Tham số do engine cố định, giao diện chưa có preset; chỉ chỉnh được mã, chiến lược, khung thời gian, vốn, số hợp đồng cố định/lệnh, phí/hợp đồng, trượt giá (tick) và chu kỳ roll. Không kiểm thử được trực tiếp quy tắc rủi ro % vốn. Dữ liệu Yahoo ~10 năm là chuỗi front-month liên tục, **không điều chỉnh roll**, nguồn không chính thức: có roll gap. Đọc kết quả: lợi nhuận ròng, max drawdown, tỷ lệ thắng, profit factor, số lệnh, phí/trượt giá. Cờ đỏ: quá ít lệnh, một lệnh quyết định kết quả, overfitting, kết quả chỉ tốt khi phí = 0.

## Quy ước viết bài
Mọi con số tự đặt trong bài phải gắn nhãn "Ví dụ minh họa"; số thật phải có nguồn. Chuỗi i18n của bài/công cụ nằm trong một dict riêng theo tính năng (`dictNoDuplicates.test.ts` kiểm tra khóa trùng).

## Công cụ tính (learnMath)
`tickPnl`, `marginLeverage`, `positionSize`, `contractValue`, `rollCost`, `marginCallDistance`, `convertCurrency`, `swingPlan`, `rMultiple`, `classifyCurve`.

## Các mục "cần kiểm tra lại với MXV/công ty môi giới"
Danh mục và quy cách hợp đồng hiện hành; danh sách thành viên; giờ giao dịch từng mã; phí, hệ số ký quỹ, tỷ giá áp dụng; thủ tục mở tài khoản; ngày FND/LTD và ngày "chỉ đóng vị thế"; chi tiết NĐ 302/2026 áp dụng cho MXV; bảo vệ tài sản khách hàng; hợp đồng cao su.
