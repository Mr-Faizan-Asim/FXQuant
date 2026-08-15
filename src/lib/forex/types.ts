export type Timeframe = "1m" | "5m" | "15m" | "30m" | "1h" | "4h" | "1d";

export interface Candle {
  /** epoch ms, candle open time (UTC) */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** null when the provider does not supply FX volume — never fabricated */
  volume: number | null;
}

export interface PairMeta {
  symbol: string; // "EUR/USD"
  base: string;
  quote: string;
  pipSize: number;
  digits: number;
}

export interface CandleResponse {
  pair: string;
  timeframe: Timeframe;
  candles: Candle[];
  source: "demo" | "live";
  providerId: string;
  fetchedAt: number;
  error?: string;
}

export type Direction = "UP" | "DOWN" | "NEUTRAL";
export type SignalAction = "BUY" | "SELL" | "HOLD";
