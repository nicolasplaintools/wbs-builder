// Parsing of an effort typed into a field: plain decimal numbers only, no exponents, no hex, no words.
import { msg } from '../../i18n/index.js';
const MAX_EFFORT = 100000;

const HUNDREDTHS = 100;
// two decimals; the + 0 turns -0 into 0
export const roundHundredths = (v: number): number => Math.round(v * HUNDREDTHS) / HUNDREDTHS + 0;

// text -> { value } (null when blank: no estimate) or { error }
export type EffortInput = { error: string; value?: never } | { error?: undefined; value: number | null };

export function parseEffortInput(text: string | null | undefined): EffortInput {
  // a Japanese input method may leave full-width digits and points: they are the same numbers
  const s = (text ?? '').normalize('NFKC').trim().replace(',', '.');
  if (s === '') {
    return { value: null };
  }
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) {
    return { error: msg.effort.notNumber };
  }
  if (/\.\d{3,}/.test(s)) {
    return { error: msg.effort.decimals };
  }
  const v = Number(s);
  if (v < 0) {
    return { error: msg.effort.negative };
  }
  if (v > MAX_EFFORT) {
    return { error: msg.effort.tooLarge(MAX_EFFORT) };
  }
  return { value: roundHundredths(v) };
}
