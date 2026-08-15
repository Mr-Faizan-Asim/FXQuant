import { tfMinutes, getPair } from "./pairs";
import type { Candle, CandleResponse, Timeframe } from "./types";

/**
 * Provider abstraction. Add a new provider by implementing this interface and
 * registering it in `resolveProvider`. Nothing else in the app depends on a
 * concrete provider.
 */
export interface MarketDataProvider {
  id: string;
  label: string;
  /** true when the provider serves clearly-labelled sample data */
  isDemo: boolean;
  supportsVolume: boolean;
  fetchCandles(pair: string, timeframe: Timeframe, limit: number): Promise<Candle[]>;
}

/* ------------------------------------------------------------------ */
/* Demo provider: deterministic synthetic sample series (NOT live data) */
/* ------------------------------------------------------------------ */

const BASE_PRICE: Record<string, number> = {
  "EUR/USD": 1.0854,
  "GBP/USD": 1.2741,
  "USD/JPY": 151.32,
  "USD/CHF": 0.9042,
  "AUD/USD": 0.6612,
  "USD/CAD": 1.3585,
  "NZD/USD": 0.6098,
  "EUR/GBP": 0.8518,
  "EUR/JPY": 164.21,
  "GBP/JPY": 192.78,
};

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/**
 * Sample dataset generator: regime-switching drift + stochastic volatility.
 * Deterministic per (pair, timeframe) so results are reproducible.
 * This is sample data for demonstration — it is never presented as live.
 */
export class DemoProvider implements MarketDataProvider {
  id = "demo";
  label = "Sample dataset (demo)";
  isDemo = true;
  supportsVolume = false;

  async fetchCandles(pair: string, timeframe: Timeframe, limit: number): Promise<Candle[]> {
    const meta = getPair(pair);
    const rnd = mulberry32(hash(`${pair}|${timeframe}`));
    const step = tfMinutes(timeframe) * 60_000;
    const now = Math.floor(Date.now() / step) * step;
    const start = now - (limit - 1) * step;
    const pip = meta?.pipSize ?? 0.0001;
    let price = BASE_PRICE[pair] ?? 1.1;
    let drift = 0;
    let vol = pip * 6;
    const out: Candle[] = [];
    for (let i = 0; i < limit; i++) {
      if (i % 90 === 0) drift = (rnd() - 0.5) * pip * 1.4;
      if (i % 30 === 0) vol = pip * (3 + rnd() * 9);
      const shock = (rnd() + rnd() + rnd() - 1.5) * vol;
      const open = price;
      const close = open + drift + shock;
      const wick = vol * (0.4 + rnd());
      const high = Math.max(open, close) + wick * rnd();
      const low = Math.min(open, close) - wick * rnd();
      price = close;
      out.push({
        time: start + i * step,
        open,
        high,
        low,
        close,
        volume: null, // provider has no FX volume — not fabricated
      });
    }
    return out;
  }
}

/* ------------------------------------------------------------------ */
/* Twelve Data style HTTP provider (credentials from env, server-side)  */
/* ------------------------------------------------------------------ */

const TF_MAP: Record<Timeframe, string> = {
  "1m": "1min",
  "5m": "5min",
  "15m": "15min",
  "30m": "30min",
  "1h": "1h",
  "4h": "4h",
  "1d": "1day",
};

export class HttpForexProvider implements MarketDataProvider {
  id = "http";
  label = "Live provider";
  isDemo = false;
  supportsVolume = false;

  constructor(
    private baseUrl: string,
    private apiKey: string,
  ) {}

  async fetchCandles(pair: string, timeframe: Timeframe, limit: number): Promise<Candle[]> {
    const url = new URL(`${this.baseUrl.replace(/\/$/, "")}/time_series`);
    url.searchParams.set("symbol", pair);
    url.searchParams.set("interval", TF_MAP[timeframe]);
    url.searchParams.set("outputsize", String(Math.min(limit, 5000)));
    url.searchParams.set("format", "JSON");
    url.searchParams.set("apikey", this.apiKey);

    const res = await fetch(url, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`Provider HTTP ${res.status}`);
    const json = (await res.json()) as {
      status?: string;
      message?: string;
      values?: { datetime: string; open: string; high: string; low: string; close: string; volume?: string }[];
    };
    if (json.status === "error" || !json.values) {
      throw new Error(json.message ?? "Provider returned no data");
    }
    return json.values
      .map((v) => ({
        time: new Date(v.datetime.replace(" ", "T") + "Z").getTime(),
        open: Number(v.open),
        high: Number(v.high),
        low: Number(v.low),
        close: Number(v.close),
        volume: v.volume != null && Number(v.volume) > 0 ? Number(v.volume) : null,
      }))
      .filter((c) => Number.isFinite(c.close) && Number.isFinite(c.time))
      .sort((a, b) => a.time - b.time);
  }
}

/** Chooses the provider from env; falls back to the labelled demo dataset. */
export function resolveProvider(env: {
  FOREX_API_KEY?: string | undefined;
  FOREX_API_URL?: string | undefined;
}): MarketDataProvider {
  if (env.FOREX_API_KEY && env.FOREX_API_URL) {
    return new HttpForexProvider(env.FOREX_API_URL, env.FOREX_API_KEY);
  }
  return new DemoProvider();
}

/** Basic OHLCV validation + cleaning: drops malformed / duplicate bars. */
export function validateAndClean(candles: Candle[]): Candle[] {
  const seen = new Set<number>();
  return candles
    .filter((c) => {
      if (!Number.isFinite(c.time) || seen.has(c.time)) return false;
      seen.add(c.time);
      const vals = [c.open, c.high, c.low, c.close];
      if (!vals.every((v) => Number.isFinite(v) && v > 0)) return false;
      return c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close);
    })
    .sort((a, b) => a.time - b.time);
}

export type { CandleResponse };
