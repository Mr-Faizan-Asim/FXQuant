import { useQueries } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";

import {
  ActionTag,
  ProbBar,
  Shell,
  SourceBadge,
  Stat,
  StateMessage,
} from "@/components/terminal/Shell";
import { Skeleton } from "@/components/ui/skeleton";
import { analysisQuery, pairHref, type AnalysisResult } from "@/lib/analysis";
import { PAIRS, formatPrice } from "@/lib/forex/pairs";
import { unrealised, usePaperAccount } from "@/lib/paper/store";

const WATCHLIST = PAIRS.slice(0, 6);

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Terminal Dashboard — FXQuant" },
      {
        name: "description",
        content:
          "Portfolio equity, watchlist model probabilities and the strongest current forex signals in one terminal view.",
      },
      { property: "og:title", content: "Terminal Dashboard — FXQuant" },
      {
        property: "og:description",
        content: "Watchlist probabilities, top signals and paper portfolio performance.",
      },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const { account, hydrated } = usePaperAccount();
  const results = useQueries({
    queries: WATCHLIST.map((p) => analysisQuery(p.symbol, "1h", 5, { limit: 700, epochs: 150 })),
  });
  const loading = results.some((r) => r.isLoading);

  const analyses = useMemo(
    () =>
      results
        .map((r) => r.data as AnalysisResult | undefined)
        .filter((a): a is Extract<AnalysisResult, { status: "ok" }> => a?.status === "ok"),
    [results],
  );

  const prices = Object.fromEntries(
    analyses.map((a) => [a.data.pair, a.data.candles.at(-1)!.close]),
  );
  const uPnl = unrealised(account.positions, prices);
  const equity = account.balance + uPnl;
  const realised = account.balance - account.startingBalance;
  const wins = account.trades.filter((t) => t.pnl > 0).length;

  const top = [...analyses]
    .filter((a) => a.signal.action !== "HOLD")
    .sort((a, b) => b.signal.probability - a.signal.probability)
    .slice(0, 3);

  const failures = results
    .map((r) => r.data as AnalysisResult | undefined)
    .filter(
      (a): a is Exclude<AnalysisResult, { status: "ok" }> => a != null && a.status !== "ok",
    );

  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Dashboard</h1>
        {analyses[0] && <SourceBadge source={analyses[0].data.source} />}
      </div>

      <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Balance" value={hydrated ? `$${account.balance.toFixed(2)}` : "—"} />
        <Stat label="Equity" value={hydrated ? `$${equity.toFixed(2)}` : "—"} />
        <Stat
          label="Unrealised P&L"
          value={hydrated ? `$${uPnl.toFixed(2)}` : "—"}
          tone={uPnl > 0 ? "bull" : uPnl < 0 ? "bear" : "neutral"}
        />
        <Stat
          label="Realised P&L"
          value={hydrated ? `$${realised.toFixed(2)}` : "—"}
          tone={realised > 0 ? "bull" : realised < 0 ? "bear" : "neutral"}
        />
        <Stat
          label="Win rate"
          value={account.trades.length ? `${((wins / account.trades.length) * 100).toFixed(0)}%` : "—"}
          hint="Closed paper trades only"
        />
        <Stat label="Open positions" value={String(account.positions.length)} />
      </section>

      <section className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Watchlist
          </h2>
          {loading ? (
            <div className="space-y-2">
              {WATCHLIST.map((p) => (
                <Skeleton key={p.symbol} className="h-16 w-full" />
              ))}
            </div>
          ) : analyses.length === 0 ? (
            <StateMessage
              title="Market data unavailable"
              detail="No provider response. Configure FOREX_API_KEY and FOREX_API_URL, or use demo mode."
            />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {analyses.map((a) => {
                const c = a.data.candles;
                const last = c.at(-1)!;
                const prev = c[Math.max(0, c.length - 25)]!;
                const chg = ((last.close - prev.close) / prev.close) * 100;
                return (
                  <Link key={a.data.pair} to={pairHref(a.data.pair)} className="panel p-3 hover:border-primary/50">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{a.data.pair}</span>
                      <ActionTag action={a.signal.action} />
                    </div>
                    <div className="tabular mt-1 flex items-baseline gap-2">
                      <span className="text-lg">{formatPrice(a.data.pair, last.close)}</span>
                      <span className={chg >= 0 ? "text-xs text-bull" : "text-xs text-bear"}>
                        {chg >= 0 ? "+" : ""}
                        {chg.toFixed(2)}%
                      </span>
                    </div>
                    <div className="mt-2">
                      <ProbBar {...a.signal.probabilities} />
                    </div>
                    <p className="mt-2 text-[11px] text-muted-foreground">
                      {a.signal.regime.trend} · {a.signal.regime.volatility} volatility · updated{" "}
                      {new Date(a.data.fetchedAt).toLocaleTimeString()}
                    </p>
                  </Link>
                );
              })}
            </div>
          )}
          {failures.length > 0 && (
            <p className="mt-2 text-xs text-warn">
              {failures.length} pair(s) unavailable: {failures[0]?.message}
            </p>
          )}
        </div>

        <div>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Top signals
          </h2>
          {loading ? (
            <Skeleton className="h-40 w-full" />
          ) : top.length === 0 ? (
            <StateMessage title="No actionable signals" detail="All pairs are currently HOLD." />
          ) : (
            <div className="space-y-2">
              {top.map((a) => (
                <Link key={a.data.pair} to={pairHref(a.data.pair)} className="panel block p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{a.data.pair}</span>
                    <ActionTag action={a.signal.action} />
                  </div>
                  <div className="tabular mt-2 grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                    <span>Entry {formatPrice(a.data.pair, a.signal.entry)}</span>
                    <span>SL {formatPrice(a.data.pair, a.signal.stopLoss)}</span>
                    <span>TP {formatPrice(a.data.pair, a.signal.takeProfit)}</span>
                  </div>
                  <p className="mt-2 text-xs">
                    Model probability {(a.signal.probability * 100).toFixed(0)}% · R:R 1:
                    {a.signal.riskReward.toFixed(2)} · {a.signal.strength}
                  </p>
                </Link>
              ))}
            </div>
          )}

          <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Recent paper trades
          </h2>
          {account.trades.length === 0 ? (
            <StateMessage title="No closed trades yet" detail="Open a simulated position to get started." />
          ) : (
            <div className="panel divide-y divide-border">
              {account.trades.slice(0, 5).map((t) => (
                <div key={t.id} className="tabular flex items-center justify-between px-3 py-2 text-xs">
                  <span>
                    {t.side} {t.pair}
                  </span>
                  <span className={t.pnl >= 0 ? "text-bull" : "text-bear"}>${t.pnl.toFixed(2)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </Shell>
  );
}
