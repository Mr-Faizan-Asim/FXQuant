import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { z } from "zod";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Shell, SourceBadge, Stat, StateMessage } from "@/components/terminal/Shell";
import { Skeleton } from "@/components/ui/skeleton";
import { candlesQuery } from "@/lib/analysis";
import { listBacktests, saveBacktest } from "@/lib/data/persistence.functions";
import type { backtestInput } from "@/lib/data/schemas";
import { DEFAULT_BACKTEST, runBacktest, type BacktestResult } from "@/lib/forex/backtest";
import { PAIRS, TIMEFRAMES, formatPrice, getPair } from "@/lib/forex/pairs";
import { DEFAULT_SIGNAL_CONFIG } from "@/lib/forex/signal";
import type { Timeframe } from "@/lib/forex/types";

export const Route = createFileRoute("/_authenticated/backtest")({
  head: () => ({
    meta: [
      { title: "Out-of-Sample Backtesting — FXQuant" },
      {
        name: "description",
        content:
          "Backtest the direction model on the untouched test slice with spread, slippage, risk-based sizing, equity and drawdown curves.",
      },
      { property: "og:title", content: "Out-of-Sample Backtesting — FXQuant" },
      {
        property: "og:description",
        content: "Sharpe, Sortino, profit factor, expectancy and every simulated trade.",
      },
    ],
  }),
  component: Backtest,
});

type BacktestSaveInput = z.input<typeof backtestInput>;

function Backtest() {
  const [pair, setPair] = useState(PAIRS[0]!.symbol);
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [capital, setCapital] = useState(10_000);
  const [risk, setRisk] = useState(1);
  const [spread, setSpread] = useState(1.2);
  const [slippage, setSlippage] = useState(0.3);
  const [threshold, setThreshold] = useState(0.55);
  const [horizon, setHorizon] = useState(5);
  const [run, setRun] = useState(0);
  const [config, setConfig] = useState(() => ({ pair, timeframe }));

  const { data, isLoading } = useQuery(candlesQuery(config.pair, config.timeframe, 1500));
  const qc = useQueryClient();

  const saveRun = useMutation({
    mutationFn: (input: BacktestSaveInput) => saveBacktest({ data: input }),
    onSuccess: () => {
      toast.success("Backtest saved");
      void qc.invalidateQueries({ queryKey: ["backtests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saved = useQuery({ queryKey: ["backtests"], queryFn: () => listBacktests() });

  const result = useMemo<{ res?: BacktestResult; error?: string }>(() => {
    if (!data || data.error || !data.candles.length) return { error: "Market data unavailable" };
    try {
      return {
        res: runBacktest(data.candles, getPair(config.pair)!.pipSize, {
          ...DEFAULT_BACKTEST,
          startingCapital: capital,
          riskPerTradePct: risk,
          spreadPips: spread,
          slippagePips: slippage,
          horizon,
          signal: { ...DEFAULT_SIGNAL_CONFIG, probThreshold: threshold },
        }),
      };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Backtest failed" };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, run]);

  const res = result.res;
  const equityData = res
    ? res.equity
        .filter((_, i) => i % Math.max(1, Math.floor(res.equity.length / 400)) === 0)
        .map((e) => ({
          t: new Date(e.time).toLocaleDateString(),
          equity: Number(e.equity.toFixed(2)),
          dd: Number((e.drawdown * 100).toFixed(2)),
        }))
    : [];

  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Backtesting</h1>
          <p className="text-sm text-muted-foreground">
            The model is fit on the training slice; the simulation runs only on the held-out
            out-of-sample period.
          </p>
        </div>
        {data && <SourceBadge source={data.source} />}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[320px_1fr]">
        <div className="panel h-fit space-y-3 p-4 text-sm">
          <h2 className="text-sm font-semibold">Strategy configuration</h2>
          <Field label="Pair">
            <select value={pair} onChange={(e) => setPair(e.target.value)} className="input">
              {PAIRS.map((p) => (
                <option key={p.symbol}>{p.symbol}</option>
              ))}
            </select>
          </Field>
          <Field label="Timeframe">
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as Timeframe)}
              className="input"
            >
              {TIMEFRAMES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Starting capital ($)">
            <input type="number" value={capital} onChange={(e) => setCapital(Number(e.target.value))} className="input" />
          </Field>
          <Field label="Risk per trade (%)">
            <input type="number" step="0.5" value={risk} onChange={(e) => setRisk(Number(e.target.value))} className="input" />
          </Field>
          <Field label="Spread (pips)">
            <input type="number" step="0.1" value={spread} onChange={(e) => setSpread(Number(e.target.value))} className="input" />
          </Field>
          <Field label="Slippage (pips)">
            <input type="number" step="0.1" value={slippage} onChange={(e) => setSlippage(Number(e.target.value))} className="input" />
          </Field>
          <Field label={`Probability threshold ${(threshold * 100).toFixed(0)}%`}>
            <input
              type="range"
              min={0.4}
              max={0.8}
              step={0.01}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full"
            />
          </Field>
          <Field label="Prediction horizon (candles)">
            <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))} className="input">
              {[5, 10, 20].map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
          </Field>
          <button
            onClick={() => {
              setConfig({ pair, timeframe });
              setRun((r) => r + 1);
            }}
            className="w-full rounded bg-primary px-3 py-2 font-medium text-primary-foreground"
          >
            Run backtest
          </button>
          <p className="text-[11px] text-muted-foreground">
            Tuning these settings against the test slice is test-set optimisation. Treat repeated tuning
            results as optimistic.
          </p>
        </div>

        <div className="space-y-4">
          {isLoading && <Skeleton className="h-72 w-full" />}
          {!isLoading && !res && <StateMessage title={result.error ?? "No result"} />}
          {res && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  {config.pair} · {config.timeframe} · horizon {horizon} candles
                </p>
                <button
                  onClick={() =>
                    saveRun.mutate({
                      pair: config.pair,
                      timeframe: config.timeframe,
                      horizon,
                      config: {
                        startingCapital: capital,
                        riskPerTradePct: risk,
                        spreadPips: spread,
                        slippagePips: slippage,
                        probThreshold: threshold,
                      },
                      metrics: res.metrics,
                      equity: res.equity.map((e) => ({ time: e.time, equity: e.equity })),
                    })
                  }
                  disabled={saveRun.isPending}
                  className="rounded border border-border px-3 py-1.5 text-xs hover:bg-secondary disabled:opacity-50"
                >
                  {saveRun.isPending ? "Saving…" : "Save run to my account"}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
                <Stat
                  label="Total return"
                  value={`${res.metrics["totalReturnPct"]!.toFixed(2)}%`}
                  tone={res.metrics["totalReturnPct"]! >= 0 ? "bull" : "bear"}
                />
                <Stat label="Annualised" value={`${res.metrics["annualizedReturnPct"]!.toFixed(2)}%`} />
                <Stat label="Sharpe" value={res.metrics["sharpe"]!.toFixed(2)} hint="Per-bar returns annualised by √252" />
                <Stat label="Sortino" value={res.metrics["sortino"]!.toFixed(2)} />
                <Stat label="Max drawdown" value={`${res.metrics["maxDrawdownPct"]!.toFixed(2)}%`} tone="bear" />
                <Stat label="Win rate" value={`${res.metrics["winRatePct"]!.toFixed(1)}%`} />
                <Stat
                  label="Profit factor"
                  value={Number.isFinite(res.metrics["profitFactor"]!) ? res.metrics["profitFactor"]!.toFixed(2) : "∞"}
                />
                <Stat label="Expectancy" value={`$${res.metrics["expectancy"]!.toFixed(2)}`} />
                <Stat label="Trades" value={String(res.metrics["trades"])} />
                <Stat label="Avg win" value={`$${res.metrics["avgWin"]!.toFixed(2)}`} tone="bull" />
                <Stat label="Avg loss" value={`$${res.metrics["avgLoss"]!.toFixed(2)}`} tone="bear" />
                <Stat label="Streaks W/L" value={`${res.metrics["maxWinStreak"]}/${res.metrics["maxLossStreak"]}`} />
              </div>

              <p className="text-xs text-muted-foreground">
                Out-of-sample window: {new Date(res.oosFrom).toLocaleString()} →{" "}
                {new Date(res.oosTo).toLocaleString()}
              </p>

              <div className="panel p-3">
                <h2 className="mb-2 text-sm font-semibold">Equity curve</h2>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={equityData}>
                      <CartesianGrid stroke="var(--grid)" />
                      <XAxis dataKey="t" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} minTickGap={40} />
                      <YAxis domain={["auto", "auto"]} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} width={60} />
                      <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)" }} />
                      <Line type="monotone" dataKey="equity" stroke="var(--chart-1)" dot={false} strokeWidth={1.6} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="panel p-3">
                <h2 className="mb-2 text-sm font-semibold">Drawdown</h2>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={equityData}>
                      <CartesianGrid stroke="var(--grid)" />
                      <XAxis dataKey="t" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} minTickGap={40} />
                      <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} width={60} />
                      <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)" }} />
                      <Area type="monotone" dataKey="dd" stroke="var(--bear)" fill="var(--bear)" fillOpacity={0.2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="panel overflow-x-auto">
                <h2 className="border-b border-border px-3 py-2 text-sm font-semibold">
                  Trades ({res.trades.length})
                </h2>
                {res.trades.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">
                    No trades were triggered with this configuration.
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                      <tr>
                        {["Side", "Entry", "Exit", "SL", "TP", "Exit reason", "Prob", "P&L"].map((h) => (
                          <th key={h} className="px-3 py-2 font-medium">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {res.trades.slice(0, 100).map((t, i) => (
                        <tr key={i} className="border-b border-border/60 last:border-0">
                          <td className={`px-3 py-2 ${t.side === "BUY" ? "text-bull" : "text-bear"}`}>{t.side}</td>
                          <td className="tabular px-3 py-2">{formatPrice(config.pair, t.entry)}</td>
                          <td className="tabular px-3 py-2">{formatPrice(config.pair, t.exit)}</td>
                          <td className="tabular px-3 py-2">{formatPrice(config.pair, t.stopLoss)}</td>
                          <td className="tabular px-3 py-2">{formatPrice(config.pair, t.takeProfit)}</td>
                          <td className="px-3 py-2 text-muted-foreground">{t.reason}</td>
                          <td className="tabular px-3 py-2">{(t.probability * 100).toFixed(0)}%</td>
                          <td className={`tabular px-3 py-2 ${t.pnl >= 0 ? "text-bull" : "text-bear"}`}>
                            ${t.pnl.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}

          <div className="panel overflow-x-auto">
            <h2 className="border-b border-border px-3 py-2 text-sm font-semibold">
              Saved runs ({saved.data?.length ?? 0})
            </h2>
            {!saved.data?.length ? (
              <p className="p-4 text-sm text-muted-foreground">
                Saved backtests are stored in your account and persist across devices.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    {["Run", "Pair", "TF", "Horizon", "Return", "Sharpe", "Max DD", "Trades"].map((h) => (
                      <th key={h} className="px-3 py-2 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular">
                  {saved.data.map((r) => {
                    const m = (r.metrics ?? {}) as Record<string, number>;
                    return (
                      <tr key={r.id} className="border-b border-border/60 last:border-0">
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {new Date(r.created_at).toLocaleString()}
                        </td>
                        <td className="px-3 py-2">{r.pair}</td>
                        <td className="px-3 py-2">{r.timeframe}</td>
                        <td className="px-3 py-2">{r.horizon}</td>
                        <td className={`px-3 py-2 ${(m["totalReturnPct"] ?? 0) >= 0 ? "text-bull" : "text-bear"}`}>
                          {(m["totalReturnPct"] ?? 0).toFixed(2)}%
                        </td>
                        <td className="px-3 py-2">{(m["sharpe"] ?? 0).toFixed(2)}</td>
                        <td className="px-3 py-2 text-bear">{(m["maxDrawdownPct"] ?? 0).toFixed(2)}%</td>
                        <td className="px-3 py-2">{m["trades"] ?? 0}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </Shell>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="mt-1 [&_.input]:w-full [&_.input]:rounded [&_.input]:border [&_.input]:border-input [&_.input]:bg-background [&_.input]:px-2 [&_.input]:py-1.5">
        {children}
      </div>
    </label>
  );
}
