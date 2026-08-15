import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { getPair } from "./pairs";
import type { CandleResponse, Timeframe } from "./types";

const schema = z.object({
  pair: z.string().min(6).max(8),
  timeframe: z.enum(["1m", "5m", "15m", "30m", "1h", "4h", "1d"]),
  limit: z.number().int().min(100).max(3000).default(1200),
});

/**
 * Candles are always fetched server-side so provider credentials never reach
 * the browser. Falls back to the labelled demo dataset when no key is set,
 * and reports provider failures explicitly instead of inventing prices.
 */
export const getCandles = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => schema.parse(data))
  .handler(async ({ data }): Promise<CandleResponse> => {
    const { resolveProvider, validateAndClean } = await import("./providers");
    const pair = getPair(data.pair);
    if (!pair) throw new Error(`Unsupported pair: ${data.pair}`);

    const provider = resolveProvider({
      FOREX_API_KEY: process.env["FOREX_API_KEY"],
      FOREX_API_URL: process.env["FOREX_API_URL"],
    });

    try {
      const raw = await provider.fetchCandles(pair.symbol, data.timeframe as Timeframe, data.limit);
      const candles = validateAndClean(raw);
      if (!candles.length) throw new Error("Provider returned no usable candles");
      return {
        pair: pair.symbol,
        timeframe: data.timeframe as Timeframe,
        candles,
        source: provider.isDemo ? "demo" : "live",
        providerId: provider.id,
        fetchedAt: Date.now(),
      };
    } catch (err) {
      console.error("[market-data] provider failure", {
        provider: provider.id,
        pair: pair.symbol,
        timeframe: data.timeframe,
        message: err instanceof Error ? err.message : String(err),
      });
      return {
        pair: pair.symbol,
        timeframe: data.timeframe as Timeframe,
        candles: [],
        source: provider.isDemo ? "demo" : "live",
        providerId: provider.id,
        fetchedAt: Date.now(),
        error: "Market data unavailable",
      };
    }
  });
