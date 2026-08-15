import { z } from "zod";

export const predictionInput = z.object({
  pair: z.string().min(6).max(8),
  timeframe: z.string().min(2).max(3),
  horizon: z.number().int().min(1).max(200),
  action: z.enum(["BUY", "SELL", "HOLD"]),
  direction: z.enum(["UP", "DOWN", "NEUTRAL"]),
  probUp: z.number(),
  probDown: z.number(),
  probNeutral: z.number(),
  confidence: z.number(),
  entryPrice: z.number(),
  stopLoss: z.number().nullable().optional(),
  takeProfit: z.number().nullable().optional(),
  models: z
    .array(
      z.object({
        kind: z.string(),
        label: z.string(),
        weight: z.number(),
        up: z.number(),
        down: z.number(),
        neutral: z.number(),
        direction: z.string(),
        macroF1: z.number(),
      }),
    )
    .default([]),
  disagreement: z.number().default(0),
  expiresAt: z.string(),
});
export type PredictionInput = z.infer<typeof predictionInput>;

export const backtestInput = z.object({
  pair: z.string(),
  timeframe: z.string(),
  horizon: z.number().int(),
  config: z.record(z.string(), z.unknown()).default({}),
  metrics: z.record(z.string(), z.unknown()).default({}),
  equity: z.array(z.object({ time: z.number(), equity: z.number() })).default([]),
});

export const openPositionInput = z.object({
  pair: z.string(),
  side: z.enum(["BUY", "SELL"]),
  units: z.number().positive(),
  entry: z.number().positive(),
  stopLoss: z.number().nullable(),
  takeProfit: z.number().nullable(),
});

export const closePositionInput = z.object({
  id: z.string().uuid(),
  price: z.number().positive(),
});

export const paperSettingsInput = z.object({
  riskPerTradePct: z.number().min(0.1).max(20).optional(),
  maxOpenTrades: z.number().int().min(1).max(20).optional(),
  maxDailyLossPct: z.number().min(1).max(50).optional(),
});
