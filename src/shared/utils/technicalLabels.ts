import type { AiLanguage, StrategyDefinition } from '../types/analysis';
import type { TrendDirection } from './trendDirection';

const TREND_MAP: Record<string, { vi: string; en: string }> = {
  BULLISH: { vi: 'Tăng', en: 'Bullish' },
  BEARISH: { vi: 'Giảm', en: 'Bearish' },
  SIDEWAYS: { vi: 'Đi ngang', en: 'Sideways' },
  UNCERTAIN: { vi: 'Chưa rõ', en: 'Uncertain' },
  UP: { vi: 'Tăng', en: 'Up' },
  DOWN: { vi: 'Giảm', en: 'Down' },
  STRONG: { vi: 'Mạnh', en: 'Strong' },
  MODERATE: { vi: 'Trung bình', en: 'Moderate' },
  WEAK: { vi: 'Yếu', en: 'Weak' },
  NEUTRAL: { vi: 'Trung tính', en: 'Neutral' },
};

const PATTERN_MAP: Record<string, { vi: string; en: string }> = {
  HH_HL: { vi: 'Đỉnh cao hơn · Đáy cao hơn (HH/HL)', en: 'Higher Highs · Higher Lows (HH/HL)' },
  LH_LL: { vi: 'Đỉnh thấp hơn · Đáy thấp hơn (LH/LL)', en: 'Lower Highs · Lower Lows (LH/LL)' },
  MIXED: { vi: 'Đỉnh/đáy đan xen (Chuyển pha)', en: 'Mixed swings (Transitional)' },
  CONSOLIDATION: { vi: 'Tích lũy biên độ hẹp', en: 'Consolidation range' },
  RANGING: { vi: 'Dao động trong biên độ', en: 'Range-bound' },
  INSUFFICIENT_DATA: { vi: 'Chưa đủ đỉnh/đáy xác nhận', en: 'Insufficient confirmed swings' },
};

const REGIME_MAP: Record<string, { vi: string; en: string }> = {
  STRONG_TREND: { vi: 'Xu hướng rõ & mạnh', en: 'Strong Trend' },
  TRENDING: { vi: 'Đang có xu hướng', en: 'Trending' },
  WEAK_TREND: { vi: 'Xu hướng yếu', en: 'Weak Trend' },
  RANGING: { vi: 'Đi ngang / Giằng co', en: 'Ranging / Choppy' },
  RANGE_BOUND: { vi: 'Đi ngang trong biên độ', en: 'Range-bound' },
  VOLATILE_EXPANSION: { vi: 'Biến động mở rộng mạnh', en: 'Volatility Expansion' },
  VOLATILE: { vi: 'Biến động cao', en: 'Volatile' },
  COMPRESSION: { vi: 'Nén biến động (chờ phá vỡ)', en: 'Volatility Compression' },
  TRANSITIONAL: { vi: 'Đang chuyển pha', en: 'Transitional' },
  UNCERTAIN: { vi: 'Chưa rõ trạng thái', en: 'Uncertain' },
  INSUFFICIENT_DATA: { vi: 'Chưa đủ dữ liệu', en: 'Insufficient data' },
};

const VOLATILITY_MAP: Record<string, { vi: string; en: string }> = {
  LOW: { vi: 'Thấp', en: 'Low' },
  QUIET: { vi: 'Êm ả', en: 'Quiet' },
  NORMAL: { vi: 'Bình thường', en: 'Normal' },
  MEDIUM: { vi: 'Trung bình', en: 'Medium' },
  MODERATE: { vi: 'Trung bình', en: 'Moderate' },
  ELEVATED: { vi: 'Khá cao', en: 'Elevated' },
  HIGH: { vi: 'Cao', en: 'High' },
  EXTREME: { vi: 'Rất cao (Cảnh báo)', en: 'Extreme' },
  EXPANDING: { vi: 'Đang mở rộng', en: 'Expanding' },
  CONTRACTING: { vi: 'Đang thu hẹp', en: 'Contracting' },
};

function lookupLabel(
  table: Record<string, { vi: string; en: string }>,
  raw: string | null | undefined,
  lang: AiLanguage
): string {
  if (!raw) return lang === 'vi' ? 'Chưa có' : 'N/A';
  const key = raw.trim().toUpperCase().replace(/[\s-]+/g, '_');
  const hit = table[key];
  if (hit) return lang === 'vi' ? hit.vi : hit.en;
  return raw;
}

export function formatTrendDirectionLabel(raw: string | null | undefined, lang: AiLanguage): string {
  return lookupLabel(TREND_MAP, raw, lang);
}

export function formatStructurePatternLabel(raw: string | null | undefined, lang: AiLanguage): string {
  return lookupLabel(PATTERN_MAP, raw, lang);
}

export function formatMarketRegimeLabel(raw: string | null | undefined, lang: AiLanguage): string {
  return lookupLabel(REGIME_MAP, raw, lang);
}

export function formatVolatilityLabel(raw: string | null | undefined, lang: AiLanguage): string {
  return lookupLabel(VOLATILITY_MAP, raw, lang);
}

export interface SignalTrendAlignment {
  status: 'ALIGNED' | 'COUNTER' | 'NEUTRAL';
  label: string;
}

export function evaluateSignalAlignmentLabel(
  signalDirection: 'LONG' | 'SHORT' | 'NONE',
  consensusDirection: TrendDirection,
  lang: AiLanguage
): SignalTrendAlignment {
  const isVi = lang !== 'en';
  if (signalDirection === 'NONE' || consensusDirection === 'unavailable') {
    return {
      status: 'NEUTRAL',
      label: isVi ? 'Chưa có tín hiệu rõ' : 'No directional bias',
    };
  }
  if (consensusDirection === 'flat') {
    return {
      status: 'NEUTRAL',
      label: isVi ? 'Thị trường đi ngang' : 'Sideways regime',
    };
  }
  const aligned =
    (signalDirection === 'LONG' && consensusDirection === 'up') ||
    (signalDirection === 'SHORT' && consensusDirection === 'down');

  if (aligned) {
    return {
      status: 'ALIGNED',
      label: isVi ? 'Thuận xu hướng chính' : 'With primary trend',
    };
  }
  return {
    status: 'COUNTER',
    label: isVi ? 'Ngược xu hướng chính' : 'Counter-trend setup',
  };
}

const EXACT_SIGNAL_STRINGS_VI: Record<string, string> = {
  'Setup entry conditions not satisfied on latest confirmed candle.':
    'Điều kiện vào lệnh chưa hội tụ trên cây nến hoàn tất mới nhất.',
  'No qualified setup detected; remain flat.':
    'Chưa có thiết lập đạt chuẩn trên cây nến đóng mới nhất — ưu tiên đứng ngoài quan sát.',
  'Required validated OHLCV or indicator inputs are unavailable.':
    'Thiếu chuỗi nến OHLCV hoặc dữ liệu chỉ báo đã xác minh.',
};

const STRATEGY_RULEBOOK_VI: Record<
  string,
  { name: string; entryConditions: string; stopLossLogic: string; takeProfitLogic: string; invalidationConditions: string }
> = {
  TREND_FOLLOWING: {
    name: 'Theo xu hướng (EMA 20/50 + ADX)',
    entryConditions: 'Giá đóng cửa thuận chiều EMA20 > EMA50 (Mua) hoặc EMA20 < EMA50 (Bán) kèm ADX >= 22 xác nhận lực xu hướng.',
    stopLossLogic: '1.5 x ATR14 ngoài điểm vào hoặc phá vỡ đỉnh/đáy xác nhận.',
    takeProfitLogic: 'TP1 = 1.5R, TP2 = 2.5R.',
    invalidationConditions: 'Đóng nến cắt ngược EMA50 hoặc phá vỡ đỉnh/đáy xác nhận gần nhất.',
  },
  EMA_PULLBACK: {
    name: 'Hồi về EMA tiếp diễn xu hướng',
    entryConditions: 'Xu hướng chính EMA20/EMA50 đồng thuận, giá hồi về sát EMA20 (chưa vi phạm EMA50) và RSI reset vùng 42–62.',
    stopLossLogic: '1.25 x ATR14 ngoài vùng EMA20/50.',
    takeProfitLogic: 'TP1 = 1.5R, TP2 = 2.5R.',
    invalidationConditions: 'Đóng nến vượt ngược qua đường EMA50.',
  },
  BREAKOUT: {
    name: 'Phá vỡ vùng giá / Pivot xác nhận',
    entryConditions: 'Giá đóng cửa vượt trên vùng kháng cự xác nhận (hoặc thủng hỗ trợ xác nhận) kèm mở rộng biên độ.',
    stopLossLogic: '1.2 x ATR14 nằm bên trong biên vừa phá vỡ.',
    takeProfitLogic: 'TP1 = 1.5R, TP2 = 2.5R.',
    invalidationConditions: 'Đóng nến quay ngược vào trong vùng tích lũy cũ.',
  },
  RANGE_TRADING: {
    name: 'Đảo chiều biên độ Bollinger (Mean Reversion)',
    entryConditions: 'Thị trường đi ngang (ADX < 22), giá chạm biên dưới/trên Bollinger Band kèm RSI quá bán/quá mua.',
    stopLossLogic: '1.2 x ATR14 ngoài cực trị Bollinger.',
    takeProfitLogic: 'TP1 = dải giữa SMA20, TP2 = biên đối diện.',
    invalidationConditions: 'ADX tăng >= 25 báo hiệu phá vỡ hình thành xu hướng mới.',
  },
  SR_REVERSAL: {
    name: 'Từ chối vùng Hỗ trợ / Kháng cự',
    entryConditions: 'Giá kiểm tra vùng Hỗ trợ/Kháng cự lịch sử (cách <= 0.5x ATR) và đóng nến rút chân từ chối vùng cản.',
    stopLossLogic: '1.2 x ATR14 vượt qua vùng S/R.',
    takeProfitLogic: 'TP1 = 1.5R, TP2 = 2.5R.',
    invalidationConditions: 'Đóng toàn bộ thân nến xuyên qua vùng S/R + 0.5 ATR.',
  },
  RSI_REVERSAL: {
    name: 'Đảo chiều kiệt sức theo RSI',
    entryConditions: 'RSI <= 30 (quá bán) hoặc >= 70 (quá mua) kèm nến đóng cửa đảo chiều tại vùng cực trị.',
    stopLossLogic: '1.3 x ATR14 ngoài đỉnh/đáy cực trị gần nhất.',
    takeProfitLogic: 'TP1 = 1.5R, TP2 = 2.0R.',
    invalidationConditions: 'RSI tiếp tục bám vùng cực trị kèm xu hướng mở rộng.',
  },
  MACD_MOMENTUM: {
    name: 'Động lượng Histogram MACD',
    entryConditions: 'MACD cắt lên Signal với Histogram dương nằm trên EMA50 (hoặc ngược lại cho chiều Bán).',
    stopLossLogic: '1.5 x ATR14 từ điểm vào lệnh.',
    takeProfitLogic: 'TP1 = 1.5R, TP2 = 2.5R.',
    invalidationConditions: 'MACD cắt đảo chiều ngược lại.',
  },
  ATR_VOLATILITY_BREAKOUT: {
    name: 'Phá vỡ mở rộng biến động ATR',
    entryConditions: 'Biên độ thực tế vượt 1.3x ATR14 đóng nến ngoài dải Bollinger theo hướng động lượng.',
    stopLossLogic: '1.5 x ATR14 từ nến phá vỡ.',
    takeProfitLogic: 'TP1 = 1.5R, TP2 = 2.5R.',
    invalidationConditions: 'Giá đóng cửa quay lại dưới đường trung tâm Bollinger.',
  },
};

export function localizeSignalText(raw: string, lang: AiLanguage): string {
  if (lang !== 'vi' || !raw) return raw;
  const trimmed = raw.trim();
  if (EXACT_SIGNAL_STRINGS_VI[trimmed]) {
    return EXACT_SIGNAL_STRINGS_VI[trimmed];
  }

  // Pattern-based translation for dynamic rationale tokens returned by strategyEngine.ts
  return trimmed
    .replace(/DATA_UNAVAILABLE — Requires at least (\d+) validated complete candles\./g, 'Chưa đủ dữ liệu — Cần tối thiểu $1 cây nến hoàn tất đã xác minh.')
    .replace('Close across EMA50 or break of latest confirmed swing.', 'Đóng nến cắt ngược EMA50 hoặc phá đỉnh/đáy xác nhận.')
    .replace('Close beyond EMA50.', 'Đóng nến vượt ngược EMA50.')
    .replace('Immediate close back inside prior range.', 'Giá đóng cửa lọt ngược ngay vào biên độ cũ.')
    .replace('ADX rises >= 25 signaling trend breakout.', 'ADX tăng >= 25 báo hiệu phá vỡ thoát biên đi ngang.')
    .replace('Full candle close beyond S/R zone + 0.5 ATR.', 'Đóng trọn thân nến xuyên qua vùng S/R + 0.5 ATR.')
    .replace('Continued RSI extreme with trend expansion.', 'RSI tiếp tục giữ vùng cực trị kèm xu hướng mở rộng.')
    .replace('MACD crosses opposite direction.', 'MACD cắt đảo chiều ngược lại.')
    .replace('Close back inside Bollinger middle band.', 'Đóng nến quay lại vào bên trong dải giữa Bollinger.')
    .replace('EMA20 > EMA50 bullish alignment', 'EMA20 > EMA50 đồng thuận tăng')
    .replace('EMA20 < EMA50 bearish alignment', 'EMA20 < EMA50 đồng thuận giảm')
    .replace('Bullish EMA20 > EMA50', 'Xu hướng tăng EMA20 > EMA50')
    .replace('Bearish EMA20 < EMA50', 'Xu hướng giảm EMA20 < EMA50')
    .replace(/Price pulled back within ([0-9.]+) ATR of EMA20/g, 'Giá hồi về trong biên $1×ATR quanh EMA20')
    .replace(/Confirmed close above resistance ([0-9.]+)/g, 'Đóng nến xác nhận vượt kháng cự $1')
    .replace(/Confirmed close below support ([0-9.]+)/g, 'Đóng nến xác nhận thủng hỗ trợ $1')
    .replace(/Range ADX ([0-9.]+) < ([0-9.]+)/g, 'Biên độ đi ngang ADX $1 < $2')
    .replace('Lower Bollinger Band test with low RSI', 'Chạm dải Bollinger dưới kèm RSI thấp')
    .replace('Upper Bollinger Band test with elevated RSI', 'Chạm dải Bollinger trên kèm RSI cao')
    .replace(/Bullish rejection at confirmed support ([0-9.]+)/g, 'Nến từ chối giảm tại hỗ trợ $1')
    .replace(/Bearish rejection at confirmed resistance ([0-9.]+)/g, 'Nến từ chối tăng tại kháng cự $1')
    .replace(/RSI14 oversold \(([0-9.]+)\) with bullish reversal close/g, 'RSI14 quá bán ($1) kèm nến đóng đảo chiều tăng')
    .replace(/RSI14 overbought \(([0-9.]+)\) with bearish reversal close/g, 'RSI14 quá mua ($1) kèm nến đóng đảo chiều giảm')
    .replace('MACD > Signal with positive histogram above EMA50', 'MACD > Signal với Histogram dương trên EMA50')
    .replace('MACD < Signal with negative histogram below EMA50', 'MACD < Signal với Histogram âm dưới EMA50')
    .replace(/Volatility expansion \(>= ([0-9.]+)x ATR\) closing above Upper Bollinger Band/g, 'Mở rộng biến động (>= $1×ATR) đóng cửa vượt dải Bollinger trên')
    .replace(/Volatility expansion \(>= ([0-9.]+)x ATR\) closing below Lower Bollinger Band/g, 'Mở rộng biến động (>= $1×ATR) đóng cửa thủng dải Bollinger dưới');
}

export function localizeStrategyDefinition<T extends StrategyDefinition>(
  strategy: T,
  lang: AiLanguage
): T {
  if (lang !== 'vi') return strategy;
  const override = STRATEGY_RULEBOOK_VI[strategy.id];
  if (!override) return strategy;
  return {
    ...strategy,
    name: override.name,
    entryConditions: override.entryConditions,
    stopLossLogic: override.stopLossLogic,
    takeProfitLogic: override.takeProfitLogic,
    invalidationConditions: override.invalidationConditions,
  };
}
