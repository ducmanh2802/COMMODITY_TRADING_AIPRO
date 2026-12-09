// Plain-language reasons when no trend outlook can be shown. Keys prefixed 'trr.'. Mapped from server reasonCode.
export const vi = {
  'trr.NO_CANDLES': 'Chưa có nến nào cho mã này.',
  'trr.INVALID_CANDLES': 'Dữ liệu nến chưa qua kiểm tra, nên không dùng.',
  'trr.TOO_FEW_BARS': 'Chưa đủ nến đã đóng để tính xu hướng.',
  'trr.NO_INSTRUMENT_DATA': 'Chưa có dữ liệu đã xác minh cho mã này.',
  'trr.LOAD_FAILED': 'Không tải được dữ liệu của mã này lúc này.',
  'ee.SPECS_UNVERIFIED': 'Thông số hợp đồng của mã này chưa được xác minh, nên chưa chạy được.',
  'ee.INVALID_PARAMS': 'Tham số chiến lược chưa hợp lệ. Hãy dùng lại giá trị mặc định hoặc thu hẹp lưới tham số.',
  'ee.TOO_FEW_BARS': 'Chưa đủ nến đã xác minh để chạy. Hãy nhập thêm dữ liệu ở Biểu đồ.',
  'ee.TOO_FEW_TRADES': 'Có quá ít lệnh để mô phỏng có ý nghĩa. Hãy thử khoảng dữ liệu dài hơn.',
  'ee.INVALID_SETTINGS': 'Cài đặt chưa hợp lệ (số đoạn, tỷ lệ hoặc vốn). Hãy kiểm tra lại.',
  'ee.OTHER': 'Không chạy được với dữ liệu và cài đặt hiện tại.',
} as const;

export const en = {
  'trr.NO_CANDLES': 'No candles yet for this instrument.',
  'trr.INVALID_CANDLES': 'The candle data failed validation, so it is not used.',
  'trr.TOO_FEW_BARS': 'Not enough closed candles to compute a trend.',
  'trr.NO_INSTRUMENT_DATA': 'No verified data for this instrument yet.',
  'trr.LOAD_FAILED': 'Could not load data for this instrument right now.',
  'ee.SPECS_UNVERIFIED': 'Contract specifications for this instrument are not verified, so it cannot run yet.',
  'ee.INVALID_PARAMS': 'Strategy parameters are not valid. Use the defaults or shrink the parameter grid.',
  'ee.TOO_FEW_BARS': 'Not enough verified candles to run. Import more data in Charts.',
  'ee.TOO_FEW_TRADES': 'Too few trades for a meaningful simulation. Try a longer data range.',
  'ee.INVALID_SETTINGS': 'Settings are not valid (folds, ratio or capital). Please check them.',
  'ee.OTHER': 'Could not run with the current data and settings.',
} as const;
