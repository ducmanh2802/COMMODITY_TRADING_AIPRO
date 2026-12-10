export const vi = {
  'adv.insight.title': 'Thông tin phân tích từ số liệu',
  'adv.insight.cautionLabel': 'Lưu ý cần xem:',
  'adv.guide.badge': 'Công cụ này dùng làm gì?',

  'adv.guide.term-structure.title': 'Cấu trúc kỳ hạn — Đọc đường cong giá các tháng giao hàng',
  'adv.guide.term-structure.purpose':
    'So sánh giá giữa hợp đồng đáo hạn gần và các tháng xa hơn để biết thị trường đang thừa hay thiếu hàng ngắn hạn (Contango hay Backwardation) và ước lượng chi phí/lợi suất khi giữ vị thế qua kỳ chuyển tháng (roll).',
  'adv.guide.term-structure.when':
    'Dùng trước khi giữ lệnh nhiều tuần/tháng hoặc khi hợp đồng sắp đến hạn giao dịch cuối (LTD).',

  'adv.guide.explorer.title': 'Thông số hợp đồng — Tra cứu kích thước, bước giá & hạn giao dịch',
  'adv.guide.explorer.purpose':
    'Xem một hợp đồng đại diện cho bao nhiêu tấn/giạ hàng hoá, mỗi 1 bước giá (tick) tương đương bao nhiêu USD, mã liên thông MXV và lịch ngày đáo hạn chuẩn.',
  'adv.guide.explorer.when':
    'Luôn kiểm tra trước khi tính khối lượng vào lệnh để không đánh quá cỡ vốn thực tế.',

  'adv.guide.analysis.title': 'Phân tích dữ liệu lịch sử — Đo biến động, tương quan, mùa vụ & sụt giảm',
  'adv.guide.analysis.purpose':
    'Biến chuỗi giá nến đã nạp thành các thước đo rủi ro cụ thể: biên độ dao động/ngày, hai mã có đi cùng chiều để tránh gộp rủi ro không, tháng nào hay tăng/giảm theo mùa, và mức sụt giảm sâu nhất lịch sử.',
  'adv.guide.analysis.when':
    'Dùng khi xây dựng danh mục nhiều mã hoặc cân chỉnh khoảng dừng lỗ phù hợp độ giật của hàng hoá.',

  'adv.guide.scanner.title': 'Bộ quét toàn thị trường — Sàng lọc nhanh các mã đạt tiêu chí kỹ thuật',
  'adv.guide.scanner.purpose':
    'Chạy các bộ quy tắc định lượng trên toàn bộ danh sách hàng hoá để lọc ra những mã đang có điểm cấu trúc và tỷ lệ Lợi nhuận/Rủi ro (R:R) vượt ngưỡng bạn chọn.',
  'adv.guide.scanner.when':
    'Dùng đầu phiên để thu hẹp danh sách hàng chục mã xuống còn vài mã đáng mở biểu đồ xem kỹ.',

  'adv.guide.signals.title': 'Tín hiệu theo quy tắc — Đối chiếu các mô hình trên từng mã cụ thể',
  'adv.guide.signals.purpose':
    'Đánh giá cùng lúc nhiều chiến lược cố định (xu hướng, bứt phá, hồi quy…) trên mã bạn đang chọn, chỉ ra điểm vào tham chiếu, mức cắt lỗ, vùng chốt lời và điều kiện làm mất hiệu lực mô hình.',
  'adv.guide.signals.when':
    'Dùng để kiểm chứng xem nhiều phương pháp có đang đồng thuận một hướng hay đang trái chiều nhau.',

  'adv.guide.technical.title': 'Phân tích kỹ thuật — Giải mã chỉ báo xu hướng, động lượng & vùng giá',
  'adv.guide.technical.purpose':
    'Tính toán đầy đủ các đường trung bình (EMA/SMA), RSI, MACD, ADX, ATR%, Pivot và Hỗ trợ/Kháng cự rồi tổng hợp thành nhận định dễ đọc về xu hướng, sức mạnh và độ biến động hiện tại.',
  'adv.guide.technical.when':
    'Dùng khi cần đọc cấu trúc giá khách quan và xác định các mốc giá quan trọng (hỗ trợ/kháng cự/mất xu hướng).',

  'adv.guide.backtest.title': 'Kiểm thử chiến lược — Thử nghiệm quy tắc trên dữ liệu quá khứ',
  'adv.guide.backtest.purpose':
    'Mô phỏng xem nếu áp dụng một chiến lược cố định trong quá khứ (đã tính phí và trượt giá) thì lãi/lỗ ròng, tỷ lệ thắng, kỳ vọng và mức sụt giảm vốn tối đa (Max Drawdown) ra sao.',
  'adv.guide.backtest.when':
    'Dùng để loại bỏ các ý tưởng thua lỗ trên lịch sử trước khi tập trên tài khoản giả lập hoặc tiền thật.',

  // Market Trend Breadth & Consensus UI
  'trend.breadth.title': 'Phân bổ xu hướng thị trường',
  'trend.breadth.basis': 'Dựa trên MA50/200 (ưu tiên) hoặc biến động 1M khi thiếu nến D1',
  'trend.breadth.up': '{n} Tăng',
  'trend.breadth.flat': '{n} Đi ngang',
  'trend.breadth.down': '{n} Giảm',
  'trend.breadth.unavailable': '{n} thiếu nến',
  'trend.breadth.sectorTitle': 'Xu hướng theo nhóm ngành',
  'trend.breadth.leadersUp': 'Xu hướng Tăng rõ nét nhất',
  'trend.breadth.leadersDown': 'Xu hướng Giảm rõ nét nhất',
  'trend.breadth.clarity': 'Độ rõ {score}/100',
  'trend.breadth.bias.BULLISH': 'Nghiêng Tăng',
  'trend.breadth.bias.BEARISH': 'Nghiêng Giảm',
  'trend.breadth.bias.MIXED': 'Phân hoá',
  'trend.breadth.bias.UNAVAILABLE': 'Thiếu dữ liệu',

  'trend.consensus.title': 'Phân tích chuẩn xu hướng đa khung (MTF)',
  'trend.consensus.clarity': 'Độ rõ xu hướng',
  'trend.consensus.aligned': '{a}/{b} khung đồng thuận',
  'trend.consensus.conflict': 'Lưu ý: Khung Tuần & Ngày đang lệch pha',
  'trend.consensus.tf.MONTHLY': 'Tháng (MN)',
  'trend.consensus.tf.WEEKLY': 'Tuần (W1)',
  'trend.consensus.tf.DAILY': 'Ngày (D1)',
  'trend.consensus.tf.H4': '4 Giờ (H4)',
  'trend.consensus.dir.up': 'Tăng',
  'trend.consensus.dir.down': 'Giảm',
  'trend.consensus.dir.flat': 'Đi ngang',
  'trend.consensus.dir.unavailable': 'Chưa đủ nến',
  'trend.consensus.levelsTitle': 'Các mốc giá cấu trúc quan trọng',
  'trend.consensus.support': 'Hỗ trợ gần',
  'trend.consensus.resistance': 'Kháng cự gần',
  'trend.consensus.invBull': 'Mất xu hướng tăng nếu thủng',
  'trend.consensus.invBear': 'Phá vỡ xu hướng giảm nếu vượt',
  'trend.consensus.disclaimer': 'Phân tích kỹ thuật định lượng dựa trên nến lịch sử & cấu trúc đa khung — chỉ phục vụ nghiên cứu, không phải khuyến nghị giao dịch.',
  'trend.chart.maOverlays': 'Đường xu hướng MA:',
  'trend.chart.presetTitle': 'Bộ xu hướng chuẩn (EMA 20 / 50 / 200)',
  'trend.ta.readyHint': 'Chưa có nến lịch sử cho mã này. Chọn nhanh các mã đã có dữ liệu nến D1 sẵn sàng:',
  'trend.ta.mtfTitle': 'Đối chiếu xu hướng khung lớn (Tuần / Tháng)',

  // Market-wide MTF Matrix, Chart S/R levels, Today & Scanner alignment
  'sc.tab.summary': 'Bảng tổng hợp',
  'sc.tab.mtfMatrix': 'Ma trận Đa khung (MTF)',
  'mtf.matrix.title': 'Ma trận xu hướng đa khung (MN · W1 · D1 · H4)',
  'mtf.matrix.subtitle': 'Đối chiếu hướng xu hướng đồng bộ từ khung Tháng đến 4 Giờ để phân biệt xu hướng đồng thuận với nhịp điều chỉnh.',
  'mtf.matrix.filter.ALL': 'Tất cả',
  'mtf.matrix.filter.ALIGNED_UP': 'Đồng thuận Tăng',
  'mtf.matrix.filter.PULLBACK_UP': 'Điều chỉnh trong Tăng',
  'mtf.matrix.filter.RELIEF_DOWN': 'Hồi trong Giảm',
  'mtf.matrix.filter.ALIGNED_DOWN': 'Đồng thuận Giảm',
  'mtf.matrix.filter.SIDEWAYS': 'Đi ngang / Tích luỹ',
  'mtf.matrix.col.instrument': 'Hàng hoá',
  'mtf.matrix.col.regime': 'Trạng thái chuẩn',
  'mtf.matrix.col.clarity': 'Độ rõ',
  'mtf.matrix.col.pct10y': 'Vị thế 10Y',
  'mtf.matrix.col.returns': '1W / 1M',
  'mtf.matrix.empty': 'Không có mã hàng hoá nào khớp bộ lọc MTF hiện tại.',
  'mtf.matrix.reset': 'Xoá bộ lọc MTF',
  'mtf.matrix.error': 'Không tải được ma trận đa khung: {msg}',
  'trend.chart.srToggle': 'Mốc S/R & Vô hiệu hoá',
  'trend.chart.srShort': 'Mốc S/R',
  'trend.chart.stripEmpty': 'Chưa đủ nến để xác định đồng thuận kỹ thuật trên khung này.',
  'trend.today.breadthLabel': 'Xu hướng thị trường',
  'trend.scanner.dirFilter': 'Chiều tín hiệu',
  'trend.scanner.dirAll': 'Tất cả chiều',
  'trend.scanner.dirLong': 'Chỉ Mua (Long)',
  'trend.scanner.dirShort': 'Chỉ Bán (Short)',
  'trend.scanner.colAlign': 'So với xu hướng',
  'trend.scanner.align.ALIGNED': 'Thuận xu hướng',
  'trend.scanner.align.COUNTER_TREND': 'Ngược xu hướng',
  'trend.scanner.align.SIDEWAYS': 'Đi ngang',
  'trend.scanner.align.UNKNOWN': 'Chưa rõ',
} as const;

export const en: Record<keyof typeof vi, string> = {
  'adv.insight.title': 'Actionable Takeaways from the Data',
  'adv.insight.cautionLabel': 'Things to watch:',
  'adv.guide.badge': 'What is this tool for?',

  'adv.guide.term-structure.title': 'Term Structure — Read the forward price curve across delivery months',
  'adv.guide.term-structure.purpose':
    'Compares front-month and deferred contracts to show whether near-term supply is tight (Backwardation) or ample (Contango), and estimates the annualized roll cost or yield of holding across expiries.',
  'adv.guide.term-structure.when':
    'Check before holding multi-week positions or when an active contract approaches its Last Trading Day.',

  'adv.guide.explorer.title': 'Contract Explorer — Check contract size, tick value & expiry rules',
  'adv.guide.explorer.purpose':
    'Shows how much physical commodity 1 contract represents, how much money 1 minimum price tick changes PnL, the linked MXV symbol, and expiry dates.',
  'adv.guide.explorer.when':
    'Always check before sizing an order so leverage stays within your risk budget.',

  'adv.guide.analysis.title': 'Data Analysis — Measure volatility, correlation, seasonality & drawdowns',
  'adv.guide.analysis.purpose':
    'Turns imported historical candles into plain risk metrics: typical daily swing, which commodities move together (concentrated risk), historical seasonal months, and worst peak-to-trough drops.',
  'adv.guide.analysis.when':
    'Use when diversifying across commodities or setting stop distances to match real volatility.',

  'adv.guide.scanner.title': 'Market Scanner — Screen all commodities against rule-based setups',
  'adv.guide.scanner.purpose':
    'Runs deterministic strategy rules across all commodities with sufficient history and ranks setups meeting your minimum quality score and Reward-to-Risk (R:R) threshold.',
  'adv.guide.scanner.when':
    'Use at the start of a session to narrow dozens of contracts down to a few candidates for deeper review.',

  'adv.guide.signals.title': 'Rule-Based Signals — Compare strategies on one commodity',
  'adv.guide.signals.purpose':
    'Evaluates multiple deterministic strategies side-by-side for the selected commodity, showing reference entry zones, stop-loss, targets, and invalidation levels.',
  'adv.guide.signals.when':
    'Use to see whether multiple technical frameworks agree or conflict on the current setup.',

  'adv.guide.technical.title': 'Technical Analysis — Decode trend, momentum & key price levels',
  'adv.guide.technical.purpose':
    'Computes moving averages (EMA/SMA), RSI, MACD, ADX, ATR%, Pivots, and Support/Resistance, then summarizes what they mean together in plain language.',
  'adv.guide.technical.when':
    'Use to quickly read market regime, momentum health, and structural invalidation levels.',

  'adv.guide.backtest.title': 'Strategy Backtest — Test rules on historical candles with costs',
  'adv.guide.backtest.purpose':
    'Simulates how a fixed rule set would have performed historically after commissions and slippage, highlighting net profit, expectancy, profit factor, and maximum drawdown.',
  'adv.guide.backtest.when':
    'Use to filter out weak strategies on past data before practicing in paper trading.',

  // Market Trend Breadth & Consensus UI
  'trend.breadth.title': 'Market trend breadth',
  'trend.breadth.basis': 'Based on MA50/200 (primary) or 1M return when D1 history is absent',
  'trend.breadth.up': '{n} Bullish',
  'trend.breadth.flat': '{n} Sideways',
  'trend.breadth.down': '{n} Bearish',
  'trend.breadth.unavailable': '{n} unrated',
  'trend.breadth.sectorTitle': 'Trend by sector',
  'trend.breadth.leadersUp': 'Clearest uptrends',
  'trend.breadth.leadersDown': 'Clearest downtrends',
  'trend.breadth.clarity': 'Clarity {score}/100',
  'trend.breadth.bias.BULLISH': 'Bullish bias',
  'trend.breadth.bias.BEARISH': 'Bearish bias',
  'trend.breadth.bias.MIXED': 'Mixed',
  'trend.breadth.bias.UNAVAILABLE': 'No data',

  'trend.consensus.title': 'Standardized Multi-Timeframe Trend Analysis',
  'trend.consensus.clarity': 'Trend clarity',
  'trend.consensus.aligned': '{a}/{b} timeframes aligned',
  'trend.consensus.conflict': 'Caution: Weekly & Daily trends diverge',
  'trend.consensus.tf.MONTHLY': 'Monthly (MN)',
  'trend.consensus.tf.WEEKLY': 'Weekly (W1)',
  'trend.consensus.tf.DAILY': 'Daily (D1)',
  'trend.consensus.tf.H4': '4-Hour (H4)',
  'trend.consensus.dir.up': 'Bullish',
  'trend.consensus.dir.down': 'Bearish',
  'trend.consensus.dir.flat': 'Sideways',
  'trend.consensus.dir.unavailable': 'Insufficient bars',
  'trend.consensus.levelsTitle': 'Key structural price levels',
  'trend.consensus.support': 'Nearest support',
  'trend.consensus.resistance': 'Nearest resistance',
  'trend.consensus.invBull': 'Bullish invalidation below',
  'trend.consensus.invBear': 'Bearish invalidation above',
  'trend.consensus.disclaimer': 'Deterministic multi-timeframe technical research based on historical bars — informational only, not trading advice.',
  'trend.chart.maOverlays': 'Trend MAs:',
  'trend.chart.presetTitle': 'Standard Trend Ribbon (EMA 20 / 50 / 200)',
  'trend.ta.readyHint': 'No stored D1 candles for this contract yet. Quick-switch to ready commodities:',
  'trend.ta.mtfTitle': 'Higher-timeframe context (Weekly / Monthly)',

  // Market-wide MTF Matrix, Chart S/R levels, Today & Scanner alignment
  'sc.tab.summary': 'Overview Scorecard',
  'sc.tab.mtfMatrix': 'MTF Trend Matrix',
  'mtf.matrix.title': 'Multi-Timeframe Trend Matrix (MN · W1 · D1 · H4)',
  'mtf.matrix.subtitle': 'Align trend direction from Monthly down to 4-Hour to separate confirmed trends from counter-trend pullbacks.',
  'mtf.matrix.filter.ALL': 'All',
  'mtf.matrix.filter.ALIGNED_UP': 'Aligned Up',
  'mtf.matrix.filter.PULLBACK_UP': 'Pullback in Up',
  'mtf.matrix.filter.RELIEF_DOWN': 'Relief in Down',
  'mtf.matrix.filter.ALIGNED_DOWN': 'Aligned Down',
  'mtf.matrix.filter.SIDEWAYS': 'Sideways',
  'mtf.matrix.col.instrument': 'Commodity',
  'mtf.matrix.col.regime': 'Standard Regime',
  'mtf.matrix.col.clarity': 'Clarity',
  'mtf.matrix.col.pct10y': '10Y %ile',
  'mtf.matrix.col.returns': '1W / 1M',
  'mtf.matrix.empty': 'No commodities match the selected MTF regime filter.',
  'mtf.matrix.reset': 'Reset MTF filter',
  'mtf.matrix.error': 'Could not load MTF matrix: {msg}',
  'trend.chart.srToggle': 'S/R & Invalidation',
  'trend.chart.srShort': 'S/R Levels',
  'trend.chart.stripEmpty': 'Insufficient bars for technical consensus on this timeframe.',
  'trend.today.breadthLabel': 'Market trend breadth',
  'trend.scanner.dirFilter': 'Direction',
  'trend.scanner.dirAll': 'All directions',
  'trend.scanner.dirLong': 'Long only',
  'trend.scanner.dirShort': 'Short only',
  'trend.scanner.colAlign': 'Trend Fit',
  'trend.scanner.align.ALIGNED': 'With Trend',
  'trend.scanner.align.COUNTER_TREND': 'Counter-Trend',
  'trend.scanner.align.SIDEWAYS': 'Range-Bound',
  'trend.scanner.align.UNKNOWN': 'Unrated',
};
