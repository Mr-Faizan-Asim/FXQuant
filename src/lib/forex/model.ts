import { FEATURE_NAMES, MIN_WARMUP, computeIndicators, featureRow } from "./features";
import type { Candle, Direction } from "./types";

export const CLASSES: Direction[] = ["DOWN", "NEUTRAL", "UP"];

export interface Dataset {
  X: number[][];
  y: number[]; // 0=DOWN 1=NEUTRAL 2=UP
  index: number[]; // candle index for each row
}

export interface Standardizer {
  mean: number[];
  std: number[];
}

export interface TrainedModel {
  /** weights[class][feature] */
  W: number[][];
  b: number[];
  scaler: Standardizer;
  featureNames: readonly string[];
  horizon: number;
  trainedAt: number;
  counts: { train: number; val: number; test: number };
  metrics: Metrics;
  valMetrics: Metrics;
}

export interface Metrics {
  accuracy: number;
  perClass: { cls: Direction; precision: number; recall: number; f1: number; support: number }[];
  macroF1: number;
  rocAucUp: number;
  brier: number;
  calibration: { bucket: string; predicted: number; actual: number; n: number }[];
  confusion: number[][];
}

/**
 * Labels the direction of the forward return over `horizon` candles.
 * NEUTRAL band scales with current ATR so it adapts to volatility.
 * Rows whose future window extends past the dataset are DROPPED (no leakage).
 */
export function buildDataset(candles: Candle[], horizon: number, neutralAtrMult = 0.5): Dataset {
  const ind = computeIndicators(candles);
  const X: number[][] = [];
  const y: number[] = [];
  const index: number[] = [];
  for (let i = MIN_WARMUP; i < candles.length - horizon; i++) {
    const row = featureRow(candles, ind, i);
    if (!row) continue;
    const a = ind.atr14[i]!;
    if (!Number.isFinite(a)) continue;
    const fwd = candles[i + horizon]!.close - candles[i]!.close;
    const band = neutralAtrMult * a;
    const label = fwd > band ? 2 : fwd < -band ? 0 : 1;
    X.push(row);
    y.push(label);
    index.push(i);
  }
  return { X, y, index };
}

/** Chronological split — never shuffled. */
export function chronoSplit(ds: Dataset, trainPct = 0.7, valPct = 0.15) {
  const n = ds.X.length;
  const a = Math.floor(n * trainPct);
  const b = Math.floor(n * (trainPct + valPct));
  const slice = (s: number, e: number): Dataset => ({
    X: ds.X.slice(s, e),
    y: ds.y.slice(s, e),
    index: ds.index.slice(s, e),
  });
  return { train: slice(0, a), val: slice(a, b), test: slice(b, n) };
}

/** Fit standardizer on TRAIN ONLY (prevents future normalization statistics). */
export function fitScaler(X: number[][]): Standardizer {
  const d = X[0]?.length ?? 0;
  const mean = new Array(d).fill(0);
  const std = new Array(d).fill(0);
  for (const row of X) for (let j = 0; j < d; j++) mean[j] += row[j]! / X.length;
  for (const row of X) for (let j = 0; j < d; j++) std[j] += (row[j]! - mean[j]) ** 2 / X.length;
  for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j]) || 1e-8;
  return { mean, std };
}

export const applyScaler = (X: number[][], s: Standardizer) =>
  X.map((r) => r.map((v, j) => (v - s.mean[j]!) / s.std[j]!));

function softmax(z: number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

export interface TrainOptions {
  epochs?: number;
  lr?: number;
  l2?: number;
  classWeights?: boolean;
}

/** Multinomial logistic regression (softmax) trained with full-batch gradient descent. */
export function trainSoftmax(
  X: number[][],
  y: number[],
  opts: TrainOptions = {},
): { W: number[][]; b: number[] } {
  const { epochs = 400, lr = 0.35, l2 = 1e-4, classWeights = true } = opts;
  const d = X[0]?.length ?? 0;
  const K = 3;
  const W = Array.from({ length: K }, () => new Array<number>(d).fill(0));
  const b = new Array<number>(K).fill(0);
  const counts = [0, 0, 0];
  for (const label of y) counts[label]! += 1;
  const w = counts.map((c) => (classWeights && c > 0 ? y.length / (K * c) : 1));

  for (let ep = 0; ep < epochs; ep++) {
    const gW = Array.from({ length: K }, () => new Array<number>(d).fill(0));
    const gb = new Array<number>(K).fill(0);
    let totW = 0;
    for (let i = 0; i < X.length; i++) {
      const xi = X[i]!;
      const p = softmax(W.map((wk, k) => xi.reduce((s, v, j) => s + v * wk[j]!, 0) + b[k]!));
      const sw = w[y[i]!]!;
      totW += sw;
      for (let k = 0; k < K; k++) {
        const err = (p[k]! - (y[i] === k ? 1 : 0)) * sw;
        gb[k]! += err;
        for (let j = 0; j < d; j++) gW[k]![j]! += err * xi[j]!;
      }
    }
    const scale = lr / Math.max(totW, 1);
    for (let k = 0; k < K; k++) {
      b[k]! -= scale * gb[k]!;
      for (let j = 0; j < d; j++) W[k]![j]! -= scale * gW[k]![j]! + lr * l2 * W[k]![j]!;
    }
  }
  return { W, b };
}

export function predictProba(model: Pick<TrainedModel, "W" | "b" | "scaler">, row: number[]): number[] {
  const x = row.map((v, j) => (v - model.scaler.mean[j]!) / model.scaler.std[j]!);
  return softmax(model.W.map((wk, k) => x.reduce((s, v, j) => s + v * wk[j]!, 0) + model.b[k]!));
}

export function evaluate(probas: number[][], y: number[]): Metrics {
  const K = 3;
  const confusion = Array.from({ length: K }, () => new Array<number>(K).fill(0));
  let correct = 0;
  probas.forEach((p, i) => {
    const pred = p.indexOf(Math.max(...p));
    confusion[y[i]!]![pred]! += 1;
    if (pred === y[i]) correct++;
  });
  const perClass = CLASSES.map((cls, k) => {
    const tp = confusion[k]![k]!;
    const fp = confusion.reduce((s, r, i) => s + (i === k ? 0 : r[k]!), 0);
    const fn = confusion[k]!.reduce((s, v, j) => s + (j === k ? 0 : v), 0);
    const precision = tp + fp ? tp / (tp + fp) : 0;
    const recall = tp + fn ? tp / (tp + fn) : 0;
    return {
      cls,
      precision,
      recall,
      f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0,
      support: tp + fn,
    };
  });

  // ROC-AUC for the UP class (one-vs-rest), rank based
  const scores = probas.map((p, i) => ({ s: p[2]!, pos: y[i] === 2 ? 1 : 0 }));
  scores.sort((a, b) => a.s - b.s);
  const nPos = scores.reduce((s, v) => s + v.pos, 0);
  const nNeg = scores.length - nPos;
  let rankSum = 0;
  scores.forEach((v, i) => {
    if (v.pos) rankSum += i + 1;
  });
  const rocAucUp = nPos && nNeg ? (rankSum - (nPos * (nPos + 1)) / 2) / (nPos * nNeg) : 0.5;

  const brier =
    probas.reduce(
      (s, p, i) => s + p.reduce((a, v, k) => a + (v - (y[i] === k ? 1 : 0)) ** 2, 0),
      0,
    ) / Math.max(probas.length, 1);

  const buckets = [0.3, 0.4, 0.5, 0.6, 0.7, 1.01];
  const calibration = buckets.map((hi, bi) => {
    const lo = bi === 0 ? 0 : buckets[bi - 1]!;
    const rows = probas.map((p, i) => ({ p: p[2]!, y: y[i] === 2 ? 1 : 0 })).filter((r) => r.p >= lo && r.p < hi);
    return {
      bucket: `${Math.round(lo * 100)}–${Math.round(Math.min(hi, 1) * 100)}%`,
      predicted: rows.length ? rows.reduce((s, r) => s + r.p, 0) / rows.length : 0,
      actual: rows.length ? rows.reduce((s, r) => s + r.y, 0) / rows.length : 0,
      n: rows.length,
    };
  });

  return {
    accuracy: probas.length ? correct / probas.length : 0,
    perClass,
    macroF1: perClass.reduce((s, c) => s + c.f1, 0) / K,
    rocAucUp,
    brier,
    calibration,
    confusion,
  };
}

export interface TrainResult {
  model: TrainedModel;
  testProbas: number[][];
  testY: number[];
  testIndex: number[];
}

export function trainModel(candles: Candle[], horizon: number, opts?: TrainOptions): TrainResult {
  const ds = buildDataset(candles, horizon);
  if (ds.X.length < 200) throw new Error("Insufficient historical data to train a model");
  const { train, val, test } = chronoSplit(ds);
  const scaler = fitScaler(train.X);
  const { W, b } = trainSoftmax(applyScaler(train.X, scaler), train.y, opts);
  const base = { W, b, scaler };
  const valProbas = val.X.map((r) => predictProba(base, r));
  const testProbas = test.X.map((r) => predictProba(base, r));
  const model: TrainedModel = {
    ...base,
    featureNames: FEATURE_NAMES,
    horizon,
    trainedAt: Date.now(),
    counts: { train: train.X.length, val: val.X.length, test: test.X.length },
    metrics: evaluate(testProbas, test.y),
    valMetrics: evaluate(valProbas, val.y),
  };
  return { model, testProbas, testY: test.y, testIndex: test.index };
}

/** Walk-forward validation: expanding train window, contiguous out-of-sample folds. */
export function walkForward(candles: Candle[], horizon: number, folds = 5) {
  const ds = buildDataset(candles, horizon);
  const n = ds.X.length;
  if (n < 400) throw new Error("Insufficient historical data for walk-forward validation");
  const initial = Math.floor(n * 0.4);
  const foldSize = Math.floor((n - initial) / folds);
  const results: { fold: number; from: number; to: number; metrics: Metrics }[] = [];
  for (let f = 0; f < folds; f++) {
    const trEnd = initial + f * foldSize;
    const teEnd = f === folds - 1 ? n : trEnd + foldSize;
    const scaler = fitScaler(ds.X.slice(0, trEnd));
    const { W, b } = trainSoftmax(applyScaler(ds.X.slice(0, trEnd), scaler), ds.y.slice(0, trEnd), {
      epochs: 250,
    });
    const probas = ds.X.slice(trEnd, teEnd).map((r) => predictProba({ W, b, scaler }, r));
    results.push({
      fold: f + 1,
      from: ds.index[trEnd] ?? 0,
      to: ds.index[teEnd - 1] ?? 0,
      metrics: evaluate(probas, ds.y.slice(trEnd, teEnd)),
    });
  }
  return results;
}
