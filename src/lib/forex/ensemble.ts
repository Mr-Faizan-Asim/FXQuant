import { FEATURE_NAMES } from "./features";
import {
  applyScaler,
  chronoSplit,
  buildDataset,
  evaluate,
  fitScaler,
  trainSoftmax,
  type Metrics,
  type Standardizer,
} from "./model";
import type { Candle, Direction } from "./types";

/* ------------------------------------------------------------------ */
/* Deterministic RNG (mulberry32) — reproducible models across reloads */
/* ------------------------------------------------------------------ */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const K = 3;
const CLASS_ORDER: Direction[] = ["DOWN", "NEUTRAL", "UP"];

function softmax(z: number[]) {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

/* ------------------------------------------------------------------ */
/* Decision trees                                                      */
/* ------------------------------------------------------------------ */

interface TreeNode {
  value?: number[]; // leaf payload (class distribution or regression value in [0])
  feature?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

function candidateThresholds(values: number[], rand: () => number, n = 8) {
  const sample = values.length > 256 ? Array.from({ length: 256 }, () => values[Math.floor(rand() * values.length)]!) : values;
  const sorted = [...sample].sort((a, b) => a - b);
  const out: number[] = [];
  for (let q = 1; q <= n; q++) {
    const v = sorted[Math.floor((sorted.length * q) / (n + 1))];
    if (v != null && !out.includes(v)) out.push(v);
  }
  return out;
}

function gini(counts: number[], total: number) {
  if (!total) return 0;
  let s = 1;
  for (const c of counts) s -= (c / total) ** 2;
  return s;
}

/** Classification tree used by the random forest. */
function growClassTree(
  X: number[][],
  y: number[],
  rows: number[],
  depth: number,
  maxDepth: number,
  minLeaf: number,
  mtry: number,
  rand: () => number,
): TreeNode {
  const counts = new Array(K).fill(0);
  for (const i of rows) counts[y[i]!] += 1;
  const dist = counts.map((c) => c / rows.length);
  if (depth >= maxDepth || rows.length < minLeaf * 2 || counts.some((c) => c === rows.length)) {
    return { value: dist };
  }
  const d = X[0]!.length;
  const features: number[] = [];
  while (features.length < Math.min(mtry, d)) {
    const f = Math.floor(rand() * d);
    if (!features.includes(f)) features.push(f);
  }
  const parentImp = gini(counts, rows.length);
  let best: { f: number; t: number; gain: number; l: number[]; r: number[] } | null = null;
  for (const f of features) {
    for (const t of candidateThresholds(rows.map((i) => X[i]![f]!), rand)) {
      const l: number[] = [];
      const r: number[] = [];
      for (const i of rows) (X[i]![f]! <= t ? l : r).push(i);
      if (l.length < minLeaf || r.length < minLeaf) continue;
      const lc = new Array(K).fill(0);
      const rc = new Array(K).fill(0);
      for (const i of l) lc[y[i]!] += 1;
      for (const i of r) rc[y[i]!] += 1;
      const imp =
        (l.length / rows.length) * gini(lc, l.length) + (r.length / rows.length) * gini(rc, r.length);
      const gain = parentImp - imp;
      if (!best || gain > best.gain) best = { f, t, gain, l, r };
    }
  }
  if (!best || best.gain <= 1e-7) return { value: dist };
  return {
    feature: best.f,
    threshold: best.t,
    left: growClassTree(X, y, best.l, depth + 1, maxDepth, minLeaf, mtry, rand),
    right: growClassTree(X, y, best.r, depth + 1, maxDepth, minLeaf, mtry, rand),
  };
}

/** Regression tree (MSE) used by gradient boosting. */
function growRegTree(
  X: number[][],
  g: number[],
  rows: number[],
  depth: number,
  maxDepth: number,
  minLeaf: number,
  rand: () => number,
): TreeNode {
  const mean = rows.reduce((s, i) => s + g[i]!, 0) / rows.length;
  if (depth >= maxDepth || rows.length < minLeaf * 2) return { value: [mean] };
  const d = X[0]!.length;
  const sse = (idx: number[]) => {
    const m = idx.reduce((s, i) => s + g[i]!, 0) / idx.length;
    return idx.reduce((s, i) => s + (g[i]! - m) ** 2, 0);
  };
  const parent = sse(rows);
  let best: { f: number; t: number; gain: number; l: number[]; r: number[] } | null = null;
  for (let f = 0; f < d; f++) {
    for (const t of candidateThresholds(rows.map((i) => X[i]![f]!), rand, 6)) {
      const l: number[] = [];
      const r: number[] = [];
      for (const i of rows) (X[i]![f]! <= t ? l : r).push(i);
      if (l.length < minLeaf || r.length < minLeaf) continue;
      const gain = parent - (sse(l) + sse(r));
      if (!best || gain > best.gain) best = { f, t, gain, l, r };
    }
  }
  if (!best || best.gain <= 1e-9) return { value: [mean] };
  return {
    feature: best.f,
    threshold: best.t,
    left: growRegTree(X, g, best.l, depth + 1, maxDepth, minLeaf, rand),
    right: growRegTree(X, g, best.r, depth + 1, maxDepth, minLeaf, rand),
  };
}

function treePredict(node: TreeNode, x: number[]): number[] {
  let n = node;
  while (n.value === undefined) {
    n = x[n.feature!]! <= n.threshold! ? n.left! : n.right!;
  }
  return n.value;
}

/* ------------------------------------------------------------------ */
/* Members                                                             */
/* ------------------------------------------------------------------ */

export type ModelKind = "logistic" | "forest" | "boosting" | "mlp";

export const MODEL_LABELS: Record<ModelKind, string> = {
  logistic: "Logistic regression",
  forest: "Random forest",
  boosting: "Gradient boosting",
  mlp: "Neural network (MLP)",
};

export const MODEL_DESCRIPTIONS: Record<ModelKind, string> = {
  logistic: "Linear softmax baseline — fast, well calibrated, easy to audit.",
  forest: "50 bagged decision trees with feature subsampling — captures non-linear interactions.",
  boosting: "Additive trees fit to the gradient of the multiclass loss — sharper, more prone to overfit.",
  mlp: "One hidden layer (16 tanh units) — the optional deep model; slowest to train.",
};

export const ALL_MODELS: ModelKind[] = ["logistic", "forest", "boosting", "mlp"];

type Predictor = (x: number[]) => number[];

function fitForest(X: number[][], y: number[], seed: number): Predictor {
  const rand = rng(seed);
  const nTrees = 50;
  const mtry = Math.max(2, Math.round(Math.sqrt(X[0]!.length)));
  const trees: TreeNode[] = [];
  for (let t = 0; t < nTrees; t++) {
    const rows = Array.from({ length: X.length }, () => Math.floor(rand() * X.length));
    trees.push(growClassTree(X, y, rows, 0, 7, 8, mtry, rand));
  }
  return (x) => {
    const acc = new Array(K).fill(0);
    for (const t of trees) {
      const d = treePredict(t, x);
      for (let k = 0; k < K; k++) acc[k] += d[k]! / trees.length;
    }
    return acc;
  };
}

function fitBoosting(X: number[][], y: number[], seed: number): Predictor {
  const rand = rng(seed);
  const rounds = 40;
  const lr = 0.2;
  const n = X.length;
  const F = Array.from({ length: n }, () => new Array<number>(K).fill(0));
  const trees: TreeNode[][] = [];
  const rows = Array.from({ length: n }, (_, i) => i);
  for (let r = 0; r < rounds; r++) {
    const P = F.map(softmax);
    const round: TreeNode[] = [];
    for (let k = 0; k < K; k++) {
      const grad = P.map((p, i) => (y[i] === k ? 1 : 0) - p[k]!);
      const tree = growRegTree(X, grad, rows, 0, 3, 10, rand);
      round.push(tree);
      for (let i = 0; i < n; i++) F[i]![k]! += lr * treePredict(tree, X[i]!)[0]!;
    }
    trees.push(round);
  }
  return (x) => {
    const f = new Array<number>(K).fill(0);
    for (const round of trees) for (let k = 0; k < K; k++) f[k]! += lr * treePredict(round[k]!, x)[0]!;
    return softmax(f);
  };
}

function fitMlp(X: number[][], y: number[], seed: number): Predictor {
  const rand = rng(seed);
  const d = X[0]!.length;
  const H = 16;
  const epochs = 250;
  const lr = 0.25;
  const l2 = 1e-4;
  const W1 = Array.from({ length: H }, () => Array.from({ length: d }, () => (rand() - 0.5) * 0.4));
  const b1 = new Array<number>(H).fill(0);
  const W2 = Array.from({ length: K }, () => Array.from({ length: H }, () => (rand() - 0.5) * 0.4));
  const b2 = new Array<number>(K).fill(0);
  const counts = [0, 0, 0];
  for (const l of y) counts[l]! += 1;
  const cw = counts.map((c) => (c > 0 ? y.length / (K * c) : 1));

  const forward = (x: number[]) => {
    const h = W1.map((w, j) => Math.tanh(x.reduce((s, v, i) => s + v * w[i]!, 0) + b1[j]!));
    const o = W2.map((w, k) => h.reduce((s, v, j) => s + v * w[j]!, 0) + b2[k]!);
    return { h, p: softmax(o) };
  };

  for (let ep = 0; ep < epochs; ep++) {
    const gW1 = W1.map((w) => w.map(() => 0));
    const gb1 = new Array<number>(H).fill(0);
    const gW2 = W2.map((w) => w.map(() => 0));
    const gb2 = new Array<number>(K).fill(0);
    let tot = 0;
    for (let i = 0; i < X.length; i++) {
      const xi = X[i]!;
      const { h, p } = forward(xi);
      const sw = cw[y[i]!]!;
      tot += sw;
      const dOut = p.map((v, k) => (v - (y[i] === k ? 1 : 0)) * sw);
      const dH = new Array<number>(H).fill(0);
      for (let k = 0; k < K; k++) {
        gb2[k]! += dOut[k]!;
        for (let j = 0; j < H; j++) {
          gW2[k]![j]! += dOut[k]! * h[j]!;
          dH[j]! += dOut[k]! * W2[k]![j]!;
        }
      }
      for (let j = 0; j < H; j++) {
        const dz = dH[j]! * (1 - h[j]! ** 2);
        gb1[j]! += dz;
        for (let f = 0; f < d; f++) gW1[j]![f]! += dz * xi[f]!;
      }
    }
    const s = lr / Math.max(tot, 1);
    for (let k = 0; k < K; k++) {
      b2[k]! -= s * gb2[k]!;
      for (let j = 0; j < H; j++) W2[k]![j]! -= s * gW2[k]![j]! + lr * l2 * W2[k]![j]!;
    }
    for (let j = 0; j < H; j++) {
      b1[j]! -= s * gb1[j]!;
      for (let f = 0; f < d; f++) W1[j]![f]! -= s * gW1[j]![f]! + lr * l2 * W1[j]![f]!;
    }
  }
  return (x) => forward(x).p;
}

function fitLogistic(X: number[][], y: number[]): Predictor {
  const { W, b } = trainSoftmax(X, y, { epochs: 400 });
  return (x) => softmax(W.map((wk, k) => x.reduce((s, v, j) => s + v * wk[j]!, 0) + b[k]!));
}

/* ------------------------------------------------------------------ */
/* Ensemble                                                            */
/* ------------------------------------------------------------------ */

export interface EnsembleConfig {
  models: ModelKind[];
  /** Relative weights, normalised internally. Missing entries default to 1. */
  weights: Partial<Record<ModelKind, number>>;
}

export const DEFAULT_ENSEMBLE: EnsembleConfig = {
  models: ["logistic", "forest", "boosting"],
  weights: { logistic: 1, forest: 1, boosting: 1, mlp: 1 },
};

export interface MemberResult {
  kind: ModelKind;
  label: string;
  weight: number;
  /** [DOWN, NEUTRAL, UP] for the latest bar */
  proba: number[];
  direction: Direction;
  metrics: Metrics;
}

export interface EnsembleResult {
  members: MemberResult[];
  /** Weighted-average probabilities, [DOWN, NEUTRAL, UP] */
  proba: number[];
  direction: Direction;
  /** 0 = unanimous, 1 = maximum disagreement between members */
  disagreement: number;
  /** Largest gap between members on P(UP) */
  probSpread: number;
  consensus: boolean;
  counts: { train: number; val: number; test: number };
  scaler: Standardizer;
  featureNames: readonly string[];
  horizon: number;
  trainedAt: number;
}

const argmax = (p: number[]) => p.indexOf(Math.max(...p));

/**
 * Trains every configured member on the same chronological split (scaler fit on
 * train only), evaluates each on the held-out test slice, and combines the
 * latest-bar probabilities with the configured weights.
 */
export function trainEnsemble(
  candles: Candle[],
  horizon: number,
  latestRow: number[],
  config: EnsembleConfig = DEFAULT_ENSEMBLE,
): EnsembleResult {
  const kinds = config.models.length ? config.models : DEFAULT_ENSEMBLE.models;
  const ds = buildDataset(candles, horizon);
  if (ds.X.length < 200) throw new Error("Insufficient historical data to train the ensemble");
  const { train, val, test } = chronoSplit(ds);
  const scaler = fitScaler(train.X);
  const Xtr = applyScaler(train.X, scaler);
  const Xte = applyScaler(test.X, scaler);
  const xLatest = latestRow.map((v, j) => (v - scaler.mean[j]!) / scaler.std[j]!);
  const seed = candles.length * 7919 + horizon;

  const members: MemberResult[] = kinds.map((kind) => {
    const predictor =
      kind === "forest"
        ? fitForest(Xtr, train.y, seed)
        : kind === "boosting"
          ? fitBoosting(Xtr, train.y, seed)
          : kind === "mlp"
            ? fitMlp(Xtr, train.y, seed)
            : fitLogistic(Xtr, train.y);
    const proba = predictor(xLatest);
    return {
      kind,
      label: MODEL_LABELS[kind],
      weight: Math.max(0, config.weights[kind] ?? 1),
      proba,
      direction: CLASS_ORDER[argmax(proba)]!,
      metrics: evaluate(Xte.map(predictor), test.y),
    };
  });

  const totalWeight = members.reduce((s, m) => s + m.weight, 0) || members.length;
  const proba = new Array<number>(K).fill(0);
  for (const m of members) {
    const w = (m.weight || (totalWeight ? 0 : 1)) / totalWeight;
    for (let k = 0; k < K; k++) proba[k]! += m.proba[k]! * w;
  }
  const sum = proba.reduce((a, b) => a + b, 0) || 1;
  for (let k = 0; k < K; k++) proba[k]! /= sum;

  const votes = members.map((m) => argmax(m.proba));
  const tally = [0, 0, 0];
  for (const v of votes) tally[v]! += 1;
  const modal = Math.max(...tally);
  const disagreement = members.length > 1 ? 1 - modal / members.length : 0;
  const ups = members.map((m) => m.proba[2]!);
  const probSpread = Math.max(...ups) - Math.min(...ups);

  return {
    members,
    proba,
    direction: CLASS_ORDER[argmax(proba)]!,
    disagreement,
    probSpread,
    consensus: disagreement === 0,
    counts: { train: train.X.length, val: val.X.length, test: test.X.length },
    scaler,
    featureNames: FEATURE_NAMES,
    horizon,
    trainedAt: Date.now(),
  };
}
