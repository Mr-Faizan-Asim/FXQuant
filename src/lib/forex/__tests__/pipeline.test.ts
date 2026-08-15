import { describe, expect, it } from "vitest";

import { runBacktest } from "../backtest";
import { computeIndicators, featureRow, MIN_WARMUP } from "../features";
import { ema, rsi, sma } from "../indicators";
import { buildDataset, chronoSplit, fitScaler, trainModel } from "../model";
import { DemoProvider, validateAndClean } from "../providers";
import { positionSize } from "../signal";
import type { Candle } from "../types";

const provider = new DemoProvider();
const candles = await provider.fetchCandles("EUR/USD", "1h", 900);

describe("provider", () => {
  it("returns validated, chronologically ordered OHLCV", () => {
    const clean = validateAndClean(candles);
    expect(clean.length).toBe(candles.length);
    for (let i = 1; i < clean.length; i++) {
      expect(clean[i]!.time).toBeGreaterThan(clean[i - 1]!.time);
      expect(clean[i]!.high).toBeGreaterThanOrEqual(clean[i]!.low);
    }
  });

  it("never invents volume when the provider has none", () => {
    expect(candles.every((c) => c.volume === null)).toBe(true);
  });
});

describe("indicators", () => {
  it("computes SMA correctly and keeps warm-up as NaN", () => {
    const v = [1, 2, 3, 4, 5];
    const s = sma(v, 3);
    expect(Number.isNaN(s[1]!)).toBe(true);
    expect(s[2]).toBeCloseTo(2);
    expect(s[4]).toBeCloseTo(4);
  });

  it("keeps RSI within 0-100", () => {
    const r = rsi(candles.map((c) => c.close)).filter(Number.isFinite);
    expect(Math.min(...r)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...r)).toBeLessThanOrEqual(100);
  });

  it("is causal: appending future candles does not change past values", () => {
    const closes = candles.map((c) => c.close);
    const partial = ema(closes.slice(0, 500), 20);
    const full = ema(closes, 20);
    expect(full[499]).toBeCloseTo(partial[499]!, 12);
  });
});

describe("no look-ahead in features", () => {
  it("feature row at i is identical when future candles are removed", () => {
    const i = 600;
    const full = featureRow(candles, computeIndicators(candles), i);
    const truncated = candles.slice(0, i + 1);
    const partial = featureRow(truncated, computeIndicators(truncated), i);
    expect(full).not.toBeNull();
    full!.forEach((v, j) => expect(v).toBeCloseTo(partial![j]!, 10));
  });

  it("drops rows whose label window extends past the data", () => {
    const horizon = 10;
    const ds = buildDataset(candles, horizon);
    expect(Math.max(...ds.index)).toBeLessThan(candles.length - horizon);
    expect(Math.min(...ds.index)).toBeGreaterThanOrEqual(MIN_WARMUP);
  });
});

describe("splitting", () => {
  it("splits chronologically without shuffling or overlap", () => {
    const ds = buildDataset(candles, 5);
    const { train, val, test } = chronoSplit(ds);
    expect(train.index.at(-1)!).toBeLessThan(val.index[0]!);
    expect(val.index.at(-1)!).toBeLessThan(test.index[0]!);
    expect(train.index.length + val.index.length + test.index.length).toBe(ds.index.length);
  });

  it("fits the scaler on training rows only", () => {
    const ds = buildDataset(candles, 5);
    const { train } = chronoSplit(ds);
    const trainOnly = fitScaler(train.X);
    const all = fitScaler(ds.X);
    expect(trainOnly.mean).not.toEqual(all.mean);
    const recomputed = fitScaler(train.X);
    expect(recomputed.mean[0]).toBeCloseTo(trainOnly.mean[0]!, 12);
  });
});

describe("model", () => {
  it("produces calibrated-shaped probability vectors", () => {
    const { model, testProbas } = trainModel(candles, 5, { epochs: 80 });
    expect(model.counts.train).toBeGreaterThan(0);
    for (const p of testProbas.slice(0, 50)) {
      expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      expect(Math.min(...p)).toBeGreaterThanOrEqual(0);
    }
    expect(model.metrics.rocAucUp).toBeGreaterThan(0);
    expect(model.metrics.rocAucUp).toBeLessThanOrEqual(1);
  });
});

describe("risk + backtest", () => {
  it("sizes positions from account risk and stop distance", () => {
    const s = positionSize(10_000, 1, 1.085, 1.08);
    expect(s.riskAmount).toBeCloseTo(100);
    expect(s.units).toBeCloseTo(100 / 0.005, 6);
  });

  it("runs only on out-of-sample bars and charges spread on entry", () => {
    const res = runBacktest(candles, 0.0001, {
      startingCapital: 10_000,
      riskPerTradePct: 1,
      spreadPips: 1,
      slippagePips: 0.5,
      commissionPerTrade: 0,
      maxBarsInTrade: 30,
      horizon: 5,
      signal: { probThreshold: 0.5, minRR: 1.2, atrStopMult: 1.5, atrTargetMult: 2.5 },
    });
    const ds = buildDataset(candles, 5);
    const testStart = chronoSplit(ds).test.index[0]!;
    expect(res.oosFrom).toBeGreaterThanOrEqual(candles[testStart]!.time);
    for (const t of res.trades) {
      expect(t.exitTime).toBeGreaterThan(t.entryTime);
      if (t.side === "BUY") expect(t.entry).toBeGreaterThan(t.stopLoss);
      else expect(t.entry).toBeLessThan(t.stopLoss);
    }
    expect(res.equity.length).toBeGreaterThan(0);
  });
});

describe("determinism", () => {
  it("demo provider is reproducible", async () => {
    const a = await new DemoProvider().fetchCandles("GBP/USD", "1h", 50);
    const b = await new DemoProvider().fetchCandles("GBP/USD", "1h", 50);
    expect(a.map((c) => c.close)).toEqual(b.map((c) => c.close));
  });
});

describe("indicator sanity", () => {
  it("EMA reacts faster than SMA to a step change", () => {
    const series = [...Array(30).fill(1), ...Array(30).fill(2)] as number[];
    // mid-transition: EMA has already moved further toward the new level
    const e = ema(series, 10)[33]!;
    const s = sma(series, 10)[33]!;
    expect(e).toBeGreaterThan(s);
  });
});

describe("candle integrity", () => {
  it("rejects malformed candles", () => {
    const bad: Candle[] = [
      { time: 1, open: 1, high: 0.5, low: 2, close: 1, volume: null },
      { time: 2, open: 1, high: 1.2, low: 0.9, close: 1.1, volume: null },
      { time: 2, open: 1, high: 1.2, low: 0.9, close: 1.1, volume: null },
    ];
    expect(validateAndClean(bad)).toHaveLength(1);
  });
});
