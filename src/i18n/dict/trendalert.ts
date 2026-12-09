// Section dictionary: opt-in browser alert when a watchlist symbol's D1 trend label changes. Keys prefixed 'tal.'.
export const vi = {
  'tal.toggle': 'Báo khi xu hướng đổi',
  'tal.hint': 'Nhận thông báo khi nhãn xu hướng ngày (D1) của mã trong danh sách theo dõi đổi giữa hai nến ngày đã đóng, tối đa 1 lần mỗi mã mỗi ngày. Mặc định tắt.',
  'tal.empty': 'Hãy thêm mã vào danh sách theo dõi để dùng tính năng này.',
  'tal.details': 'Xem giải thích',
  'tal.explain': 'Lần đầu bật, ứng dụng chỉ ghi nhận nhãn hiện tại làm mốc, không báo. Thông báo mô tả trạng thái, không phải khuyến nghị mua bán.',
};

export const en: Record<keyof typeof vi, string> = {
  'tal.toggle': 'Alert when trend changes',
  'tal.hint': 'Get notified when the daily (D1) trend label of a watchlist symbol changes between two closed daily bars, at most once per symbol per day. Off by default.',
  'tal.empty': 'Add symbols to your watchlist to use this.',
  'tal.details': 'See explanation',
  'tal.explain': 'The first time you turn it on, the app only records the current label as a baseline and does not alert. The alert describes a state, it is not buy/sell advice.',
};
