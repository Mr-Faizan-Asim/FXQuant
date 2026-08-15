import { queryOptions } from "@tanstack/react-query";

import { computeIndicators, featureRow, type IndicatorSet } from "./forex/features";
import { trainEnsemble, type EnsembleConfig, type EnsembleResult } from "./forex/ensemble";
import { getCandles } from "./forex/market.functions";
import { getPair, toSlug } from "./forex/pairs";
import { trainModel, type TrainResult } from "./forex/model";
import { DEFAULT_SIGNAL_CONFIG, generateSignal, type TradeSignal } from "./forex/signal";
import type { CandleResponse, Timeframe } from "./forex/types";

export const candlesQuery = (pair: string, timeframe: Timeframe, limit = 1200) =>
  queryOptions({
    queryKey: ["candles", pair, timeframe, limit],
    queryFn: () => getCandles({ data: { pair, timeframe, limit } }),
    staleTime: 30_000,
  });

export interface Analysis {
  data: CandleResponse;
  indicators: IndicatorSet;
  training: TrainResult;
  signal: TradeSignal;
  lastIndex: number;
  status: "ok";
}

export type AnalysisResult =
  | Analysis
  | { status: "no-data"; message: string; data: CandleResponse }
  | { status: "insufficient"; message: string; data: CandleResponse };

/** Runs the full pipeline in the browser: indicators -> dataset -> model -> signal. */
export function analyse(
  data: CandleResponse,
  horizon: number,
  epochs = 400,
): AnalysisResult {
  if (data.error || data.candles.length === 0) {
    return { status: "no-data", message: data.error ?? "Market data unavailable", data };
  }
  const indicators = computeIndicators(data.candles);
  let training: TrainResult;
  try {
    training = trainModel(data.candles, horizon, { epochs });
  } catch (err) {
    return {
      status: "insufficient",
      message: err instanceof Error ? err.message : "Insufficient historical data",
      data,
    };
  }
  const lastIndex = data.candles.length - 1;
  const row = featureRow(data.candles, indicators, lastIndex);
  if (!row) {
    return { status: "insufficient", message: "Insufficient historical data", data };
  }
  const proba = predict(training, row);
  const signal = generateSignal(data.candles, indicators, lastIndex, proba, DEFAULT_SIGNAL_CONFIG);
  return { status: "ok", data, indicators, training, signal, lastIndex };
}

function predict(training: TrainResult, row: number[]) {
  const { W, b, scaler } = training.model;
  const x = row.map((v, j) => (v - scaler.mean[j]!) / scaler.std[j]!);
  const z = W.map((wk, k) => x.reduce((s, v, j) => s + v * wk[j]!, 0) + b[k]!);
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const sum = e.reduce((a, v) => a + v, 0);
  return e.map((v) => v / sum);
}

export const analysisQuery = (
  pair: string,
  timeframe: Timeframe,
  horizon: number,
  opts: { limit?: number; epochs?: number } = {},
) => {
  const limit = opts.limit ?? 1200;
  const epochs = opts.epochs ?? 400;
  return queryOptions({
    queryKey: ["analysis", pair, timeframe, horizon, limit, epochs],
    queryFn: async (): Promise<AnalysisResult> => {
      const data = await getCandles({ data: { pair, timeframe, limit } });
      return analyse(data, horizon, epochs);
    },
    staleTime: 60_000,
  });
};

/* ------------------------- ensemble pipeline ------------------------- */

export interface EnsembleAnalysis {
  status: "ok";
  data: CandleResponse;
  indicators: IndicatorSet;
  ensemble: EnsembleResult;
  signal: TradeSignal;
  lastIndex: number;
}

export type EnsembleAnalysisResult =
  | EnsembleAnalysis
  | { status: "no-data"; message: string; data: CandleResponse }
  | { status: "insufficient"; message: string; data: CandleResponse };

export function analyseEnsemble(
  data: CandleResponse,
  horizon: number,
  config: EnsembleConfig,
): EnsembleAnalysisResult {
  if (data.error || data.candles.length === 0) {
    return { status: "no-data", message: data.error ?? "Market data unavailable", data };
  }
  const indicators = computeIndicators(data.candles);
  const lastIndex = data.candles.length - 1;
  const row = featureRow(data.candles, indicators, lastIndex);
  if (!row) return { status: "insufficient", message: "Insufficient historical data", data };
  let ensemble: EnsembleResult;
  try {
    ensemble = trainEnsemble(data.candles, horizon, row, config);
  } catch (err) {
    return {
      status: "insufficient",
      message: err instanceof Error ? err.message : "Insufficient historical data",
      data,
    };
  }
  const signal = generateSignal(
    data.candles,
    indicators,
    lastIndex,
    ensemble.proba,
    DEFAULT_SIGNAL_CONFIG,
  );
  return { status: "ok", data, indicators, ensemble, signal, lastIndex };
}

export const ensembleQuery = (
  pair: string,
  timeframe: Timeframe,
  horizon: number,
  config: EnsembleConfig,
  limit = 1200,
) =>
  queryOptions({
    queryKey: [
      "ensemble",
      pair,
      timeframe,
      horizon,
      limit,
      config.models.join(","),
      config.models.map((m) => config.weights[m] ?? 1).join(","),
    ],
    queryFn: async (): Promise<EnsembleAnalysisResult> => {
      const data = await getCandles({ data: { pair, timeframe, limit } });
      return analyseEnsemble(data, horizon, config);
    },
    staleTime: 60_000,
  });

export const pairHref = (symbol: string) => `/markets/${toSlug(symbol)}`;
export const pairMeta = getPair;

