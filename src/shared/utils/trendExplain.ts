import { trendReasonKey } from './trendReason';
import { vi as reasonVi, en as reasonEn } from '../../i18n/dict/trendreason';
/**
 * Plain-language explanation of one trend-board row (rule based, NOT AI).
 * Describes the current state and what happened historically after similar states; never buy/sell advice.
 */
import type { TrendBoardRow, TrendRuleId, TrendRuleResult } from '../types/analysis';

export type ExplainLang = 'vi' | 'en';
export type ExplainSectionId = 'trend' | 'rules' | 'history' | 'range' | 'caveats';
export interface ExplainSection {
  id: ExplainSectionId;
  text: string;
}
export interface TrendExplanation {
  sections: ExplainSection[];
  /** All sections joined with a space (handy for tests and plain-text display). */
  text: string;
}

/** |edge| below this many percentage points counts as "no real difference from normal". */
export const SMALL_EDGE_PP = 5;

const MINUS = '\u2212';

function num(v: number, digits: number, lang: ExplainLang): string {
  const s = Math.abs(v).toFixed(digits);
  return lang === 'vi' ? s.replace('.', ',') : s;
}
const signed = (v: number, digits: number, lang: ExplainLang) => `${v < 0 ? MINUS : v > 0 ? '+' : ''}${num(v, digits, lang)}`;

const LABEL: Record<ExplainLang, Record<'UP' | 'DOWN' | 'SIDEWAYS', string>> = {
  vi: { UP: 'Tăng', DOWN: 'Giảm', SIDEWAYS: 'Đi ngang' },
  en: { UP: 'Up', DOWN: 'Down', SIDEWAYS: 'Sideways' },
};
const STRENGTH: Record<ExplainLang, Record<'weak' | 'moderate' | 'strong', string>> = {
  vi: { weak: 'yếu', moderate: 'vừa', strong: 'mạnh' },
  en: { weak: 'weak', moderate: 'moderate', strong: 'strong' },
};

function rule(rules: TrendRuleResult[], id: TrendRuleId): TrendRuleResult | undefined {
  const r = rules.find((x) => x.id === id);
  return r && r.direction !== 'na' ? r : undefined;
}

function emaSentence(rules: TrendRuleResult[], lang: ExplainLang): string | null {
  const a = rule(rules, 'PRICE_VS_EMA50')?.direction;
  const b = rule(rules, 'PRICE_VS_EMA200')?.direction;
  const side = (d: string | undefined) => (d === 'up' ? (lang === 'vi' ? 'trên' : 'above') : d === 'down' ? (lang === 'vi' ? 'dưới' : 'below') : null);
  const sa = side(a);
  const sb = side(b);
  if (!sa && !sb) return null;
  if (sa && sb) {
    if (sa === sb) return lang === 'vi' ? `Giá ${sa} cả EMA50 và EMA200` : `Price is ${sa} both EMA50 and EMA200`;
    return lang === 'vi' ? `Giá ${sa} EMA50 nhưng ${sb} EMA200` : `Price is ${sa} EMA50 but ${sb} EMA200`;
  }
  const only = sa ? ['EMA50', sa] : ['EMA200', sb as string];
  return lang === 'vi' ? `Giá ${only[1]} ${only[0]}` : `Price is ${only[1]} ${only[0]}`;
}

function ruleSentences(row: TrendBoardRow, lang: ExplainLang): string {
  const vote = row.vote;
  if (!vote) return '';
  const vi = lang === 'vi';
  const parts: string[] = [];
  const ema = emaSentence(vote.rules, lang);
  if (ema) parts.push(ema);

  const slope = rule(vote.rules, 'EMA20_SLOPE');
  if (slope) {
    parts.push(
      slope.direction === 'up'
        ? vi ? 'EMA20 dốc lên' : 'EMA20 slopes up'
        : slope.direction === 'down'
          ? vi ? 'EMA20 dốc xuống' : 'EMA20 slopes down'
          : vi ? 'EMA20 gần như đi ngang' : 'EMA20 is roughly flat'
    );
  }

  const adx = rule(vote.rules, 'ADX_DI');
  if (adx) {
    const v = adx.value;
    const adxTxt = v === null ? 'ADX' : `ADX ${num(v, 0, lang)}`;
    if (adx.direction === 'up') parts.push(vi ? `${adxTxt} với +DI trội` : `${adxTxt} with +DI dominant`);
    else if (adx.direction === 'down') parts.push(vi ? `${adxTxt} với ${MINUS}DI trội` : `${adxTxt} with ${MINUS}DI dominant`);
    else parts.push(vi ? `${adxTxt} (xu hướng chưa rõ)` : `${adxTxt} (no clear trend)`);
  }

  const out = parts.join(vi ? ', ' : ', ');
  const sentences: string[] = out ? [`${out}.`] : [];

  const macd = rule(vote.rules, 'MACD_SIGNAL');
  if (macd && macd.direction !== 'flat') {
    const against = vote.label !== 'SIDEWAYS' && ((vote.label === 'UP') !== (macd.direction === 'up'));
    const base =
      macd.direction === 'up'
        ? vi ? 'MACD nằm trên đường tín hiệu (đà ngắn hạn nghiêng tăng)' : 'MACD is above its signal line (short-term momentum leans up)'
        : vi ? 'MACD nằm dưới đường tín hiệu (đà ngắn hạn nghiêng giảm)' : 'MACD is below its signal line (short-term momentum leans down)';
    sentences.push(`${base}${against ? (vi ? ', ngược chiều xu hướng chung nên có thể chỉ là nhịp hồi ngắn' : ', against the broader trend, so it may be only a short bounce') : ''}.`);
  }

  const don = rule(vote.rules, 'DONCHIAN_20');
  if (don) {
    sentences.push(
      don.direction === 'up'
        ? vi ? 'Giá đang ở phần trên của kênh 20 phiên.' : 'Price sits in the upper third of its 20-bar channel.'
        : don.direction === 'down'
          ? vi ? 'Giá đang ở phần dưới của kênh 20 phiên.' : 'Price sits in the lower third of its 20-bar channel.'
          : vi ? 'Giá đang ở giữa kênh 20 phiên.' : 'Price sits in the middle of its 20-bar channel.'
    );
  }

  const ts = rule(vote.rules, 'TSMOM_12M');
  if (ts && ts.value !== null) {
    sentences.push(
      vi
        ? `So với 12 tháng trước, giá ${ts.value >= 0 ? 'cao hơn' : 'thấp hơn'} ${num(ts.value * 100, 1, lang)}% (số này có thể bị lệch nếu chuỗi giá chưa điều chỉnh roll).`
        : `Versus 12 months ago, price is ${num(ts.value * 100, 1, lang)}% ${ts.value >= 0 ? 'higher' : 'lower'} (this can be distorted if the series is not roll-adjusted).`
    );
  } else if (!ts) {
    sentences.push(vi ? 'Chưa đủ lịch sử để tính động lượng 12 tháng.' : 'Not enough history yet for the 12-month momentum rule.');
  }
  return sentences.join(' ');
}

function historySentence(row: TrendBoardRow, lang: ExplainLang): string {
  const vi = lang === 'vi';
  const br = row.baseRates;
  const label = row.vote ? LABEL[lang][row.vote.label].toLowerCase() : '';
  const c = br?.conditional.h20;
  const u = br?.unconditional.h20;
  if (!br || !c || !u || c.pctUp === null || u.pctUp === null || c.n === 0) {
    return vi
      ? 'Lịch sử: chưa đủ dữ liệu để thống kê điều gì đã xảy ra sau những lần có tín hiệu tương tự.'
      : 'History: not enough data to count what followed similar signals.';
  }
  const cPct = num(c.pctUp, 0, lang);
  const uPct = num(u.pctUp, 0, lang);
  const edge = c.pctUp - u.pctUp;
  const e = num(Math.abs(edge), 0, lang);
  const head = vi
    ? `Lịch sử: sau những lần tín hiệu ${label} tương tự, giá cao hơn sau 20 phiên ${cPct}% số lần (mức bình thường ${uPct}%, n=${c.n}).`
    : `History: after similar ${label} readings, price was higher 20 bars later ${cPct}% of the time (normal ${uPct}%, n=${c.n}).`;
  let verdict: string;
  if (Math.abs(edge) < SMALL_EDGE_PP) {
    verdict = vi
      ? `Chênh lệch chỉ ${e} điểm %: trên mã này tín hiệu ${label} gần như không có giá trị dự đoán trong quá khứ.`
      : `The gap is only ${e} points: on this instrument the ${label} reading had little predictive value in the past.`;
  } else if (row.vote?.label === 'SIDEWAYS') {
    verdict = vi
      ? `Chênh ${edge > 0 ? 'cao hơn' : 'thấp hơn'} bình thường ${e} điểm %: sau giai đoạn đi ngang, giá từng ${edge > 0 ? 'tăng' : 'giảm'} nhiều hơn thường lệ.`
      : `${e} points ${edge > 0 ? 'above' : 'below'} normal: after sideways phases price rose ${edge > 0 ? 'more' : 'less'} often than usual.`;
  } else {
    const persists = row.vote?.label === 'UP' ? edge > 0 : edge < 0;
    verdict = persists
      ? vi
        ? `${edge > 0 ? 'Cao hơn' : 'Thấp hơn'} mức bình thường ${e} điểm %: trên mã này, tín hiệu ${label} từng thường đi cùng đà ${row.vote?.label === 'UP' ? 'tăng' : 'giảm'} tiếp.`
        : `${e} points ${edge > 0 ? 'above' : 'below'} normal: on this instrument a ${label} reading usually went with continued moves in that direction.`
      : vi
        ? `${edge > 0 ? 'Cao hơn' : 'Thấp hơn'} mức bình thường ${e} điểm %: trên mã này, tín hiệu ${label} thường không kéo dài.`
        : `${e} points ${edge > 0 ? 'above' : 'below'} normal: on this instrument a ${label} reading usually did not last.`;
  }
  const low = c.lowSample || u.lowSample
    ? vi ? ' Mẫu ít (n<30), số liệu không đáng tin.' : ' Small sample (n<30), figures are not reliable.'
    : '';
  return `${head} ${verdict}${low}`;
}

/** Plain-language reason from the machine code; never the raw English engine text. */
function reasonText(row: TrendBoardRow, lang: ExplainLang): string {
  const k = trendReasonKey(row.reasonCode);
  return (lang === 'vi' ? reasonVi : reasonEn)[k].replace(/\.$/, '').toLowerCase();
}

export function explainTrendRow(row: TrendBoardRow, lang: ExplainLang = 'vi'): TrendExplanation {
  const vi = lang === 'vi';
  const sections: ExplainSection[] = [];

  if (!row.hasData || !row.vote) {
    sections.push({
      id: 'trend',
      text: vi
        ? `Chưa có phân tích cho ${row.symbol}: ${reasonText(row, 'vi')}. Hệ thống không tự bịa số liệu.`
        : `No analysis for ${row.symbol}: ${reasonText(row, 'en')}. Numbers are never made up.`,
    });
    return { sections, text: sections.map((s) => s.text).join(' ') };
  }

  const v = row.vote;
  const label = LABEL[lang][v.label];
  const strength = v.label === 'SIDEWAYS' ? '' : ` ${STRENGTH[lang][v.strength]}`;
  sections.push({
    id: 'trend',
    text: vi
      ? `Xu hướng: ${label}${strength} (${signed(v.score, 0, lang)}/${v.availableRules}): ${v.ups} quy tắc nghiêng tăng, ${v.downs} nghiêng giảm, ${v.flats} đi ngang.`
      : `Trend: ${label}${strength} (${signed(v.score, 0, lang)}/${v.availableRules}): ${v.ups} rules lean up, ${v.downs} lean down, ${v.flats} flat.`,
  });
  sections.push({ id: 'rules', text: ruleSentences(row, lang) });
  sections.push({ id: 'history', text: historySentence(row, lang) });

  if (row.band20) {
    sections.push({
      id: 'range',
      text: vi
        ? `Biên độ dao động thường gặp 20 phiên tới (±1σ theo ATR): ${num(row.band20.low, 2, lang)} đến ${num(row.band20.high, 2, lang)}. Đây là độ rộng, không phải hướng đi.${
            row.swingLow !== null && row.swingHigh !== null ? ` Đỉnh gần nhất ${num(row.swingHigh, 2, lang)}, đáy gần nhất ${num(row.swingLow, 2, lang)}.` : ''
          }`
        : `Typical 20-bar range (±1σ by ATR): ${num(row.band20.low, 2, lang)} to ${num(row.band20.high, 2, lang)}. This is width, not direction.${
            row.swingLow !== null && row.swingHigh !== null ? ` Last swing high ${num(row.swingHigh, 2, lang)}, last swing low ${num(row.swingLow, 2, lang)}.` : ''
          }`,
    });
  }

  const caveats: string[] = [];
  if (row.sourceQuality === 'UNOFFICIAL') {
    caveats.push(vi ? 'Dữ liệu Yahoo không chính thức và có độ trễ.' : 'Yahoo data is unofficial and delayed.');
  }
  if (row.rollAdjusted && row.rawLabel) {
    const names = { vi: { UP: 'Tăng', DOWN: 'Giảm', SIDEWAYS: 'Đi ngang' }, en: { UP: 'Up', DOWN: 'Down', SIDEWAYS: 'Sideways' } }[vi ? 'vi' : 'en'];
    caveats.push(
      vi
        ? `Nhãn xu hướng đã tính trên chuỗi bỏ khoảng nhảy roll (ước lượng). Nhãn chưa điều chỉnh cuộn hợp đồng: ${names[row.rawLabel]}.`
        : `The trend label is computed on the roll-jump-removed series (estimate). Label not adjusted for contract roll: ${names[row.rawLabel]}.`
    );
  }
  if (row.rollUnadjusted) {
    caveats.push(
      vi
        ? 'Chuỗi giá là hợp đồng liên tục chưa điều chỉnh roll: khoảng nhảy khi đổi hợp đồng có thể làm lệch động lượng 12 tháng và tỷ lệ lịch sử.'
        : 'The series is a continuous contract without roll adjustment: roll gaps can distort 12-month momentum and the historical rates.'
    );
  }
  caveats.push(
    vi
      ? 'Tỷ lệ tính trên chính dữ liệu quá khứ này (chưa kiểm tra ngoài mẫu), các cửa sổ chồng lên nhau. Đây là mô tả trạng thái và lịch sử, không phải dự báo hay khuyến nghị.'
      : 'Rates are computed on this same past data (no out-of-sample test) and windows overlap. This describes state and history only; it is not a forecast or advice.'
  );
  sections.push({ id: 'caveats', text: caveats.join(' ') });

  return { sections, text: sections.map((s) => s.text).join(' ') };
}
