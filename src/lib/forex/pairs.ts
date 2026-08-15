import type { PairMeta, Timeframe } from "./types";

const build = (symbol: string): PairMeta => {
  const [base, quote] = symbol.split("/") as [string, string];
  const jpy = quote === "JPY";
  return { symbol, base, quote, pipSize: jpy ? 0.01 : 0.0001, digits: jpy ? 3 : 5 };
};

export const PAIRS: PairMeta[] = [
  "EUR/USD",
  "GBP/USD",
  "USD/JPY",
  "USD/CHF",
  "AUD/USD",
  "USD/CAD",
  "NZD/USD",
  "EUR/GBP",
  "EUR/JPY",
  "GBP/JPY",
].map(build);

export const getPair = (symbol: string): PairMeta | undefined =>
  PAIRS.find((p) => p.symbol.toUpperCase() === symbol.toUpperCase());

/** URL-safe slug: EUR/USD <-> EURUSD */
export const toSlug = (symbol: string) => symbol.replace("/", "");
export const fromSlug = (slug: string) =>
  `${slug.slice(0, 3).toUpperCase()}/${slug.slice(3, 6).toUpperCase()}`;

export const TIMEFRAMES: { value: Timeframe; label: string; minutes: number }[] = [
  { value: "1m", label: "1 min", minutes: 1 },
  { value: "5m", label: "5 min", minutes: 5 },
  { value: "15m", label: "15 min", minutes: 15 },
  { value: "30m", label: "30 min", minutes: 30 },
  { value: "1h", label: "1 hour", minutes: 60 },
  { value: "4h", label: "4 hours", minutes: 240 },
  { value: "1d", label: "1 day", minutes: 1440 },
];

export const tfMinutes = (tf: Timeframe) =>
  TIMEFRAMES.find((t) => t.value === tf)?.minutes ?? 60;

export const formatPrice = (symbol: string, price: number) =>
  price.toFixed(getPair(symbol)?.digits ?? 5);
