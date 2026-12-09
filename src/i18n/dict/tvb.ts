// TREND_VOTE backtest option + walk-forward benchmark comparison. Education only, no advice.
export const vi = {
  'tvb.label.TREND_VOTE': 'Bỏ phiếu 7 quy tắc xu hướng (TREND_VOTE)',
  'tvb.summary': 'Xem giải thích: thử xem bảng xu hướng có từng hữu ích không',
  'tvb.body.state': 'Bảng xu hướng chỉ cho biết TRẠNG THÁI hiện tại: 7 quy tắc (giá so với EMA50/200, độ dốc EMA20, ADX/DI, MACD, kênh Donchian 20, động lượng 12 tháng) bỏ phiếu tăng, giảm hoặc đi ngang.',
  'tvb.body.test': 'Backtest này kiểm tra câu hỏi khác: nếu từng hành động theo phiếu đó (mua khi nhãn TĂNG và điểm từ ngưỡng trở lên, bán khống khi GIẢM, còn lại đứng ngoài) thì ngoài mẫu có tốt hơn không. Tín hiệu chỉ dùng nến đã đóng và vào ở nến kế tiếp; đã tính phí và trượt giá.',
  'tvb.body.honest': 'Hãy đọc phần walk-forward bên dưới: cột "trong mẫu" là phần tham số được chọn, cột "ngoài mẫu" là phần chưa từng thấy. So với việc chỉ giữ nguyên một vị thế và so với TSMOM 12 tháng trên cùng các cửa sổ. Kết quả quá khứ trên dữ liệu chưa hiệu chỉnh hợp đồng chỉ là một mẫu lịch sử, không dự báo và không phải khuyến nghị.',
  'tvb.wf.title': 'So sánh ngoài mẫu (cùng các cửa sổ walk-forward)',
  'tvb.wf.row.strategy': 'Chiến lược đang thử (ghép các cửa sổ ngoài mẫu)',
  'tvb.wf.row.hold': 'Giữ nguyên một vị thế (mua và giữ, đã tính phí)',
  'tvb.wf.row.tsmom': 'TSMOM 12 tháng (tham số mặc định, không tối ưu)',
  'tvb.wf.col.name': 'Phương án',
  'tvb.wf.col.ret': 'Lợi nhuận ngoài mẫu',
  'tvb.wf.col.dd': 'Sụt giảm tối đa',
  'tvb.wf.col.trades': 'Số lệnh',
  'tvb.wf.note': 'Một mẫu lịch sử, chỉ để học. Không dự báo tương lai.',
};

export const en: Record<keyof typeof vi, string> = {
  'tvb.label.TREND_VOTE': '7-rule trend vote (TREND_VOTE)',
  'tvb.summary': 'Show explanation: would the trend board have helped?',
  'tvb.body.state': 'The trend board only shows the CURRENT STATE: 7 rules (price vs EMA50/200, EMA20 slope, ADX/DI, MACD, Donchian 20 channel, 12-month momentum) vote up, down or sideways.',
  'tvb.body.test': 'This backtest asks a different question: had you acted on that vote (long when the label is UP and the score reaches the threshold, short when DOWN, flat otherwise), would it have helped out of sample? Signals use closed bars only and fill on the next bar; commission and slippage are included.',
  'tvb.body.honest': 'Read the walk-forward below: the "in-sample" column is where parameters were picked, the "out-of-sample" column is data they never saw. Compare with simply holding one position and with 12-month TSMOM on the same windows. Past results on data that is not roll-adjusted are one historical sample, not a forecast and not advice.',
  'tvb.wf.title': 'Out-of-sample comparison (same walk-forward windows)',
  'tvb.wf.row.strategy': 'Strategy under test (stitched out-of-sample windows)',
  'tvb.wf.row.hold': 'Hold one position (buy and hold, costs included)',
  'tvb.wf.row.tsmom': '12-month TSMOM (default parameters, not optimised)',
  'tvb.wf.col.name': 'Option',
  'tvb.wf.col.ret': 'Out-of-sample return',
  'tvb.wf.col.dd': 'Max drawdown',
  'tvb.wf.col.trades': 'Trades',
  'tvb.wf.note': 'One historical sample, for learning only. Not a forecast.',
};
