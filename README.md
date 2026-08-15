# FXQuant — AI Forex Research & Paper Trading Terminal

A quantitative forex research platform: real market-data provider abstraction, causal feature
engineering, a genuinely trained direction model, transparent signals, out-of-sample backtesting
and paper trading.

> AI predictions are probabilistic estimates, not financial advice. Past performance does not
> guarantee future results. Paper trading should be used before considering any real-money strategy.
> This version cannot place real-money trades.

## Stack

This project runs on the Lovable TanStack Start runtime (React 19 + TypeScript + Vite + Tailwind v4
+ shadcn/ui), deployed to an edge worker. A Python/FastAPI service is not part of this runtime, so
the whole pipeline — data access, indicators, model training, backtesting — is implemented in
TypeScript. Server-only work (provider credentials, HTTP fetching) happens inside a server function;
CPU-bound model training runs in the browser so no request is blocked by training.

## Getting started

```bash
bun install
bun run dev        # http://localhost:8080
bunx vitest run    # pipeline / leakage / backtest tests
bun run build      # production build
```

Copy `.env.example` and set provider credentials to leave demo mode:

```
FOREX_API_KEY=...
FOREX_API_URL=https://api.twelvedata.com
```

Both variables are read **inside the server function handler only** — they are never sent to the
browser. With no credentials the app runs on a deterministic sample dataset and every screen is
labelled **DEMO DATA**. If a configured provider fails, the UI shows "Market data unavailable"
instead of substituting fabricated prices.

## Architecture

```
src/lib/forex/
  types.ts        OHLCV + shared domain types
  pairs.ts        10 majors/crosses, pip size, digits, timeframes
  providers.ts    MarketDataProvider interface + DemoProvider + HttpForexProvider + validation
  indicators.ts   SMA/EMA/RSI/MACD/Stochastic/ROC/ATR/Bollinger/rolling stats (all causal)
  features.ts     25-feature matrix, warm-up handling, no imputation from the future
  model.ts        dataset labelling, chronological split, scaler, softmax classifier, metrics, walk-forward
  signal.ts       regime detection, BUY/SELL/HOLD engine, "why this signal", position sizing
  backtest.ts     out-of-sample event loop with spread/slippage + performance metrics
  market.functions.ts  server function that fetches candles through the provider
src/lib/analysis.ts    pipeline orchestration + TanStack Query options
src/lib/paper/store.ts paper account, positions, trades (browser-persisted)
src/routes/            landing, dashboard, screener, market detail, backtest, paper, models
```

### Pipeline

Market data → validation/cleaning → causal indicators → feature matrix → forward-return labels with
an ATR-scaled NEUTRAL band → chronological 70/15/15 split → scaler fit on train only → softmax
training with class weights → evaluation (accuracy, precision, recall, F1, ROC-AUC, Brier,
calibration) → probability output → signal engine → backtest.

### Leakage protections (tested)

- Indicators are strictly causal; warm-up is `NaN` and rows with `NaN` are dropped, never filled.
- Rows whose forward-label window would exceed the dataset are removed.
- Splits are chronological — the dataset is never shuffled.
- Standardisation statistics are fit on the training slice only.
- The backtest simulates only on the untouched test slice, pays spread + slippage on entry and
  assumes the stop fills first when both stop and target are touched in one bar.
- `src/lib/forex/__tests__/pipeline.test.ts` asserts each of these, including that a feature row
  computed with future candles present is identical to one computed without them.

### Model evaluation philosophy

Accuracy is not the objective. Calibration (Brier score, calibration buckets), ROC-AUC, payoff ratio
and trading costs decide whether a model is useful; a well-calibrated 60% model can beat a
poorly-calibrated 70% one. The Models page shows all of these plus a 5-fold walk-forward run.

## Current scope and what is not built yet

Implemented: provider abstraction and demo mode, all timeframes and ten pairs, candlestick chart
with indicator toggles and signal markers, indicators, model training and metrics, walk-forward
validation, probabilistic signals with full explanation, regime detection, risk sizing and warnings,
out-of-sample backtesting with equity/drawdown curves and trade log, paper trading with positions,
history and P&L, screener with filters, responsive dark terminal UI, error/empty/loading states.

Not implemented yet (needs Lovable Cloud enabled for Postgres + auth): user accounts and login,
server-side persistence of predictions/backtests/paper accounts, prediction-history evaluation after
expiry, alerts, ensemble of multiple model families (Random Forest / gradient boosting / LSTM),
and scheduled retraining jobs. The code is structured so these slot in behind the existing
interfaces.
