import type { AppModuleId } from '../../../../shared/types/risk';
import type { DiagramId } from '../diagrams/ids';

export interface Source {
  label: string;
  url: string;
}

export interface QuizQuestion {
  q: string;
  options: string[];
  /** Index of the correct option. */
  answer: number;
  why: string;
}

export type CalculatorId = 'tick-pnl' | 'margin-leverage' | 'position-sizing' | 'roll-cost' | 'margin-call' | 'curve-quiz' | 'fx-convert' | 'order' | 'margin-sim';

/** A worked example whose numbers are computed at render time with learnMath from the verified instrument spec. */
export type ExampleCalc =
  | { kind: 'tickPnl'; instrumentId: string; priceMove: number; contracts: number }
  | { kind: 'leverage'; instrumentId: string; price: number; marginUsd: number; movePct: number }
  | { kind: 'roll'; instrumentId: string; near: number; far: number; contracts: number }
  | { kind: 'sizing'; instrumentId: string; equity: number; riskPct: number; stop: number; costs: number }
  | { kind: 'marginCall'; instrumentId: string; initial: number; maintenance: number; contracts: number }
  | { kind: 'swing'; instrumentId: string; entry: number; atr: number; atrMult: number; equity: number; riskPct: number; costs: number; exit: number };

export interface Lesson {
  id: string;
  title: string;
  /** Mục tiêu. */
  objective: string;
  /** Short plain-Vietnamese paragraphs. */
  body: string[];
  example?: { caption: string; calc: ExampleCalc };
  /** Free-text illustrative example (no spec numbers). */
  textExample?: string;
  /** Extra worked scenarios shown as titled cards. */
  examples?: { title: string; text: string }[];
  /** "Ghi nhớ" box. */
  remember: string[];
  quiz: QuizQuestion[];
  links?: { module: AppModuleId; label: string }[];
  sources: Source[];
  /** Instrument ids whose verified specs are displayed from the app's instrument master. */
  instrumentIds?: string[];
  calculator?: CalculatorId;
  /** Interactive research checklist (progress saved in localStorage). */
  checklist?: { text: string; module?: AppModuleId; moduleLabel?: string }[];
  /** Statements that must be re-verified with MXV / the broker. */
  uncertain?: string[];
  /** Curated videos from reputable sources (verified to exist). */
  videos?: LessonVideo[];
  /** Extra inline figures (keys of diagrams/group{A,B,C,D}.tsx), shown after the body in order. */
  figures?: string[];
  /**
   * Optional placement: figure id → body paragraph index after which it renders inline.
   * Figures not listed here keep the default position after the body.
   */
  figureAt?: Record<string, number>;
  /** Inline SVG diagram shown after the body. */
  diagram?: DiagramId;
  /** Collapsible "Kiến thức chuyên sâu" sections: content of lessons merged into this one. */
  deep?: DeepSection[];
}

export interface DeepSection {
  title: string;
  body: string[];
  figures?: string[];
  figureAt?: Record<string, number>;
  textExample?: string;
  example?: { caption: string; calc: ExampleCalc };
  diagram?: DiagramId;
}

export interface Level {
  id: string;
  number: number;
  title: string;
  goal: string;
  lessons: Lesson[];
}

/** Light lesson record kept in the Academy index (no body / quiz / figures). Generated, see genIndex.ts. */
export interface LessonMeta {
  id: string;
  title: string;
  objective: string;
  quizCount: number;
  /** Estimated reading time in minutes (same formula as estimateLessonReadMinutes). */
  minutes: number;
  instrumentIds?: string[];
}

export interface LevelMeta {
  id: string;
  number: number;
  title: string;
  goal: string;
  lessons: LessonMeta[];
}

/**
 * Quiz helper. Authors list the correct option anywhere (usually first); the options are then shuffled
 * deterministically (seeded by the question text) so the right answer is not always in the same place,
 * yet stays stable between renders and sessions.
 */
export const q = (question: string, options: string[], answer: number, why: string): QuizQuestion => {
  let h = 2166136261;
  for (let i = 0; i < question.length; i++) h = Math.imul(h ^ question.charCodeAt(i), 16777619) >>> 0;
  const order = options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    const j = h % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { q: question, options: order.map((i) => options[i]), answer: order.indexOf(answer), why };
};

export const SRC = {
  cmeEdu: { label: 'CME Group – Education', url: 'https://www.cmegroup.com/education.html' },
  cmeAg: { label: 'CME Group – Nông sản', url: 'https://www.cmegroup.com/markets/agriculture.html' },
  cmeEnergy: { label: 'CME Group – Năng lượng', url: 'https://www.cmegroup.com/markets/energy.html' },
  cmeMetals: { label: 'CME Group – Kim loại', url: 'https://www.cmegroup.com/markets/metals.html' },
  ice: { label: 'ICE (theice.com)', url: 'https://www.theice.com' },
  mxv: { label: 'MXV – mxv.com.vn', url: 'https://mxv.com.vn' },
  mxvOverview: { label: 'MXV – tổng quan', url: 'https://en.mxv.com.vn/overview.html' },
  mxvMargin: { label: 'MXV – bảng ký quỹ', url: 'https://en.mxv.com.vn/trading/margin.html' },
  finhay: { label: 'Quy định giao dịch HHPS (thành viên Finhay)', url: 'https://www.finhay.com.vn/quy-dinh-giao-dich-hang-hoa-phai-sinh' },
  cftc: { label: 'CFTC – Commitments of Traders', url: 'https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm' },
  cftcLegacyNotes: { label: 'CFTC – Legacy COT Explanatory Notes', url: 'https://www.cftc.gov/MarketReports/CommitmentsofTraders/ExplanatoryNotes/index.htm' },
  cftcDisaggNotes: { label: 'CFTC – Disaggregated COT Explanatory Notes', url: 'https://www.cftc.gov/MarketReports/CommitmentsofTraders/DisaggregatedExplanatoryNotes/index.htm' },
  cftcCotSchedule: { label: 'CFTC – COT release schedule', url: 'https://www.cftc.gov/MarketReports/CommitmentsofTraders/ReleaseSchedule/index.htm' },
  deRoon2000: { label: 'de Roon, Nijman & Veld (2000), Hedging Pressure Effects in Futures Markets, Journal of Finance 55(3)', url: 'https://onlinelibrary.wiley.com/journal/15406261' },
  wasde: { label: 'USDA – WASDE', url: 'https://www.usda.gov/oce/commodity/wasde' },
  usda: { label: 'USDA', url: 'https://www.usda.gov' },
  eia: { label: 'EIA – Weekly Petroleum Status Report', url: 'https://www.eia.gov/petroleum/supply/weekly/' },
  nassCrop: { label: 'USDA NASS – Crop Progress', url: 'https://www.nass.usda.gov/Publications/National_Crop_Progress/' },
  eiaGas: { label: 'EIA – Natural Gas Weekly Update', url: 'https://www.eia.gov/naturalgas/weekly/' },
  fomc: { label: 'Federal Reserve – lịch họp FOMC', url: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm' },
  blsCpi: { label: 'BLS – lịch công bố CPI', url: 'https://www.bls.gov/schedule/news_release/cpi.htm' },
  sbvRate: { label: 'Ngân hàng Nhà nước Việt Nam (sbv.gov.vn) – tỷ giá trung tâm', url: 'https://www.sbv.gov.vn' },
  cmeCrush: { label: 'CME Group – Soybean Crush Reference Guide', url: 'https://www.cmegroup.com/education/files/soybean-crush-reference-guide.pdf' },
  cmeCrack: { label: 'CME Group – Crack Spread Handbook (năng lượng)', url: 'https://www.cmegroup.com/trading/energy/files/crack-spread-handbook.pdf' },
  cmeSpreads: { label: 'CME Group – Education (spread và kỳ hạn)', url: 'https://www.cmegroup.com/education.html' },
  eiaWtiSpot: { label: 'EIA – Giá giao ngay dầu WTI (Cushing) theo ngày', url: 'https://www.eia.gov/dnav/pet/hist/RCLC1D.htm' },
  reuters: { label: 'Reuters (reuters.com) – tin về sản phẩm dầu thô của Bank of China, 4/2020', url: 'https://www.reuters.com' },
  lmeNickel: { label: 'LME – Niken (hợp đồng và thông tin thị trường)', url: 'https://www.lme.com/en/metals/non-ferrous/lme-nickel' },
  lmeNotices: { label: 'LME – Thông báo (notices) và tin sàn', url: 'https://www.lme.com/en/news-and-events' },
  iceCocoa: { label: 'ICE – Cocoa Futures', url: 'https://www.ice.com/products/7/Cocoa-Futures' },
  icco: { label: 'ICCO – International Cocoa Organization', url: 'https://www.icco.org' },
  moskowitz2012: { label: 'Moskowitz, Ooi & Pedersen (2012), Time Series Momentum, Journal of Financial Economics 104(2)', url: 'https://www.sciencedirect.com/journal/journal-of-financial-economics' },
  fredBrent: { label: 'FRED (St. Louis Fed) – Brent giao ngay hằng ngày (DCOILBRENTEU, nguồn EIA)', url: 'https://fred.stlouisfed.org/series/DCOILBRENTEU' },
  cmeMarketData: { label: 'CME Group – Market Data', url: 'https://www.cmegroup.com/market-data.html' },
  iceDxy: { label: 'ICE – US Dollar Index Futures (DXY)', url: 'https://www.ice.com/products/194/US-Dollar-Index-Futures' },
} satisfies Record<string, Source>;

export interface LessonVideo {
  title: string;
  url: string;
  /** Publisher, e.g. "CME Group", "CFTC", "MXV". */
  source: string;
  lang: 'vi' | 'en';
  duration?: string;
  /** One line on what to watch for. */
  note?: string;
}
