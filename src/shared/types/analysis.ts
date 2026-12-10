import type { DataQualityStatus, SourceQualityLabel } from './market';
import type { TrendReasonCode } from '../utils/trendReason';
import type { ExchangeCode, InstrumentDefinition, ProductCategory, Timeframe, TradingStyle } from './instrument';

export type MarketDirection = 'BULLISH' | 'BEARISH' | 'SIDEWAYS' | 'UNCERTAIN';

export type StrategyId =
  | 'TREND_FOLLOWING'
  | 'EMA_PULLBACK'
  | 'BREAKOUT'
  | 'RANGE_TRADING'
  | 'SR_REVERSAL'
  | 'RSI_REVERSAL'
  | 'MACD_MOMENTUM'
  | 'ATR_VOLATILITY_BREAKOUT'
  | 'TSMOM_12M'
  | 'DONCHIAN_BREAKOUT'
  | 'TREND_VOTE';

export interface StrategyDefinition {
  id: StrategyId;
  name: string;
  applicableTimeframes: Timeframe[];
  requiredIndicators: string[];
  entryConditions: string;
  exitConditions: string;
  stopLossLogic: string;
  takeProfitLogic: string;
  invalidationConditions: string;
}

/** Data block ids the AI research summary may cite (T20). */
export type AiDataInputId = 'SPEC' | 'QUOTE' | 'TECHNICAL' | 'COT';

/** Market-data quality label, or the verification status for reference data (contract spec). */
type AiInputQuality = DataQualityStatus | 'VERIFIED' | 'UNVERIFIED';

/** One block of server-held data handed to the model, with its quality label and as-of time. */
export interface AiDataInput {
  id: AiDataInputId;
  quality: AiInputQuality;
  /** e.g. 'UNOFFICIAL' for Yahoo-sourced quotes. */
  sourceQuality: SourceQualityLabel | null;
  source: string;
  /** Market/report as-of timestamp (UTC ISO-8601 or YYYY-MM-DD), null when unknown. */
  asOf: string | null;
  note: string | null;
  /** null when the block is UNAVAILABLE (nothing was sent to the model for it). */
  data: Record<string, unknown> | null;
}

export type AiUnavailableReason =
  | 'NO_API_KEY'
  | 'NO_VERIFIED_DATA'
  | 'MODEL_TIMEOUT'
  | 'MODEL_RATE_LIMITED'
  | 'MODEL_ERROR'
  | 'INVALID_MODEL_OUTPUT';

export type AiLanguage = 'vi' | 'en';

/**
 * AI Analyst output in research-summary mode (decision D3): no actions, levels or confidence —
 * only a summary, sourced key facts, risks and data gaps over verified server-side data.
 */
export interface AiResearchSummary {
  status: 'OK' | 'UNAVAILABLE';
  unavailableReason: AiUnavailableReason | null;
  instrument: string;
  timeframe: Timeframe;
  language: AiLanguage;
  generatedAt: string;
  model: string | null;
  summary: string;
  keyFacts: Array<{ statement: string; sourceRefs: AiDataInputId[] }>;
  risks: string[];
  dataGaps: string[];
  inputs: AiDataInput[];
  /** Server-side post-check: sentences with recommendation language are removed, never shown. */
  postCheck: {
    flagged: boolean;
    removedSentences: number;
    matchedTerms: string[];
    droppedUnsourcedFacts: number;
  };
}

export interface TradeScannerOpportunity {
  instrument: string;
  exchange: ExchangeCode;
  category: ProductCategory;
  tradingStyle: TradingStyle;
  timeframe: Timeframe;
  marketPrice: number | null;
  marketTimestamp: string | null;
  direction: 'LONG' | 'SHORT' | 'NONE';
  strategy: StrategyId;
  setupQualityScore: number | null;
  entryZone: [number, number] | null;
  stopLoss: number | null;
  takeProfitLevels: number[];
  riskReward: number | null;
  dataQuality: DataQualityStatus;
  confirmationStatus: 'CONFIRMED' | 'PENDING' | 'INVALIDATED' | 'UNAVAILABLE';
  invalidationCondition: string;
}

export type FundamentalDatasetCategory =
  | 'USDA_WASDE'
  | 'USDA_CROP'
  | 'EIA_INVENTORIES'
  | 'CFTC_COT'
  | 'ICE_STOCKS'
  | 'GLOBAL_SD'
  | 'SEASONAL'
  | 'WEATHER_RISK'
  | 'MACRO';

export interface FundamentalMacroRecord {
  id: string;
  dataset: string;
  source: string;
  publicationTimestamp: string;
  /** Observation period / "as-of" date (YYYY-MM-DD), separated from publicationTimestamp to prevent look-ahead bias. */
  observationDate?: string;
  dataPeriod: string;
  category?: FundamentalDatasetCategory;
  relatedSymbols?: string[];
  actualValue: number | string | null;
  previousValue: number | string | null;
  forecastValue: number | string | null;
  unit: string;
  revisionStatus: 'PRELIMINARY' | 'FINAL' | 'REVISED';
  impactAssessment: MarketDirection;
  freshnessStatus?: DataQualityStatus;
  /** Number of calendar days between observationDate and publicationTimestamp. */
  releaseLagDays?: number;
}

// ---------------------------------------------------------------------------------------------
// Trend outlook (T1): rule-based trend vote + historical base rates + expected range + key levels.
// Education only: describes what happened after similar setups, never a prediction or advice.
// ---------------------------------------------------------------------------------------------

export type TrendRuleId = 'PRICE_VS_EMA50' | 'PRICE_VS_EMA200' | 'EMA20_SLOPE' | 'ADX_DI' | 'MACD_SIGNAL' | 'DONCHIAN_20' | 'TSMOM_12M';
export type TrendRuleDirection = 'up' | 'down' | 'flat' | 'na';
export type TrendLabel = 'UP' | 'DOWN' | 'SIDEWAYS';
export type TrendStrength = 'weak' | 'moderate' | 'strong';

export interface TrendRuleResult {
  id: TrendRuleId;
  direction: TrendRuleDirection;
  /** Raw measured value behind the vote (ratio, slope in ATR units, ADX, histogram, channel position, 12m return). Null when n/a. */
  value: number | null;
}

export interface TrendVote {
  rules: TrendRuleResult[];
  ups: number;
  downs: number;
  flats: number;
  availableRules: number;
  /** ups - downs over available rules. */
  score: number;
  label: TrendLabel;
  strength: TrendStrength;
}

export interface ForwardStats {
  /** Forward horizon in bars. */
  horizon: number;
  /** Number of past bars with a full forward window. */
  n: number;
  /** Share of those windows that ended higher, 0..100. */
  pctUp: number | null;
  /** Percentile outcomes expressed as % price change (converted from log returns). */
  medianPct: number | null;
  p10Pct: number | null;
  p90Pct: number | null;
  /** n < 30: too few samples to trust. */
  lowSample: boolean;
}

export interface BaseRateSet {
  h5: ForwardStats;
  h20: ForwardStats;
}

export interface TrendBaseRates {
  bucket: TrendLabel;
  /** Past bars that had the same vote bucket as now. */
  conditional: BaseRateSet;
  /** All past bars, regardless of vote ("normal"). */
  unconditional: BaseRateSet;
  /** Forward windows of neighbouring bars overlap, so the effective sample is smaller than n. */
  overlappingWindows: true;
  /** Computed on the same history the rules were tuned on; no out-of-sample test. */
  inSampleOnly: true;
}

export interface RangeBand {
  horizon: number;
  sigma1Low: number;
  sigma1High: number;
  sigma2Low: number;
  sigma2High: number;
}

export interface TrendExpectedRange {
  /** Centre of the bands (last closed price). Direction-neutral. */
  center: number;
  atr14: number | null;
  /** Stdev of the last 20 log returns (per bar), null when not enough bars. */
  realizedVol20: number | null;
  /** Bands from ATR(14) with sqrt-time scaling; null when ATR unavailable. */
  atrBands: RangeBand[] | null;
  /** Bands from 20-bar realized volatility with sqrt-time scaling. */
  realizedBands: RangeBand[] | null;
}

export interface TrendKeyLevels {
  lastSwingHigh: { price: number; timestamp: string } | null;
  lastSwingLow: { price: number; timestamp: string } | null;
  /** Classic pivots computed from the last closed bar. */
  pivots: { pivot: number; r1: number; r2: number; r3: number; s1: number; s2: number; s3: number } | null;
}

export interface TrendOutlook {
  symbol: string;
  exchange: string;
  timeframe: Timeframe;
  status: DataQualityStatus;
  reason?: string;
  /** Stable machine code for `reason` (English text is for logs); the UI translates it. */
  reasonCode?: TrendReasonCode;
  candleCount: number;
  completeCandleCount: number;
  hasIncompleteTrailingCandle: boolean;
  lastTimestamp: string | null;
  lastClose: number | null;
  /** Bars used for the 12-month momentum rule at this timeframe. */
  tsmomLookbackBars: number;
  vote: TrendVote | null;
  baseRates: TrendBaseRates | null;
  expectedRange: TrendExpectedRange | null;
  keyLevels: TrendKeyLevels | null;
  /** Probable roll-gap check for unadjusted continuous series (D1 only); null when not run. */
  rollCheck?: TrendRollCheck | null;
  /** Latest quote vs last D1 close near a roll date (the live price already follows the next contract). */
  liveRollGap?: TrendLiveRollGap | null;
}

/** Live gap between the latest quote and the last D1 close that is explained by a nearby contract roll. */
export interface TrendLiveRollGap {
  quotePrice: number;
  lastClose: number;
  /** (quote - last close) / last close, in percent. */
  diffPct: number;
  /** Nearest exchange roll date (YYYY-MM-DD) within the tolerance window. */
  rollDate: string;
}

/** One removed probable roll gap (ratio back-adjustment zeroes that day's return). */
export interface TrendRollGap {
  timestamp: string;
  returnPct: number;
}

/** Estimate of how much contract-roll jumps in an unadjusted continuous series affect the base rates. */
export interface TrendRollCheck {
  method: 'EXPIRY_WINDOW_OUTLIER';
  windowBars: number;
  zThreshold: number;
  rollsInRange: number;
  outliers: number;
  outliersInWindows: number;
  windowShare: number;
  concentration: number | null;
  applied: boolean;
  gaps: TrendRollGap[];
  /** Base rates recomputed on the gap-removed series (same bucket rule); null when nothing was removed. */
  adjustedBaseRates: TrendBaseRates | null;
  /** Vote label on the gap-removed series at the last bar. */
  adjustedLabel: TrendLabel | null;
  /** true: the headline vote/base rates of the outlook are the gap-removed ones (rollCheck.applied and enough rules). */
  headlineAdjusted?: boolean;
  /** Label on the raw (unadjusted) series; shown as "not roll-adjusted" when the headline is adjusted. */
  rawLabel?: TrendLabel | null;
}

export interface TrendOutlookResponse {
  instrument: InstrumentDefinition;
  outlook: TrendOutlook;
  origin: 'SQLITE' | 'MEMORY' | 'NONE';
  source: string | null;
}

// ---------------------------------------------------------------------------------------------
// Trend board: the trend outlook for every instrument at once (education only, no advice).
// ---------------------------------------------------------------------------------------------

export interface TrendBoardRow {
  symbol: string;
  exchange: string;
  name: string;
  timeframe: Timeframe;
  /** false: no usable verified candles; `reason` says why and no number is invented. */
  hasData: boolean;
  reason: string | null;
  reasonCode?: TrendReasonCode | null;
  status: DataQualityStatus;
  /** 'UNOFFICIAL' for Yahoo-derived series, else null. */
  sourceQuality: 'UNOFFICIAL' | null;
  source: string | null;
  /** The series is a continuous front-month without roll adjustment (roll gaps can distort momentum and base rates). */
  rollUnadjusted: boolean;
  /** true: vote/base rates are on the roll-gap-removed series (headline). `rawLabel` is the unadjusted label. */
  rollAdjusted?: boolean;
  rawLabel?: TrendLabel | null;
  completeCandleCount: number;
  lastClose: number | null;
  lastTimestamp: string | null;
  vote: TrendVote | null;
  baseRates: TrendBaseRates | null;
  /** conditional pctUp minus unconditional pctUp at 5 / 20 bars, in percentage points. Null when either is missing. */
  edgeH5: number | null;
  edgeH20: number | null;
  /** ATR(14) +-1 sigma band at 20 bars (direction-neutral). */
  band20: { low: number; high: number } | null;
  swingHigh: number | null;
  swingLow: number | null;
}

export interface TrendBoardResponse {
  timeframe: Timeframe;
  asOf: string;
  stale: boolean;
  /** true when `refresh=1` was ignored because the previous forced refresh was too recent (cached rows served). */
  refreshThrottled?: boolean;
  rows: TrendBoardRow[];
}
