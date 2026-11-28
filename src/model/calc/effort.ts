// Parsing of an effort typed into a field: plain decimal numbers only, no exponents, no hex, no words.
export const MAX_EFFORT = 100000;

const HUNDREDTHS = 100;
// two decimals; the + 0 turns -0 into 0
export const roundHundredths = (v: number): number => Math.round(v * HUNDREDTHS) / HUNDREDTHS + 0;

// text -> { value } (null when blank: no estimate) or { error }
export type EffortInput = { error: string; value?: never } | { error?: undefined; value: number | null };

export function parseEffortInput(text: string | null | undefined): EffortInput {
  const s = (text ?? '').trim().replace(',', '.');
  if (s === '') {
    return { value: null };
  }
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) {
    return { error: 'Enter a plain number, like 3 or 2.5.' };
  }
  if (/\.\d{3,}/.test(s)) {
    return { error: 'Use at most two decimals.' };
  }
  const v = Number(s);
  if (v < 0) {
    return { error: 'Enter 0 or more.' };
  }
  if (v > MAX_EFFORT) {
    return { error: `Enter at most ${MAX_EFFORT.toLocaleString('en')}.` };
  }
  return { value: roundHundredths(v) };
}
