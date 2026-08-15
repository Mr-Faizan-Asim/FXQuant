import {
  atr,
  bollinger,
  ema,
  logReturns,
  macd,
  roc,
  rollingExtreme,
  rollingStd,
  rsi,
  sma,
  stochastic,
} from "./indicators";
import type { Candle } from "./types";

export interface IndicatorSet {
  sma: Record<number, number[]>;
  ema: Record<number, number[]>;
  rsi14: number[];
  macd: ReturnType<typeof macd>;
  stoch: ReturnType<typeof stochastic>;
  roc10: number[];
  atr14: number[];
  bb: ReturnType<typeof bollinger>;
  recentHigh20: number[];
  recentLow20: number[];
  vol20: number[];
  logRet: number[];
}

export const MA_PERIODS = [10, 20, 50, 100, 200];

export function computeIndicators(candles: Candle[]): IndicatorSet {
  const closes = candles.map((c) => c.close);
  const set: IndicatorSet = {
    sma: {},
    ema: {},
    rsi14: rsi(closes, 14),
    macd: macd(closes),
    stoch: stochastic(candles),
    roc10: roc(closes, 10),
    atr14: atr(candles, 14),
    bb: bollinger(closes, 20, 2),
    recentHigh20: rollingExtreme(candles.map((c) => c.high), 20, "max"),
    recentLow20: rollingExtreme(candles.map((c) => c.low), 20, "min"),
    vol20: rollingStd(logReturns(closes).map((v) => (Number.isFinite(v) ? v : 0)), 20),
    logRet: logReturns(closes),
  };
  for (const p of MA_PERIODS) {
    set.sma[p] = sma(closes, p);
    set.ema[p] = ema(closes, p);
  }
  return set;
}

/** Feature names, in the exact order produced by `featureRow`. */
export const FEATURE_NAMES = [
  "ret_1",
  "ret_3",
  "ret_5",
  "ret_10",
  "ema10_rel",
  "ema20_rel",
  "ema50_rel",
  "ema100_rel",
  "sma200_rel",
  "ema20_50_spread",
  "rsi14",
  "macd_hist_norm",
  "stoch_k",
  "stoch_d",
  "roc10",
  "atr_pct",
  "bb_width",
  "bb_pct_b",
  "vol20",
  "body_pct",
  "upper_wick_pct",
  "lower_wick_pct",
  "range_pct",
  "dist_high20",
  "dist_low20",
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];

/**
 * Builds the feature vector at index `i` using only data at or before `i`.
 * Returns null if any warm-up value is not finite (no imputation with future data).
 */
export function featureRow(
  candles: Candle[],
  ind: IndicatorSet,
  i: number,
): number[] | null {
  const c = candles[i]!;
  const close = c.close;
  const at = (arr: number[], k: number) => arr[k]!;
  const relRet = (n: number) =>
    i - n >= 0 ? Math.log(close / candles[i - n]!.close) : NaN;

  const range = c.high - c.low;
  const row = [
    relRet(1),
    relRet(3),
    relRet(5),
    relRet(10),
    close / at(ind.ema[10]!, i) - 1,
    close / at(ind.ema[20]!, i) - 1,
    close / at(ind.ema[50]!, i) - 1,
    close / at(ind.ema[100]!, i) - 1,
    close / at(ind.sma[200]!, i) - 1,
    at(ind.ema[20]!, i) / at(ind.ema[50]!, i) - 1,
    at(ind.rsi14, i) / 100,
    ind.macd.hist[i]! / close,
    at(ind.stoch.k, i) / 100,
    at(ind.stoch.d, i) / 100,
    at(ind.roc10, i) / 100,
    at(ind.atr14, i) / close,
    at(ind.bb.width, i),
    at(ind.bb.pctB, i),
    at(ind.vol20, i),
    (c.close - c.open) / close,
    (c.high - Math.max(c.open, c.close)) / close,
    (Math.min(c.open, c.close) - c.low) / close,
    range / close,
    close / at(ind.recentHigh20, i) - 1,
    close / at(ind.recentLow20, i) - 1,
  ];
  return row.every((v) => Number.isFinite(v)) ? row : null;
}

/** First index at which a full feature row can exist (200-period SMA warm-up). */
export const MIN_WARMUP = 205;
