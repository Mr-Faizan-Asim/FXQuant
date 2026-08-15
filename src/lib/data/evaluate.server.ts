import { resolveProvider, validateAndClean } from "@/lib/forex/providers";
import { getPair } from "@/lib/forex/pairs";
import type { Timeframe } from "@/lib/forex/types";

export interface PendingPrediction {
  id: string;
  pair: string;
  timeframe: string;
  direction: string;
  entry_price: number;
  expires_at: string;
}

export interface Outcome {
  id: string;
  status: "evaluated";
  exit_price: number;
  actual_direction: "UP" | "DOWN" | "NEUTRAL";
  correct: boolean;
  return_pips: number;
  evaluated_at: string;
}

/**
 * Resolves the realised outcome of expired predictions by reading the candle
 * that closes at or after the prediction's expiry. Predictions whose expiry
 * candle has not printed yet are skipped (left pending) — never guessed.
 */
export async function resolveOutcomes(pending: PendingPrediction[]): Promise<Outcome[]> {
  const provider = resolveProvider({
    FOREX_API_KEY: process.env["FOREX_API_KEY"],
    FOREX_API_URL: process.env["FOREX_API_URL"],
  });

  const groups = new Map<string, PendingPrediction[]>();
  for (const p of pending) {
    const key = `${p.pair}|${p.timeframe}`;
    const list = groups.get(key) ?? [];
    list.push(p);
    groups.set(key, list);
  }

  const outcomes: Outcome[] = [];
  for (const [key, list] of groups) {
    const [pairSymbol, timeframe] = key.split("|") as [string, Timeframe];
    const meta = getPair(pairSymbol);
    if (!meta) continue;
    let candles;
    try {
      candles = validateAndClean(await provider.fetchCandles(meta.symbol, timeframe, 600));
    } catch (err) {
      console.error("[prediction-eval] provider failure", key, err);
      continue;
    }
    if (!candles.length) continue;

    for (const p of list) {
      const expiry = Date.parse(p.expires_at);
      const bar = candles.find((c) => c.time >= expiry);
      if (!bar) continue; // expiry candle has not printed yet
      const entry = Number(p.entry_price);
      const move = bar.close - entry;
      const band = 0.0005 * entry;
      const actual: Outcome["actual_direction"] =
        move > band ? "UP" : move < -band ? "DOWN" : "NEUTRAL";
      const sign = p.direction === "UP" ? 1 : p.direction === "DOWN" ? -1 : 0;
      outcomes.push({
        id: p.id,
        status: "evaluated",
        exit_price: bar.close,
        actual_direction: actual,
        correct: actual === p.direction,
        return_pips: (move / meta.pipSize) * sign,
        evaluated_at: new Date().toISOString(),
      });
    }
  }
  return outcomes;
}
