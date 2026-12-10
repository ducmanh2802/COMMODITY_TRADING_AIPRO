import type {
  CommodityCycleSummary,
  CyclePhase,
  CycleTimeframeKey,
  MultiTimeframeCycleState,
} from '../types/cycle';
import type { Scorecard } from '../types/scorecard';
import type { TrendDirection } from './trendDirection';
import { resolveInstrumentTrend } from './trendDirection';

export type TrendRegimeCode =
  | 'STRONG_UPTREND'
  | 'MODERATE_UPTREND'
  | 'PULLBACK_IN_UPTREND'
  | 'RELIEF_RALLY_IN_DOWNTREND'
  | 'MODERATE_DOWNTREND'
  | 'STRONG_DOWNTREND'
  | 'ACCUMULATION_TRANSITION'
  | 'SIDEWAYS_RANGE'
  | 'UNAVAILABLE';

export type TrendPillarTone = 'positive' | 'negative' | 'warning' | 'neutral';

export interface TrendPillar {
  id: 'mtf' | 'ma' | 'momentum' | 'volume' | 'structure';
  labelVi: string;
  labelEn: string;
  statusVi: string;
  statusEn: string;
  detailVi: string;
  detailEn: string;
  tone: TrendPillarTone;
}

export interface TimeframeReading {
  timeframe: CycleTimeframeKey;
  available: boolean;
  direction: TrendDirection;
  phase: CyclePhase;
  rsi14: number | null;
  adxNote?: string;
}

export interface TechnicalTrendInput {
  lastClose: number | null;
  ema: {
    ema20: number | null;
    ema50: number | null;
    ema200: number | null;
  };
  sma?: {
    sma50: number | null;
    sma200: number | null;
  };
  rsi14: number | null;
  macd: {
    histogram: number | null;
  };
  adx14: {
    adx: number | null;
    plusDI: number | null;
    minusDI: number | null;
  };
  marketStructure: {
    mainTrend: string;
    shortTermTrend: string;
    marketRegime: string;
    structurePattern?: string;
    supportZones: number[];
    resistanceZones: number[];
    bullishInvalidationLevel: number | null;
    bearishInvalidationLevel: number | null;
  };
}

export interface TrendConsensusInput {
  symbol: string;
  timeframes?: Record<CycleTimeframeKey, MultiTimeframeCycleState> | null;
  technical?: TechnicalTrendInput | null;
  cotIndex?: number | null;
}

export interface TrendConsensusResult {
  regime: TrendRegimeCode;
  direction: TrendDirection;
  clarityScore: number | null;
  alignedCount: number;
  availableTimeframes: number;
  hasMtfConflict: boolean;
  labelVi: string;
  labelEn: string;
  headlineVi: string;
  headlineEn: string;
  guidanceVi: string;
  guidanceEn: string;
  timeframeReadings: TimeframeReading[];
  pillars: TrendPillar[];
  levels: {
    support: number | null;
    resistance: number | null;
    bullishInvalidation: number | null;
    bearishInvalidation: number | null;
  };
}

function mapMtfDirection(dir: MultiTimeframeCycleState['trendDirection'] | undefined): TrendDirection {
  if (dir === 'UP') return 'up';
  if (dir === 'DOWN') return 'down';
  if (dir === 'SIDEWAYS') return 'flat';
  return 'unavailable';
}

function nfmt(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return '—';
  return v.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/**
 * Pure multi-factor market trend consensus evaluator.
 * Combines Multi-Timeframe alignment (Monthly/Weekly/Daily/H4), MA stack,
 * RSI/MACD/ADX trend strength, OBV volume flow, and HH/HL swing structure.
 */
export function evaluateTrendConsensus(input: TrendConsensusInput): TrendConsensusResult {
  const tfOrder: CycleTimeframeKey[] = ['MONTHLY', 'WEEKLY', 'DAILY', 'H4'];
  const timeframeReadings: TimeframeReading[] = tfOrder.map((tf) => {
    const state = input.timeframes?.[tf];
    return {
      timeframe: tf,
      available: Boolean(state?.available),
      direction: state?.available ? mapMtfDirection(state.trendDirection) : 'unavailable',
      phase: state?.phase ?? 'DATA_UNAVAILABLE',
      rsi14: state?.rsi14 ?? null,
    };
  });

  const activeTfs = timeframeReadings.filter((r) => r.available && r.direction !== 'unavailable');
  const upTfs = activeTfs.filter((r) => r.direction === 'up').length;
  const downTfs = activeTfs.filter((r) => r.direction === 'down').length;
  const flatTfs = activeTfs.filter((r) => r.direction === 'flat').length;

  const monthlyDir = timeframeReadings.find((r) => r.timeframe === 'MONTHLY')?.direction ?? 'unavailable';
  const weeklyDir = timeframeReadings.find((r) => r.timeframe === 'WEEKLY')?.direction ?? 'unavailable';
  const dailyState = input.timeframes?.DAILY;
  const dailyDir = timeframeReadings.find((r) => r.timeframe === 'DAILY')?.direction ?? 'unavailable';

  // Use technical snapshot values first, fall back to daily cycle metrics when technical endpoint wasn't loaded
  const tech = input.technical;
  const close = tech?.lastClose ?? dailyState?.lastClose ?? null;
  const ema20 = tech?.ema.ema20 ?? dailyState?.ema20 ?? null;
  const ema50 = tech?.ema.ema50 ?? dailyState?.ema50 ?? null;
  const ema200 = tech?.ema.ema200 ?? dailyState?.ema200 ?? null;
  const rsi14 = tech?.rsi14 ?? dailyState?.rsi14 ?? null;
  const macdHist = tech?.macd.histogram ?? dailyState?.macdHist ?? null;
  const adx = tech?.adx14.adx ?? null;
  const plusDI = tech?.adx14.plusDI ?? null;
  const minusDI = tech?.adx14.minusDI ?? null;
  const obv = dailyState?.obv ?? null;

  const pillars: TrendPillar[] = [];

  // 1. Multi-timeframe pillar
  const primaryHigherDir =
    weeklyDir !== 'unavailable' ? weeklyDir : monthlyDir !== 'unavailable' ? monthlyDir : dailyDir;
  const hasMtfConflict =
    (weeklyDir === 'up' && dailyDir === 'down') ||
    (weeklyDir === 'down' && dailyDir === 'up') ||
    (monthlyDir === 'up' && dailyDir === 'down') ||
    (monthlyDir === 'down' && dailyDir === 'up');

  if (activeTfs.length === 0) {
    pillars.push({
      id: 'mtf',
      labelVi: 'Đa khung thời gian',
      labelEn: 'Multi-timeframe',
      statusVi: 'Chưa đủ dữ liệu',
      statusEn: 'Unavailable',
      detailVi: 'Chưa đủ nến lịch sử để đối chiếu khung Tháng / Tuần / Ngày.',
      detailEn: 'Insufficient candle history to compare Monthly / Weekly / Daily timeframes.',
      tone: 'neutral',
    });
  } else {
    const dominantCount = Math.max(upTfs, downTfs, flatTfs);
    const dominantLabelVi =
      upTfs >= downTfs && upTfs >= flatTfs
        ? 'Tăng'
        : downTfs >= upTfs && downTfs >= flatTfs
          ? 'Giảm'
          : 'Đi ngang';
    const dominantLabelEn =
      upTfs >= downTfs && upTfs >= flatTfs
        ? 'Bullish'
        : downTfs >= upTfs && downTfs >= flatTfs
          ? 'Bearish'
          : 'Sideways';
    const mtfTone: TrendPillarTone = hasMtfConflict
      ? 'warning'
      : upTfs > downTfs && upTfs >= 2
        ? 'positive'
        : downTfs > upTfs && downTfs >= 2
          ? 'negative'
          : 'neutral';
    pillars.push({
      id: 'mtf',
      labelVi: 'Đa khung thời gian',
      labelEn: 'Multi-timeframe',
      statusVi: hasMtfConflict
        ? 'Phân kỳ Tuần / Ngày'
        : `${dominantCount}/${activeTfs.length} khung ${dominantLabelVi}`,
      statusEn: hasMtfConflict
        ? 'Weekly / Daily conflict'
        : `${dominantCount}/${activeTfs.length} ${dominantLabelEn}`,
      detailVi: hasMtfConflict
        ? 'Khung lớn (Tuần/Tháng) và khung Ngày đang ngược pha — cần chờ đồng thuận trước khi theo xu hướng.'
        : `${dominantCount}/${activeTfs.length} khung thời gian khả dụng đang nghiêng ${dominantLabelVi.toLowerCase()}.`,
      detailEn: hasMtfConflict
        ? 'Higher timeframe (Weekly/Monthly) disagrees with Daily — wait for alignment.'
        : `${dominantCount}/${activeTfs.length} available timeframes lean ${dominantLabelEn.toLowerCase()}.`,
      tone: mtfTone,
    });
  }

  // 2. Moving Average Structure pillar
  let maScore = 0; // -1..+1
  if (close !== null && ema20 !== null) {
    const bullishStack =
      close > ema20 && (ema50 === null || ema20 > ema50) && (ema200 === null || (ema50 ?? ema20) > ema200);
    const bearishStack =
      close < ema20 && (ema50 === null || ema20 < ema50) && (ema200 === null || (ema50 ?? ema20) < ema200);
    const aboveList = [
      close >= ema20 ? 'EMA20' : null,
      ema50 !== null && close >= ema50 ? 'EMA50' : null,
      ema200 !== null && close >= ema200 ? 'EMA200' : null,
    ].filter(Boolean);
    const totalMas = 1 + (ema50 !== null ? 1 : 0) + (ema200 !== null ? 1 : 0);

    if (bullishStack) {
      maScore = 1;
      pillars.push({
        id: 'ma',
        labelVi: 'Cấu trúc đường MA',
        labelEn: 'Moving averages',
        statusVi: 'Xếp lớp Tăng chuẩn',
        statusEn: 'Bullish MA stack',
        detailVi: `Giá (${nfmt(close, 2)}) nằm trên toàn bộ ${aboveList.join(' > ')} theo trật tự xu hướng tăng.`,
        detailEn: `Price (${nfmt(close, 2)}) holds above all key moving averages in bullish order.`,
        tone: 'positive',
      });
    } else if (bearishStack) {
      maScore = -1;
      pillars.push({
        id: 'ma',
        labelVi: 'Cấu trúc đường MA',
        labelEn: 'Moving averages',
        statusVi: 'Xếp lớp Giảm chuẩn',
        statusEn: 'Bearish MA stack',
        detailVi: `Giá (${nfmt(close, 2)}) nằm dưới EMA20${ema50 !== null ? '/50' : ''}${ema200 !== null ? '/200' : ''} — bên bán kiểm soát cấu trúc.`,
        detailEn: `Price (${nfmt(close, 2)}) trades below EMA20${ema50 !== null ? '/50' : ''}${ema200 !== null ? '/200' : ''}.`,
        tone: 'negative',
      });
    } else {
      maScore = aboveList.length > totalMas / 2 ? 0.3 : aboveList.length < totalMas / 2 ? -0.3 : 0;
      pillars.push({
        id: 'ma',
        labelVi: 'Cấu trúc đường MA',
        labelEn: 'Moving averages',
        statusVi: 'Đan xen / Giằng co',
        statusEn: 'Mixed / Crossing',
        detailVi: `Giá đang ở trên ${aboveList.length}/${totalMas} đường MA chủ chốt — cấu trúc xu hướng chưa hoàn toàn đồng nhất.`,
        detailEn: `Price sits above ${aboveList.length}/${totalMas} moving averages — transitional structure.`,
        tone: 'warning',
      });
    }
  } else {
    pillars.push({
      id: 'ma',
      labelVi: 'Cấu trúc đường MA',
      labelEn: 'Moving averages',
      statusVi: 'Chưa đủ dữ liệu',
      statusEn: 'Unavailable',
      detailVi: 'Cần tối thiểu 20 phiên nến ngày để tính EMA20/50/200.',
      detailEn: 'Need at least 20 daily bars to compute EMA20/50/200.',
      tone: 'neutral',
    });
  }

  // 3. Momentum & ADX Strength pillar
  let momScore = 0;
  if (rsi14 !== null || adx !== null || macdHist !== null) {
    const adxStrong = adx !== null && adx >= 25;
    const adxWeak = adx !== null && adx < 20;
    const diBias = plusDI !== null && minusDI !== null ? (plusDI > minusDI ? 1 : -1) : 0;
    const rsiBias = rsi14 !== null ? (rsi14 >= 55 ? 1 : rsi14 <= 45 ? -1 : 0) : 0;
    const macdBias = macdHist !== null ? (macdHist > 0 ? 1 : macdHist < 0 ? -1 : 0) : 0;
    momScore = (diBias + rsiBias + macdBias) / Math.max(1, (diBias !== 0 ? 1 : 0) + (rsiBias !== 0 ? 1 : 0) + (macdBias !== 0 ? 1 : 0));

    let statusVi = 'Trung tính';
    let statusEn = 'Neutral';
    let tone: TrendPillarTone = 'neutral';

    if (adxWeak) {
      statusVi = `Xu hướng yếu (ADX ${nfmt(adx!, 1)})`;
      statusEn = `Weak trend (ADX ${nfmt(adx!, 1)})`;
      tone = 'warning';
    } else if (momScore >= 0.5) {
      statusVi = adxStrong ? `Động lượng Tăng mạnh (ADX ${nfmt(adx!, 1)})` : 'Động lượng nghiêng Tăng';
      statusEn = adxStrong ? `Strong bullish momentum (ADX ${nfmt(adx!, 1)})` : 'Bullish momentum';
      tone = 'positive';
    } else if (momScore <= -0.5) {
      statusVi = adxStrong ? `Động lượng Giảm mạnh (ADX ${nfmt(adx!, 1)})` : 'Động lượng nghiêng Giảm';
      statusEn = adxStrong ? `Strong bearish momentum (ADX ${nfmt(adx!, 1)})` : 'Bearish momentum';
      tone = 'negative';
    } else {
      statusVi = 'Động lượng giằng co';
      statusEn = 'Mixed momentum';
      tone = 'warning';
    }

    const bitsVi: string[] = [];
    const bitsEn: string[] = [];
    if (rsi14 !== null) {
      bitsVi.push(`RSI(14)=${nfmt(rsi14, 1)}`);
      bitsEn.push(`RSI(14)=${nfmt(rsi14, 1)}`);
    }
    if (macdHist !== null) {
      bitsVi.push(`MACD Hist ${macdHist >= 0 ? '+' : ''}${nfmt(macdHist, 3)}`);
      bitsEn.push(`MACD Hist ${macdHist >= 0 ? '+' : ''}${nfmt(macdHist, 3)}`);
    }
    if (adx !== null) {
      bitsVi.push(`ADX=${nfmt(adx, 1)}${adx < 20 ? ' (đi ngang)' : adx >= 25 ? ' (xu hướng rõ)' : ''}`);
      bitsEn.push(`ADX=${nfmt(adx, 1)}`);
    }

    pillars.push({
      id: 'momentum',
      labelVi: 'Động lượng & ADX',
      labelEn: 'Momentum & ADX',
      statusVi,
      statusEn,
      detailVi: bitsVi.join(' · '),
      detailEn: bitsEn.join(' · '),
      tone,
    });
  } else {
    pillars.push({
      id: 'momentum',
      labelVi: 'Động lượng & ADX',
      labelEn: 'Momentum & ADX',
      statusVi: 'Chưa đủ dữ liệu',
      statusEn: 'Unavailable',
      detailVi: 'Thiếu dữ liệu RSI / MACD / ADX.',
      detailEn: 'Missing RSI / MACD / ADX metrics.',
      tone: 'neutral',
    });
  }

  // 4. OBV Volume Confirmation pillar
  if (obv && obv.signal) {
    const bullObv = obv.signal === 'ABOVE_EMA' || obv.divergence === 'BULLISH';
    const bearObv = obv.signal === 'BELOW_EMA' || obv.divergence === 'BEARISH';
    const statusVi =
      obv.divergence === 'BULLISH'
        ? 'Phân kỳ dòng tiền Tăng'
        : obv.divergence === 'BEARISH'
          ? 'Phân kỳ dòng tiền Giảm'
          : obv.signal === 'ABOVE_EMA'
            ? 'Dòng tiền ủng hộ Tăng'
            : obv.signal === 'BELOW_EMA'
              ? 'Áp lực xả theo khối lượng'
              : 'Khối lượng đi ngang';
    const statusEn =
      obv.divergence === 'BULLISH'
        ? 'Bullish OBV divergence'
        : obv.divergence === 'BEARISH'
          ? 'Bearish OBV divergence'
          : obv.signal === 'ABOVE_EMA'
            ? 'OBV above EMA (accumulation)'
            : obv.signal === 'BELOW_EMA'
              ? 'OBV below EMA (distribution)'
              : 'OBV flat';
    pillars.push({
      id: 'volume',
      labelVi: 'Dòng tiền (OBV)',
      labelEn: 'Volume flow (OBV)',
      statusVi,
      statusEn,
      detailVi:
        bullObv
          ? 'Khối lượng tích luỹ OBV vượt trung bình — xác nhận có lực cầu thực tế nâng giá.'
          : bearObv
            ? 'Đường OBV nằm dưới EMA — khối lượng nghiêng về phía bán.'
            : 'Khối lượng chưa cho thấy sự đột biến rõ rệt theo một chiều.',
      detailEn:
        bullObv
          ? 'On-Balance Volume holds above its EMA — buying volume confirms moves.'
          : bearObv
            ? 'On-Balance Volume sits below its EMA — selling volume dominates.'
            : 'Volume flow is balanced without strong directional confirmation.',
      tone: obv.divergence === 'BULLISH' ? 'positive' : obv.divergence === 'BEARISH' ? 'negative' : bullObv ? 'positive' : bearObv ? 'negative' : 'neutral',
    });
  } else {
    pillars.push({
      id: 'volume',
      labelVi: 'Dòng tiền (OBV)',
      labelEn: 'Volume flow (OBV)',
      statusVi: 'Không có dữ liệu Vol',
      statusEn: 'No volume series',
      detailVi: 'Nguồn dữ liệu hiện tại chưa cung cấp đầy đủ khối lượng giao dịch để tính OBV.',
      detailEn: 'Volume history is unavailable for OBV confirmation.',
      tone: 'neutral',
    });
  }

  // 5. Swing Structure & Invalidation pillar
  const ms = tech?.marketStructure;
  const sup =
    close !== null
      ? ms?.supportZones.filter((z) => Number.isFinite(z) && z <= close).sort((a, b) => b - a)[0] ?? null
      : ms?.supportZones[0] ?? null;
  const res =
    close !== null
      ? ms?.resistanceZones.filter((z) => Number.isFinite(z) && z >= close).sort((a, b) => a - b)[0] ?? null
      : ms?.resistanceZones[0] ?? null;
  const bullInv = ms?.bullishInvalidationLevel ?? null;
  const bearInv = ms?.bearishInvalidationLevel ?? null;
  if (ms && ms.structurePattern && ms.structurePattern !== 'INSUFFICIENT_DATA') {
    const isHhHl = ms.structurePattern === 'HH_HL';
    const isLhLl = ms.structurePattern === 'LH_LL';
    pillars.push({
      id: 'structure',
      labelVi: 'Cấu trúc đỉnh / đáy',
      labelEn: 'Swing structure',
      statusVi: isHhHl ? 'Đỉnh cao hơn · Đáy cao hơn' : isLhLl ? 'Đỉnh thấp hơn · Đáy thấp hơn' : 'Đỉnh đáy đan xen',
      statusEn: isHhHl ? 'Higher Highs & Higher Lows' : isLhLl ? 'Lower Highs & Lower Lows' : 'Mixed swing structure',
      detailVi: isHhHl
        ? `Cấu trúc HH/HL giữ nguyên xu hướng tăng${bullInv !== null ? ` (mất cấu trúc nếu thủng ${nfmt(bullInv, 2)})` : ''}.`
        : isLhLl
          ? `Cấu trúc LH/LL xác nhận xu hướng giảm${bearInv !== null ? ` (phá vỡ nếu vượt ${nfmt(bearInv, 2)})` : ''}.`
          : 'Các nhịp sóng tăng giảm xen kẽ, thị trường đang tạo biên độ tích luỹ/phân phối.',
      detailEn: isHhHl
        ? `HH/HL structure supports uptrend${bullInv !== null ? ` (invalidated below ${nfmt(bullInv, 2)})` : ''}.`
        : isLhLl
          ? `LH/LL structure confirms downtrend${bearInv !== null ? ` (invalidated above ${nfmt(bearInv, 2)})` : ''}.`
          : 'Alternating swing highs/lows suggest consolidation.',
      tone: isHhHl ? 'positive' : isLhLl ? 'negative' : 'warning',
    });
  } else {
    pillars.push({
      id: 'structure',
      labelVi: 'Cấu trúc đỉnh / đáy',
      labelEn: 'Swing structure',
      statusVi: 'Chưa đủ dữ liệu',
      statusEn: 'Unavailable',
      detailVi: 'Chưa đủ nến đã xác nhận để xác định chuỗi đỉnh/đáy (HH/HL hay LH/LL).',
      detailEn: 'Insufficient confirmed swing pivots for HH/HL vs LH/LL classification.',
      tone: 'neutral',
    });
  }

  // Final Regime Classification
  if (activeTfs.length === 0 && close === null) {
    return {
      regime: 'UNAVAILABLE',
      direction: 'unavailable',
      clarityScore: null,
      alignedCount: 0,
      availableTimeframes: 0,
      hasMtfConflict: false,
      labelVi: 'Chưa đủ dữ liệu xu hướng',
      labelEn: 'Trend data unavailable',
      headlineVi: `${input.symbol}: Chưa đủ nến lịch sử để đánh giá xu hướng đa khung.`,
      headlineEn: `${input.symbol}: Insufficient historical candles for multi-timeframe trend verdict.`,
      guidanceVi: 'Cần đồng bộ hoặc nạp tệp CSV nến ngày (D1) để hệ thống tính MA, ADX và cấu trúc xu hướng.',
      guidanceEn: 'Sync or import D1 candle history to compute MA, ADX, and trend structure.',
      timeframeReadings,
      pillars,
      levels: { support: sup, resistance: res, bullishInvalidation: bullInv, bearishInvalidation: bearInv },
    };
  }

  const adxWeakFlag = adx !== null && adx < 20;
  const adxStrongFlag = adx !== null && adx >= 25;
  const isBullStructure = ms?.structurePattern === 'HH_HL';
  const isBearStructure = ms?.structurePattern === 'LH_LL';
  let regime: TrendRegimeCode;
  let direction: TrendDirection;

  if (weeklyDir === 'up' && dailyDir === 'down') {
    regime = 'PULLBACK_IN_UPTREND';
    direction = 'flat';
  } else if (weeklyDir === 'down' && dailyDir === 'up') {
    regime = 'RELIEF_RALLY_IN_DOWNTREND';
    direction = 'flat';
  } else if (upTfs >= 2 && maScore >= 0.8 && (upTfs >= 3 || isBullStructure || adxStrongFlag)) {
    regime = 'STRONG_UPTREND';
    direction = 'up';
  } else if (downTfs >= 2 && maScore <= -0.8 && (downTfs >= 3 || isBearStructure || adxStrongFlag)) {
    regime = 'STRONG_DOWNTREND';
    direction = 'down';
  } else if ((upTfs > downTfs && dailyDir === 'up') || maScore >= 0.5) {
    regime = 'MODERATE_UPTREND';
    direction = 'up';
  } else if ((downTfs > upTfs && dailyDir === 'down') || maScore <= -0.5) {
    regime = 'MODERATE_DOWNTREND';
    direction = 'down';
  } else if (dailyState?.phase === 'PHASE_1_ACCUMULATION' || dailyState?.phase === 'PHASE_2_EARLY_RECOVERY') {
    regime = 'ACCUMULATION_TRANSITION';
    direction = 'flat';
  } else if (adxWeakFlag || flatTfs >= 1 || primaryHigherDir === 'flat') {
    regime = 'SIDEWAYS_RANGE';
    direction = 'flat';
  } else {
    regime = 'SIDEWAYS_RANGE';
    direction = 'flat';
  }

  // Clarity score 0..100
  const mtfAgreementRatio = activeTfs.length > 0 ? Math.max(upTfs, downTfs) / activeTfs.length : 0.5;
  const maComponent = Math.abs(maScore);
  const adxComponent = adx !== null ? Math.min(1, Math.max(0, (adx - 12) / 25)) : 0.45;
  const conflictPenalty = hasMtfConflict ? 0.25 : 0;
  const clarityScore = Math.max(
    0,
    Math.min(100, Math.round((0.45 * mtfAgreementRatio + 0.35 * maComponent + 0.2 * adxComponent - conflictPenalty) * 100))
  );

  const alignedCount = direction === 'up' ? upTfs : direction === 'down' ? downTfs : flatTfs;

  const REGIME_TEXT: Record<
    Exclude<TrendRegimeCode, 'UNAVAILABLE'>,
    { labelVi: string; labelEn: string; headlineVi: string; headlineEn: string; guidanceVi: string; guidanceEn: string }
  > = {
    STRONG_UPTREND: {
      labelVi: 'Xu hướng Tăng bền vững',
      labelEn: 'Strong Uptrend',
      headlineVi: `${input.symbol}: Đồng thuận Tăng rõ nét (${upTfs}/${activeTfs.length} khung) phía trên các đường MA chủ chốt.`,
      headlineEn: `${input.symbol}: Confirmed Uptrend (${upTfs}/${activeTfs.length} timeframes) above key moving averages.`,
      guidanceVi: 'Cấu trúc tăng còn nguyên vẹn; ưu tiên quan sát các nhịp kiểm tra lại hỗ trợ/EMA20 thay vì mua đuổi khi RSI cao.',
      guidanceEn: 'Uptrend intact; monitor pullbacks toward support/EMA20 rather than chasing stretched highs.',
    },
    MODERATE_UPTREND: {
      labelVi: 'Xu hướng Tăng vừa phải',
      labelEn: 'Moderate Uptrend',
      headlineVi: `${input.symbol}: Nghiêng Tăng trên khung chính nhưng một số chỉ báo/khung chưa đồng pha hoàn toàn.`,
      headlineEn: `${input.symbol}: Moderately Bullish bias, though secondary signals remain mixed.`,
      guidanceVi: 'Xu hướng đang nghiêng lên nhưng sức mạnh chưa đạt cực đại; theo dõi mốc hỗ trợ gần để kiểm chứng lực cầu.',
      guidanceEn: 'Bias tilts upward with moderate conviction; watch nearest support to confirm demand.',
    },
    PULLBACK_IN_UPTREND: {
      labelVi: 'Điều chỉnh ngắn hạn trong Xu hướng Tăng',
      labelEn: 'Pullback in Uptrend',
      headlineVi: `${input.symbol}: Khung Tuần vẫn Tăng nhưng khung Ngày đang điều chỉnh giảm — pha kiểm tra lại hỗ trợ.`,
      headlineEn: `${input.symbol}: Weekly trend remains Bullish while Daily pulls back — support retest phase.`,
      guidanceVi: 'Cẩn thận bẫy bán theo nhịp giảm ngắn hạn; quan sát phản ứng giá tại hỗ trợ hoặc chờ khung Ngày đảo chiều lên lại.',
      guidanceEn: 'Avoid chasing short-term weakness against the Weekly uptrend; watch for Daily stabilization.',
    },
    RELIEF_RALLY_IN_DOWNTREND: {
      labelVi: 'Nhịp hồi kỹ thuật trong Xu hướng Giảm',
      labelEn: 'Relief Rally in Downtrend',
      headlineVi: `${input.symbol}: Khung Ngày bật hồi lên nhưng khung Tuần vẫn Giảm — rủi ro đảo chiều xuống tại kháng cự.`,
      headlineEn: `${input.symbol}: Daily bounce inside a Weekly Downtrend — watch overhead resistance.`,
      guidanceVi: 'Nhịp tăng hiện tại có tính chất hồi kỹ thuật ngược xu hướng lớn; chỉ xác nhận đảo chiều nếu giá vượt mốc vô hiệu hoá giảm.',
      guidanceEn: 'Current strength counters the larger downtrend; structural reversal requires reclaiming invalidation.',
    },
    MODERATE_DOWNTREND: {
      labelVi: 'Xu hướng Giảm vừa phải',
      labelEn: 'Moderate Downtrend',
      headlineVi: `${input.symbol}: Áp lực Giảm chiếm ưu thế, giá vẫn nằm dưới các đường trung bình quan trọng.`,
      headlineEn: `${input.symbol}: Moderately Bearish structure beneath key moving averages.`,
      guidanceVi: 'Lực bán đang nhỉnh hơn; cần theo dõi các vùng kháng cự gần và tránh bắt đáy sớm khi chưa có phân kỳ rõ.',
      guidanceEn: 'Supply remains heavier than demand; watch resistance levels and avoid catching falling knives early.',
    },
    STRONG_DOWNTREND: {
      labelVi: 'Xu hướng Giảm mạnh',
      labelEn: 'Strong Downtrend',
      headlineVi: isBearStructure
        ? `${input.symbol}: Đồng thuận Giảm rõ rệt (${downTfs}/${activeTfs.length} khung) với cấu trúc đỉnh/đáy thấp dần.`
        : `${input.symbol}: Đồng thuận Giảm rõ rệt (${downTfs}/${activeTfs.length} khung) dưới toàn bộ cụm đường MA chủ chốt.`,
      headlineEn: `${input.symbol}: Confirmed Downtrend (${downTfs}/${activeTfs.length} timeframes) with bearish structure.`,
      guidanceVi: 'Bên bán kiểm soát hoàn toàn xu hướng; không nên dự đoán đáy trước khi cấu trúc giảm hoặc mốc vô hiệu hoá bị phá vỡ.',
      guidanceEn: 'Sellers control trend momentum; wait for structural LH/LL or invalidation break before calling a bottom.',
    },
    ACCUMULATION_TRANSITION: {
      labelVi: 'Tích luỹ / Chuyển pha',
      labelEn: 'Accumulation / Transition',
      headlineVi: `${input.symbol}: Giá đang đi ngang tích luỹ hoặc chuyển pha từ vùng đáy — xu hướng mới chưa bứt phá rõ.`,
      headlineEn: `${input.symbol}: Consolidating in an accumulation/transition zone awaiting breakout confirmation.`,
      guidanceVi: 'Thị trường nén biên độ; chờ nến đóng cửa phá vỡ rõ kháng cự hoặc hỗ trợ kèm khối lượng để xác nhận pha mới.',
      guidanceEn: 'Volatility is compressing; wait for a clean breakout above resistance or breakdown below support.',
    },
    SIDEWAYS_RANGE: {
      labelVi: 'Đi ngang trong biên độ',
      labelEn: 'Sideways / Range-bound',
      headlineVi: `${input.symbol}: Thị trường thiếu xu hướng rõ ràng${adx !== null && adx < 20 ? ` (ADX=${nfmt(adx, 1)} < 20)` : ''}, dao động giằng co trong biên độ.`,
      headlineEn: `${input.symbol}: Range-bound / choppy regime${adx !== null && adx < 20 ? ` (ADX=${nfmt(adx, 1)} < 20)` : ''}.`,
      guidanceVi: 'Các chiến lược bám xu hướng (trend-following) dễ bị quét hai đầu trong pha đi ngang; ưu tiên quan sát hai biên hỗ trợ – kháng cự.',
      guidanceEn: 'Trend-following setups suffer whipsaws in sideways markets; focus on range boundaries.',
    },
  };

  const text = REGIME_TEXT[regime];

  return {
    regime,
    direction,
    clarityScore,
    alignedCount,
    availableTimeframes: activeTfs.length,
    hasMtfConflict,
    ...text,
    timeframeReadings,
    pillars,
    levels: {
      support: sup,
      resistance: res,
      bullishInvalidation: bullInv,
      bearishInvalidation: bearInv,
    },
  };
}

// -----------------------------------------------------------------------------
// Market-Wide Trend Regime & Sector Breadth Aggregator
// -----------------------------------------------------------------------------

export interface SectorBreadthRow {
  category: string;
  total: number;
  up: number;
  down: number;
  flat: number;
  unavailable: number;
  bias: 'BULLISH' | 'BEARISH' | 'MIXED' | 'UNAVAILABLE';
}

export interface TrendLeaderItem {
  instrumentId: string;
  exchangeSymbol: string;
  nameVi: string;
  nameEn: string;
  direction: 'up' | 'down';
  clarityScore: number;
  labelVi: string;
  labelEn: string;
}

export interface MarketTrendBreadthSummary {
  total: number;
  analyzed: number;
  up: number;
  down: number;
  flat: number;
  unavailable: number;
  upSharePct: number;
  downSharePct: number;
  flatSharePct: number;
  regimeLabelVi: string;
  regimeLabelEn: string;
  regimeTone: 'positive' | 'negative' | 'warning' | 'neutral';
  sectors: SectorBreadthRow[];
  topUptrends: TrendLeaderItem[];
  topDowntrends: TrendLeaderItem[];
}

const SECTOR_ORDER = ['AGRICULTURE', 'SOFT_COMMODITIES', 'METALS', 'ENERGY'] as const;

export function summarizeMarketTrendBreadth(scorecards: readonly Scorecard[]): MarketTrendBreadthSummary {
  let up = 0;
  let down = 0;
  let flat = 0;
  let unavailable = 0;

  const bySector = new Map<string, { total: number; up: number; down: number; flat: number; unavailable: number }>();
  for (const s of SECTOR_ORDER) {
    bySector.set(s, { total: 0, up: 0, down: 0, flat: 0, unavailable: 0 });
  }

  const leaders: TrendLeaderItem[] = [];

  for (const sc of scorecards) {
    const tr = resolveInstrumentTrend({ scorecard: sc, changePct: sc.price.changePct });
    if (tr.direction === 'up') up++;
    else if (tr.direction === 'down') down++;
    else if (tr.direction === 'flat') flat++;
    else unavailable++;

    const bucket = bySector.get(sc.category) ?? { total: 0, up: 0, down: 0, flat: 0, unavailable: 0 };
    bucket.total++;
    if (tr.direction === 'up') bucket.up++;
    else if (tr.direction === 'down') bucket.down++;
    else if (tr.direction === 'flat') bucket.flat++;
    else bucket.unavailable++;
    bySector.set(sc.category, bucket);

    if ((tr.direction === 'up' || tr.direction === 'down') && sc.overall.trendClarity.score !== null) {
      leaders.push({
        instrumentId: sc.instrumentId,
        exchangeSymbol: sc.exchangeSymbol,
        nameVi: sc.vietnameseName ?? sc.productName,
        nameEn: sc.productName,
        direction: tr.direction,
        clarityScore: sc.overall.trendClarity.score,
        labelVi: tr.labelVi,
        labelEn: tr.labelEn,
      });
    }
  }

  const analyzed = up + down + flat;
  const upSharePct = analyzed > 0 ? Math.round((up / analyzed) * 100) : 0;
  const downSharePct = analyzed > 0 ? Math.round((down / analyzed) * 100) : 0;
  const flatSharePct = analyzed > 0 ? Math.max(0, 100 - upSharePct - downSharePct) : 0;

  let regimeLabelVi = 'Chưa đủ dữ liệu phân tích xu hướng';
  let regimeLabelEn = 'Insufficient trend data';
  let regimeTone: MarketTrendBreadthSummary['regimeTone'] = 'neutral';

  if (analyzed > 0) {
    if (upSharePct >= 60) {
      regimeLabelVi = `Xu hướng Tăng chiếm ưu thế (${up}/${analyzed} mã có dữ liệu)`;
      regimeLabelEn = `Broad Bullish bias (${up}/${analyzed} analyzed)`;
      regimeTone = 'positive';
    } else if (downSharePct >= 60) {
      regimeLabelVi = `Xu hướng Giảm chiếm ưu thế (${down}/${analyzed} mã có dữ liệu)`;
      regimeLabelEn = `Broad Bearish bias (${down}/${analyzed} analyzed)`;
      regimeTone = 'negative';
    } else {
      regimeLabelVi = `Thị trường phân hoá theo nhóm (${up} Tăng · ${down} Giảm · ${flat} Đi ngang)`;
      regimeLabelEn = `Divided / rotational market (${up} Up · ${down} Down · ${flat} Sideways)`;
      regimeTone = 'warning';
    }
  }

  const sectors: SectorBreadthRow[] = Array.from(bySector.entries())
    .filter(([, b]) => b.total > 0)
    .map(([category, b]) => {
      const active = b.up + b.down + b.flat;
      const bias: SectorBreadthRow['bias'] =
        active === 0
          ? 'UNAVAILABLE'
          : b.up > b.down && b.up >= Math.ceil(active / 2)
            ? 'BULLISH'
            : b.down > b.up && b.down >= Math.ceil(active / 2)
              ? 'BEARISH'
              : 'MIXED';
      return { category, ...b, bias };
    });

  const topUptrends = leaders
    .filter((l) => l.direction === 'up')
    .sort((a, b) => b.clarityScore - a.clarityScore)
    .slice(0, 3);

  const topDowntrends = leaders
    .filter((l) => l.direction === 'down')
    .sort((a, b) => b.clarityScore - a.clarityScore)
    .slice(0, 3);

  return {
    total: scorecards.length,
    analyzed,
    up,
    down,
    flat,
    unavailable,
    upSharePct,
    downSharePct,
    flatSharePct,
    regimeLabelVi,
    regimeLabelEn,
    regimeTone,
    sectors,
    topUptrends,
    topDowntrends,
  };
}

// -----------------------------------------------------------------------------
// Market-Wide Multi-Timeframe Matrix & Scanner Trend Alignment Helpers
// -----------------------------------------------------------------------------

export type MtfMatrixFilter =
  | 'ALL'
  | 'ALIGNED_UP'
  | 'PULLBACK_UP'
  | 'RELIEF_DOWN'
  | 'ALIGNED_DOWN'
  | 'SIDEWAYS';

export function evaluateCycleSummaryMtf(summary: CommodityCycleSummary): TrendConsensusResult {
  const dirs = summary.mtfDirections;
  const m = summary.mtfMetrics;
  const tfList: CycleTimeframeKey[] = ['MONTHLY', 'WEEKLY', 'DAILY', 'H4'];

  const timeframes = {} as Record<CycleTimeframeKey, MultiTimeframeCycleState>;
  for (const tf of tfList) {
    const td = dirs?.[tf] ?? 'UNAVAILABLE';
    const available = td !== 'UNAVAILABLE';
    const isDaily = tf === 'DAILY';
    timeframes[tf] = {
      timeframe: tf,
      available,
      candleCount: available ? 60 : 0,
      phase: available ? summary.cyclePhase : 'DATA_UNAVAILABLE',
      trendDirection: td,
      lastClose: isDaily ? (m?.dailyClose ?? (available ? (summary.quote.price ?? null) : null)) : null,
      ema20: isDaily ? (m?.dailyEma20 ?? null) : null,
      ema50: isDaily ? (m?.dailyEma50 ?? null) : null,
      ema200: isDaily ? (m?.dailyEma200 ?? null) : null,
      rsi14: isDaily ? (m?.dailyRsi14 ?? null) : null,
      macdHist: isDaily ? (m?.dailyMacdHist ?? null) : null,
      atrPct: null,
      percentile10Y: summary.percentile10Y,
      bbWidthRatio: null,
      volumeRatio: null,
      summary: '',
    };
  }

  return evaluateTrendConsensus({
    symbol: summary.instrument.exchangeSymbol,
    timeframes,
    technical: null,
    cotIndex: summary.cotIndex,
  });
}

export function matchesMtfMatrixFilter(consensus: TrendConsensusResult, filter: MtfMatrixFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'ALIGNED_UP') {
    return consensus.regime === 'STRONG_UPTREND' || consensus.regime === 'MODERATE_UPTREND';
  }
  if (filter === 'PULLBACK_UP') {
    return consensus.regime === 'PULLBACK_IN_UPTREND';
  }
  if (filter === 'RELIEF_DOWN') {
    return consensus.regime === 'RELIEF_RALLY_IN_DOWNTREND';
  }
  if (filter === 'ALIGNED_DOWN') {
    return consensus.regime === 'STRONG_DOWNTREND' || consensus.regime === 'MODERATE_DOWNTREND';
  }
  return consensus.regime === 'SIDEWAYS_RANGE' || consensus.regime === 'ACCUMULATION_TRANSITION';
}

export type SetupTrendAlignment = 'ALIGNED' | 'COUNTER_TREND' | 'SIDEWAYS' | 'UNKNOWN';

export function classifySetupTrendAlignment(
  setupDirection: string,
  trendDirection: TrendDirection
): SetupTrendAlignment {
  const dir = setupDirection.toUpperCase();
  if (trendDirection === 'unavailable') return 'UNKNOWN';
  if (trendDirection === 'flat') return 'SIDEWAYS';
  if (dir === 'LONG') return trendDirection === 'up' ? 'ALIGNED' : 'COUNTER_TREND';
  if (dir === 'SHORT') return trendDirection === 'down' ? 'ALIGNED' : 'COUNTER_TREND';
  return 'UNKNOWN';
}

