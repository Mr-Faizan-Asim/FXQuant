import { useQueries } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { ActionTag, Shell, SourceBadge, StateMessage } from "@/components/terminal/Shell";
import { Skeleton } from "@/components/ui/skeleton";
import { analysisQuery, pairHref, type AnalysisResult } from "@/lib/analysis";
import { PAIRS, TIMEFRAMES, formatPrice } from "@/lib/forex/pairs";
import type { Timeframe } from "@/lib/forex/types";

export const Route = createFileRoute("/_authenticated/markets/")({
  head: () => ({
    meta: [
      { title: "Forex Screener — FXQuant" },
      {
        name: "description",
        content:
          "Scan ten major forex pairs by trend, RSI, MACD, volatility, model probability and signal.",
      },
      { property: "og:title", content: "Forex Screener — FXQuant" },
      {
        property: "og:description",
        content: "Model probability, regime and signal across all supported forex pairs.",
      },
    ],
  }),
  component: Screener,
});

type Row = {
  pair: string;
  price: number;
  changePct: number;
  trend: string;
  rsi: number;
  macd: string;
  volatility: string;
  probability: number;
  action: "BUY" | "SELL" | "HOLD";
  risk: string;
  source: "demo" | "live";
};

function Screener() {
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [minProb, setMinProb] = useState(0);
  const [filterAction, setFilterAction] = useState<"ALL" | "BUY" | "SELL" | "HOLD">("ALL");
  const [sortKey, setSortKey] = useState<keyof Row>("probability");

  const results = useQueries({
    queries: PAIRS.map((p) => analysisQuery(p.symbol, timeframe, 5, { limit: 700, epochs: 150 })),
  });

  const loading = results.some((r) => r.isLoading);

  const rows = useMemo(() => {
    const out: Row[] = [];
    results.forEach((r, i) => {
      const a = r.data as AnalysisResult | undefined;
      if (!a || a.status !== "ok") return;
      const c = a.data.candles;
      const last = c.at(-1)!;
      const prev = c[Math.max(0, c.length - 25)]!;
      out.push({
        pair: PAIRS[i]!.symbol,
        price: last.close,
        changePct: ((last.close - prev.close) / prev.close) * 100,
        trend: a.signal.regime.trend,
        rsi: a.indicators.rsi14[a.lastIndex]!,
        macd: a.indicators.macd.hist[a.lastIndex]! > 0 ? "Bullish" : "Bearish",
        volatility: a.signal.regime.volatility,
        probability: a.signal.probability,
        action: a.signal.action,
        risk: a.signal.riskLevel,
        source: a.data.source,
      });
    });
    return out
      .filter((r) => r.probability * 100 >= minProb)
      .filter((r) => filterAction === "ALL" || r.action === filterAction)
      .sort((a, b) => {
        const va = a[sortKey];
        const vb = b[sortKey];
        return typeof va === "number" && typeof vb === "number"
          ? vb - va
          : String(va).localeCompare(String(vb));
      });
  }, [results, minProb, filterAction, sortKey]);

  const source = rows[0]?.source ?? "demo";

  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Forex screener</h1>
          <p className="text-sm text-muted-foreground">
            Every row is computed from a model trained per pair on chronologically split data.
          </p>
        </div>
        <SourceBadge source={source} />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <select
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value as Timeframe)}
          className="rounded border border-input bg-panel px-2 py-1.5"
        >
          {TIMEFRAMES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <select
          value={filterAction}
          onChange={(e) => setFilterAction(e.target.value as typeof filterAction)}
          className="rounded border border-input bg-panel px-2 py-1.5"
        >
          {["ALL", "BUY", "SELL", "HOLD"].map((a) => (
            <option key={a} value={a}>
              Signal: {a}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-muted-foreground">
          Min probability {minProb}%
          <input
            type="range"
            min={0}
            max={90}
            step={5}
            value={minProb}
            onChange={(e) => setMinProb(Number(e.target.value))}
          />
        </label>
        <select
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as keyof Row)}
          className="rounded border border-input bg-panel px-2 py-1.5"
        >
          <option value="probability">Sort: probability</option>
          <option value="changePct">Sort: change</option>
          <option value="rsi">Sort: RSI</option>
          <option value="pair">Sort: pair</option>
        </select>
      </div>

      {loading && (
        <div className="mt-4 space-y-2">
          {PAIRS.map((p) => (
            <Skeleton key={p.symbol} className="h-11 w-full" />
          ))}
        </div>
      )}

      {!loading && rows.length === 0 && (
        <div className="mt-4">
          <StateMessage title="No pairs match the current filters" detail="Loosen the probability or signal filter." />
        </div>
      )}

      {!loading && rows.length > 0 && (
        <>
          <div className="panel mt-4 hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  {["Pair", "Price", "Change", "Trend", "RSI", "MACD", "Volatility", "Probability", "Signal", "Risk"].map(
                    (h) => (
                      <th key={h} className="px-3 py-2 font-medium">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.pair} className="border-b border-border/60 last:border-0 hover:bg-secondary/40">
                    <td className="px-3 py-2">
                      <Link to={pairHref(r.pair)} className="font-medium hover:text-primary">
                        {r.pair}
                      </Link>
                    </td>
                    <td className="tabular px-3 py-2">{formatPrice(r.pair, r.price)}</td>
                    <td className={`tabular px-3 py-2 ${r.changePct >= 0 ? "text-bull" : "text-bear"}`}>
                      {r.changePct >= 0 ? "+" : ""}
                      {r.changePct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{r.trend}</td>
                    <td className="tabular px-3 py-2">{r.rsi.toFixed(1)}</td>
                    <td className={`px-3 py-2 ${r.macd === "Bullish" ? "text-bull" : "text-bear"}`}>{r.macd}</td>
                    <td className="px-3 py-2 text-muted-foreground">{r.volatility}</td>
                    <td className="tabular px-3 py-2">{(r.probability * 100).toFixed(0)}%</td>
                    <td className="px-3 py-2">
                      <ActionTag action={r.action} />
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{r.risk}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 grid gap-2 md:hidden">
            {rows.map((r) => (
              <Link key={r.pair} to={pairHref(r.pair)} className="panel block p-3">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{r.pair}</span>
                  <ActionTag action={r.action} />
                </div>
                <div className="tabular mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>{formatPrice(r.pair, r.price)}</span>
                  <span className={r.changePct >= 0 ? "text-bull" : "text-bear"}>
                    {r.changePct.toFixed(2)}%
                  </span>
                  <span>RSI {r.rsi.toFixed(1)}</span>
                  <span>P {(r.probability * 100).toFixed(0)}%</span>
                  <span>{r.volatility} vol</span>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </Shell>
  );
}
