import type { Candle } from "./types";

/**
 * All indicators are strictly causal: value at index i uses only candles 0..i.
 * Warm-up periods return NaN — never back-filled with future data.
 */

const nan = (n: number) => new Array<number>(n).fill(NaN);

export function sma(values: number[], period: number): number[] {
  const out = nan(values.length);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= period) sum -= values[i - period]!;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): number[] {
  const out = nan(values.length);
  const k = 2 / (period + 1);
  let prev = NaN;
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!;
    if (i === period - 1) {
      let s = 0;
      for (let j = 0; j < period; j++) s += values[j]!;
      prev = s / period;
      out[i] = prev;
    } else if (i >= period) {
      prev = v * k + prev * (1 - k);
      out[i] = prev;
    }
  }
  return out;
}

export function rollingStd(values: number[], period: number): number[] {
  const out = nan(values.length);
  for (let i = period - 1; i < values.length; i++) {
    let m = 0;
    for (let j = i - period + 1; j <= i; j++) m += values[j]!;
    m /= period;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) v += (values[j]! - m) ** 2;
    out[i] = Math.sqrt(v / period);
  }
  return out;
}

export function rsi(closes: number[], period = 14): number[] {
  const out = nan(closes.length);
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i < closes.length; i++) {
    const ch = closes[i]! - closes[i - 1]!;
    const gain = Math.max(ch, 0);
    const loss = Math.max(-ch, 0);
    if (i <= period) {
      avgGain += gain / period;
      avgLoss += loss / period;
      if (i === period) out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    } else {
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
      out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
  }
  return out;
}

export function macd(closes: number[], fast = 12, slow = 26, signalPeriod = 9) {
  const f = ema(closes, fast);
  const s = ema(closes, slow);
  const line = closes.map((_, i) => f[i]! - s[i]!);
  const valid = line.map((v) => (Number.isFinite(v) ? v : 0));
  const sig = ema(valid, signalPeriod).map((v, i) =>
    Number.isFinite(line[i]!) ? v : NaN,
  );
  const hist = line.map((v, i) => v - sig[i]!);
  return { line, signal: sig, hist };
}

export function trueRange(candles: Candle[]): number[] {
  return candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const pc = candles[i - 1]!.close;
    return Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc));
  });
}

export function atr(candles: Candle[], period = 14): number[] {
  const tr = trueRange(candles);
  const out = nan(candles.length);
  let prev = NaN;
  for (let i = 0; i < tr.length; i++) {
    if (i === period - 1) {
      let s = 0;
      for (let j = 0; j < period; j++) s += tr[j]!;
      prev = s / period;
      out[i] = prev;
    } else if (i >= period) {
      prev = (prev * (period - 1) + tr[i]!) / period;
      out[i] = prev;
    }
  }
  return out;
}

export function bollinger(closes: number[], period = 20, mult = 2) {
  const mid = sma(closes, period);
  const sd = rollingStd(closes, period);
  const upper = mid.map((m, i) => m + mult * sd[i]!);
  const lower = mid.map((m, i) => m - mult * sd[i]!);
  const width = mid.map((m, i) => (2 * mult * sd[i]!) / m);
  const pctB = closes.map((c, i) => (c - lower[i]!) / (upper[i]! - lower[i]!));
  return { mid, upper, lower, width, pctB };
}

export function stochastic(candles: Candle[], period = 14, smoothK = 3, smoothD = 3) {
  const raw = nan(candles.length);
  for (let i = period - 1; i < candles.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      hh = Math.max(hh, candles[j]!.high);
      ll = Math.min(ll, candles[j]!.low);
    }
    raw[i] = hh === ll ? 50 : ((candles[i]!.close - ll) / (hh - ll)) * 100;
  }
  const k = sma(raw.map((v) => (Number.isFinite(v) ? v : 50)), smoothK).map((v, i) =>
    Number.isFinite(raw[i]!) ? v : NaN,
  );
  const d = sma(k.map((v) => (Number.isFinite(v) ? v : 50)), smoothD).map((v, i) =>
    Number.isFinite(k[i]!) ? v : NaN,
  );
  return { k, d };
}

export function roc(closes: number[], period = 10): number[] {
  return closes.map((c, i) => (i < period ? NaN : ((c - closes[i - period]!) / closes[i - period]!) * 100));
}

export function rollingExtreme(values: number[], period: number, mode: "max" | "min"): number[] {
  const out = nan(values.length);
  for (let i = period - 1; i < values.length; i++) {
    let best = mode === "max" ? -Infinity : Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      best = mode === "max" ? Math.max(best, values[j]!) : Math.min(best, values[j]!);
    }
    out[i] = best;
  }
  return out;
}

export function logReturns(closes: number[]): number[] {
  return closes.map((c, i) => (i === 0 ? NaN : Math.log(c / closes[i - 1]!)));
}
