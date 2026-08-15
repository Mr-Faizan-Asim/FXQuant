import { computeIndicators, featureRow, MIN_WARMUP } from "./features";
import {
  applyScaler,
  buildDataset,
  chronoSplit,
  fitScaler,
  predictProba,
  trainSoftmax,
} from "./model";
import { DEFAULT_SIGNAL_CONFIG, generateSignal, type SignalConfig } from "./signal";
import type { Candle } from "./types";

export interface BacktestConfig {
  startingCapital: number;
  riskPerTradePct: number;
  spreadPips: number;
  slippagePips: number;
  commissionPerTrade: number;
  maxBarsInTrade: number;
  signal: SignalConfig;
  horizon: number;
}

export const DEFAULT_BACKTEST: BacktestConfig = {
  startingCapital: 10_000,
  riskPerTradePct: 1,
  spreadPips: 1.2,
  slippagePips: 0.3,
  commissionPerTrade: 0,
  maxBarsInTrade: 40,
  signal: DEFAULT_SIGNAL_CONFIG,
  horizon: 5,
};

export interface BacktestTrade {
  side: "BUY" | "SELL";
  entryTime: number;
  exitTime: number;
  entry: number;
  exit: number;
  stopLoss: number;
  takeProfit: number;
  units: number;
  pnl: number;
  returnPct: number;
  reason: "stop" | "target" | "timeout";
  probability: number;
}

export interface BacktestResult {
  trades: BacktestTrade[];
  equity: { time: number; equity: number; drawdown: number }[];
  metrics: Record<string, number>;
  oosFrom: number;
  oosTo: number;
}

/**
 * Walk-forward-free, strictly out-of-sample backtest:
 * the model is fit on the chronological training slice only, and the simulation
 * runs on the untouched test slice. Bars are processed in order; exits are
 * evaluated with next-bar high/low, never with information from the entry bar's future.
 */
export function runBacktest(
  candles: Candle[],
  pipSize: number,
  cfg: BacktestConfig = DEFAULT_BACKTEST,
): BacktestResult {
  const ind = computeIndicators(candles);
  const ds = buildDataset(candles, cfg.horizon);
  if (ds.X.length < 200) throw new Error("Insufficient historical data to backtest");
  const { train, test } = chronoSplit(ds);
  const scaler = fitScaler(train.X);
  const { W, b } = trainSoftmax(applyScaler(train.X, scaler), train.y, { epochs: 300 });
  const model = { W, b, scaler };

  const startIdx = Math.max(test.index[0] ?? MIN_WARMUP, MIN_WARMUP);
  const endIdx = candles.length - 1;

  let balance = cfg.startingCapital;
  let peak = balance;
  const trades: BacktestTrade[] = [];
  const equity: { time: number; equity: number; drawdown: number }[] = [];
  const cost = (cfg.spreadPips + cfg.slippagePips) * pipSize;

  let open:
    | (Omit<BacktestTrade, "exit" | "exitTime" | "pnl" | "returnPct" | "reason"> & { bars: number })
    | null = null;

  for (let i = startIdx; i <= endIdx; i++) {
    const c = candles[i]!;

    if (open) {
      open.bars += 1;
      const hitStop = open.side === "BUY" ? c.low <= open.stopLoss : c.high >= open.stopLoss;
      const hitTarget = open.side === "BUY" ? c.high >= open.takeProfit : c.low <= open.takeProfit;
      let exit: number | null = null;
      let reason: BacktestTrade["reason"] = "timeout";
      // Conservative: if both touched inside one bar, assume the stop filled first.
      if (hitStop) {
        exit = open.stopLoss;
        reason = "stop";
      } else if (hitTarget) {
        exit = open.takeProfit;
        reason = "target";
      } else if (open.bars >= cfg.maxBarsInTrade) {
        exit = c.close;
        reason = "timeout";
      }
      if (exit != null) {
        const dir = open.side === "BUY" ? 1 : -1;
        const gross = (exit - open.entry) * dir * open.units;
        const pnl = gross - cfg.commissionPerTrade;
        balance += pnl;
        trades.push({
          side: open.side,
          entryTime: open.entryTime,
          exitTime: c.time,
          entry: open.entry,
          exit,
          stopLoss: open.stopLoss,
          takeProfit: open.takeProfit,
          units: open.units,
          pnl,
          returnPct: (pnl / cfg.startingCapital) * 100,
          reason,
          probability: open.probability,
        });
        open = null;
      }
    }

    if (!open) {
      const row = featureRow(candles, ind, i);
      if (row) {
        const proba = predictProba(model, row);
        const sig = generateSignal(candles, ind, i, proba, cfg.signal);
        if (sig.action !== "HOLD") {
          const dir = sig.action === "BUY" ? 1 : -1;
          const entry = sig.entry + dir * cost; // pay spread + slippage on entry
          const riskAmount = (balance * cfg.riskPerTradePct) / 100;
          const dist = Math.abs(entry - sig.stopLoss);
          const units = dist > 0 ? riskAmount / dist : 0;
          if (units > 0) {
            open = {
              side: sig.action,
              entryTime: c.time,
              entry,
              stopLoss: sig.stopLoss,
              takeProfit: sig.takeProfit,
              units,
              bars: 0,
              probability: sig.probability,
            };
          }
        }
      }
    }

    peak = Math.max(peak, balance);
    equity.push({ time: c.time, equity: balance, drawdown: (balance - peak) / peak });
  }

  return {
    trades,
    equity,
    metrics: computeMetrics(trades, equity, cfg.startingCapital),
    oosFrom: candles[startIdx]?.time ?? 0,
    oosTo: candles[endIdx]?.time ?? 0,
  };
}

export function computeMetrics(
  trades: BacktestTrade[],
  equity: { time: number; equity: number; drawdown: number }[],
  startingCapital: number,
): Record<string, number> {
  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl <= 0);
  const grossWin = wins.reduce((s, t) => s + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const final = equity.at(-1)?.equity ?? startingCapital;
  const totalReturn = (final / startingCapital - 1) * 100;

  const rets: number[] = [];
  for (let i = 1; i < equity.length; i++) {
    const prev = equity[i - 1]!.equity;
    rets.push(prev ? (equity[i]!.equity - prev) / prev : 0);
  }
  const mean = rets.length ? rets.reduce((a, v) => a + v, 0) / rets.length : 0;
  const sd = rets.length ? Math.sqrt(rets.reduce((a, v) => a + (v - mean) ** 2, 0) / rets.length) : 0;
  const downside = rets.filter((r) => r < 0);
  const dsd = downside.length
    ? Math.sqrt(downside.reduce((a, v) => a + v ** 2, 0) / downside.length)
    : 0;
  const ann = Math.sqrt(252);
  const durationYears =
    equity.length > 1
      ? Math.max((equity.at(-1)!.time - equity[0]!.time) / (365.25 * 864e5), 1 / 365)
      : 1;

  let maxWinStreak = 0;
  let maxLossStreak = 0;
  let w = 0;
  let l = 0;
  for (const t of trades) {
    if (t.pnl > 0) {
      w++;
      l = 0;
    } else {
      l++;
      w = 0;
    }
    maxWinStreak = Math.max(maxWinStreak, w);
    maxLossStreak = Math.max(maxLossStreak, l);
  }

  const winRate = trades.length ? wins.length / trades.length : 0;
  const avgWin = wins.length ? grossWin / wins.length : 0;
  const avgLoss = losses.length ? grossLoss / losses.length : 0;

  return {
    totalReturnPct: totalReturn,
    annualizedReturnPct: (Math.pow(final / startingCapital, 1 / durationYears) - 1) * 100,
    finalEquity: final,
    sharpe: sd ? (mean / sd) * ann : 0,
    sortino: dsd ? (mean / dsd) * ann : 0,
    maxDrawdownPct: Math.min(0, ...equity.map((e) => e.drawdown)) * 100,
    winRatePct: winRate * 100,
    profitFactor: grossLoss ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0,
    avgWin,
    avgLoss,
    trades: trades.length,
    expectancy: winRate * avgWin - (1 - winRate) * avgLoss,
    largestWin: wins.length ? Math.max(...wins.map((t) => t.pnl)) : 0,
    largestLoss: losses.length ? Math.min(...losses.map((t) => t.pnl)) : 0,
    maxWinStreak,
    maxLossStreak,
  };
}
