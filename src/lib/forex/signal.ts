import type { IndicatorSet } from "./features";
import type { Candle, Direction, SignalAction } from "./types";

export type Regime =
  | "Strong Bullish"
  | "Bullish"
  | "Sideways"
  | "Bearish"
  | "Strong Bearish";

export interface RegimeInfo {
  trend: Regime;
  volatility: "Low" | "Medium" | "High";
  atrPct: number;
}

/** Rule + statistics based regime classification (slope of EMA50 in ATR units). */
export function detectRegime(candles: Candle[], ind: IndicatorSet, i: number): RegimeInfo {
  const close = candles[i]!.close;
  const a = ind.atr14[i]!;
  const ema50 = ind.ema[50]![i]!;
  const ema50Prev = ind.ema[50]![Math.max(i - 20, 0)]!;
  const slope = (ema50 - ema50Prev) / (a || 1e-9);
  const above = close > ema50;
  let trend: Regime = "Sideways";
  if (slope > 1.5) trend = "Strong Bullish";
  else if (slope > 0.4) trend = above ? "Bullish" : "Sideways";
  else if (slope < -1.5) trend = "Strong Bearish";
  else if (slope < -0.4) trend = !above ? "Bearish" : "Sideways";

  const atrPct = (a / close) * 100;
  const hist = ind.atr14.slice(Math.max(0, i - 200), i + 1).filter(Number.isFinite);
  const sorted = [...hist].sort((x, y) => x - y);
  const q = (p: number) => sorted[Math.floor(sorted.length * p)] ?? a;
  const volatility = a < q(0.33) ? "Low" : a > q(0.66) ? "High" : "Medium";
  return { trend, volatility, atrPct };
}

export interface SignalReason {
  ok: boolean;
  text: string;
}

export interface TradeSignal {
  action: SignalAction;
  direction: Direction;
  probability: number;
  probabilities: { up: number; down: number; neutral: number };
  entry: number;
  stopLoss: number;
  takeProfit: number;
  riskReward: number;
  strength: "Weak" | "Moderate" | "Strong";
  riskLevel: "Low" | "Moderate" | "High";
  regime: RegimeInfo;
  reasons: SignalReason[];
}

export interface SignalConfig {
  probThreshold: number; // e.g. 0.55
  minRR: number; // e.g. 1.5
  atrStopMult: number;
  atrTargetMult: number;
}

export const DEFAULT_SIGNAL_CONFIG: SignalConfig = {
  probThreshold: 0.55,
  minRR: 1.4,
  atrStopMult: 1.5,
  atrTargetMult: 2.5,
};

export function generateSignal(
  candles: Candle[],
  ind: IndicatorSet,
  i: number,
  proba: number[],
  cfg: SignalConfig = DEFAULT_SIGNAL_CONFIG,
): TradeSignal {
  const [pDown, pNeutral, pUp] = proba as [number, number, number];
  const c = candles[i]!;
  const entry = c.close;
  const a = ind.atr14[i]!;
  const regime = detectRegime(candles, ind, i);
  const bull = pUp >= pDown;
  const dominant = Math.max(pUp, pDown);
  const direction: Direction = pUp > pDown && pUp > pNeutral ? "UP" : pDown > pUp && pDown > pNeutral ? "DOWN" : "NEUTRAL";

  const stopDist = cfg.atrStopMult * a;
  const targetDist = cfg.atrTargetMult * a;
  const stopLoss = bull ? entry - stopDist : entry + stopDist;
  const takeProfit = bull ? entry + targetDist : entry - targetDist;
  const riskReward = targetDist / stopDist;

  const emaFast = ind.ema[20]![i]!;
  const emaSlow = ind.ema[50]![i]!;
  const rsiV = ind.rsi14[i]!;
  const macdHist = ind.macd.hist[i]!;

  const checks: SignalReason[] = [
    {
      ok: bull ? emaFast > emaSlow : emaFast < emaSlow,
      text: `EMA 20 ${emaFast > emaSlow ? "above" : "below"} EMA 50`,
    },
    { ok: bull ? rsiV > 50 : rsiV < 50, text: `RSI ${rsiV.toFixed(1)} ${rsiV > 50 ? "above" : "below"} 50` },
    { ok: bull ? macdHist > 0 : macdHist < 0, text: `MACD histogram ${macdHist > 0 ? "positive" : "negative"}` },
    {
      ok: dominant >= cfg.probThreshold,
      text: `Model probability ${(dominant * 100).toFixed(0)}% vs ${(cfg.probThreshold * 100).toFixed(0)}% threshold`,
    },
    { ok: riskReward >= cfg.minRR, text: `Risk/reward 1:${riskReward.toFixed(2)} (min 1:${cfg.minRR})` },
    {
      ok: bull ? regime.trend !== "Strong Bearish" : regime.trend !== "Strong Bullish",
      text: `Market regime: ${regime.trend}`,
    },
  ];

  const passed = checks.filter((r) => r.ok).length;
  const strength = passed >= 5 ? "Strong" : passed >= 4 ? "Moderate" : "Weak";
  const gate = dominant >= cfg.probThreshold && riskReward >= cfg.minRR && passed >= 4 && direction !== "NEUTRAL";
  const action: SignalAction = gate ? (bull ? "BUY" : "SELL") : "HOLD";
  const riskLevel = regime.volatility === "High" ? "High" : regime.volatility === "Low" ? "Low" : "Moderate";

  return {
    action,
    direction,
    probability: dominant,
    probabilities: { up: pUp, down: pDown, neutral: pNeutral },
    entry,
    stopLoss,
    takeProfit,
    riskReward,
    strength,
    riskLevel,
    regime,
    reasons: checks,
  };
}

/** Position size = account risk amount / stop distance (in price units). */
export function positionSize(balance: number, riskPct: number, entry: number, stop: number) {
  const riskAmount = (balance * riskPct) / 100;
  const dist = Math.abs(entry - stop);
  const units = dist > 0 ? riskAmount / dist : 0;
  return { riskAmount, distance: dist, units, lots: units / 100_000 };
}
