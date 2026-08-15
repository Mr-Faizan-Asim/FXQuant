import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { ActionTag, Shell, SourceBadge, Stat, StateMessage } from "@/components/terminal/Shell";
import { Skeleton } from "@/components/ui/skeleton";
import { analysisQuery } from "@/lib/analysis";
import { PAIRS, formatPrice, getPair } from "@/lib/forex/pairs";
import { positionSize } from "@/lib/forex/signal";
import { unrealised, usePaperAccount } from "@/lib/paper/store";

export const Route = createFileRoute("/_authenticated/paper")({
  head: () => ({
    meta: [
      { title: "Paper Trading Terminal — FXQuant" },
      {
        name: "description",
        content:
          "Simulated forex trading with risk-based position sizing, stop-loss, take-profit, open positions and trade history. No real money.",
      },
      { property: "og:title", content: "Paper Trading Terminal — FXQuant" },
      {
        property: "og:description",
        content: "Practise strategies with a virtual balance before considering real capital.",
      },
    ],
  }),
  component: Paper,
});

function Paper() {
  const { account, hydrated, openPosition, closePosition, reset, setSettings } = usePaperAccount();
  const [pair, setPair] = useState(PAIRS[0]!.symbol);
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const meta = getPair(pair)!;

  const { data, isLoading } = useQuery(analysisQuery(pair, "1h", 5, { limit: 700, epochs: 150 }));
  const price = data && data.status === "ok" ? data.data.candles.at(-1)!.close : null;
  const atr =
    data && data.status === "ok" ? data.indicators.atr14[data.lastIndex]! : null;

  const stop = price && atr ? (side === "BUY" ? price - 1.5 * atr : price + 1.5 * atr) : null;
  const target = price && atr ? (side === "BUY" ? price + 2.5 * atr : price - 2.5 * atr) : null;
  const sizing =
    price && stop ? positionSize(account.balance, account.riskPerTradePct, price, stop) : null;

  const prices = price ? { [pair]: price } : {};
  const uPnl = unrealised(account.positions, prices);
  const equity = account.balance + uPnl;
  const riskWarning =
    account.riskPerTradePct > 2 || account.maxOpenTrades * account.riskPerTradePct > 10;

  const submit = () => {
    if (!price || !stop || !target || !sizing) {
      toast.error("Market data unavailable — cannot open a simulated position.");
      return;
    }
    if (account.positions.length >= account.maxOpenTrades) {
      toast.error(`Maximum ${account.maxOpenTrades} open trades reached.`);
      return;
    }
    openPosition({ pair, side, units: sizing.units, entry: price, stopLoss: stop, takeProfit: target });
    toast.success(`${side} ${pair} simulated at ${formatPrice(pair, price)}`);
  };

  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Paper trading</h1>
          <p className="text-sm text-muted-foreground">
            Simulated execution only — no broker is connected.
          </p>
        </div>
        {data && "data" in data && <SourceBadge source={data.data.source} />}
      </div>

      <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Balance" value={hydrated ? `$${account.balance.toFixed(2)}` : "—"} />
        <Stat label="Equity" value={hydrated ? `$${equity.toFixed(2)}` : "—"} />
        <Stat
          label="Unrealised"
          value={`$${uPnl.toFixed(2)}`}
          tone={uPnl > 0 ? "bull" : uPnl < 0 ? "bear" : "neutral"}
        />
        <Stat label="Open" value={`${account.positions.length}/${account.maxOpenTrades}`} />
        <Stat label="Closed trades" value={String(account.trades.length)} />
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-[340px_1fr]">
        <div className="space-y-4">
          <div className="panel p-4">
            <h2 className="text-sm font-semibold">New simulated order</h2>
            <div className="mt-3 space-y-3 text-sm">
              <select
                value={pair}
                onChange={(e) => setPair(e.target.value)}
                className="w-full rounded border border-input bg-background px-2 py-2"
              >
                {PAIRS.map((p) => (
                  <option key={p.symbol}>{p.symbol}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                {(["BUY", "SELL"] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setSide(s)}
                    className={`rounded border px-3 py-2 font-medium ${
                      side === s
                        ? s === "BUY"
                          ? "border-bull/50 bg-bull/15 text-bull"
                          : "border-bear/50 bg-bear/15 text-bear"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              {isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : price == null ? (
                <p className="text-xs text-warn">Market data unavailable for {pair}.</p>
              ) : (
                <dl className="tabular space-y-1 text-xs text-muted-foreground">
                  <div className="flex justify-between">
                    <dt>Price</dt>
                    <dd className="text-foreground">{formatPrice(pair, price)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Stop (1.5 ATR)</dt>
                    <dd>{formatPrice(pair, stop!)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Target (2.5 ATR)</dt>
                    <dd>{formatPrice(pair, target!)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Size ({account.riskPerTradePct}% risk)</dt>
                    <dd>{sizing!.units.toFixed(0)} units</dd>
                  </div>
                </dl>
              )}
              <button
                onClick={submit}
                disabled={price == null}
                className="w-full rounded bg-primary px-3 py-2 font-medium text-primary-foreground disabled:opacity-50"
              >
                Place simulated {side}
              </button>
            </div>
          </div>

          <div className="panel p-4">
            <h2 className="text-sm font-semibold">Risk settings</h2>
            <div className="mt-3 space-y-3 text-sm">
              <label className="block">
                <span className="text-xs text-muted-foreground">Risk per trade</span>
                <select
                  value={account.riskPerTradePct}
                  onChange={(e) => setSettings({ riskPerTradePct: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-input bg-background px-2 py-1.5"
                >
                  {[0.5, 1, 2, 3].map((v) => (
                    <option key={v} value={v}>
                      {v}%
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-muted-foreground">Max open trades</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={account.maxOpenTrades}
                  onChange={(e) => setSettings({ maxOpenTrades: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-input bg-background px-2 py-1.5"
                />
              </label>
              <label className="block">
                <span className="text-xs text-muted-foreground">Max daily loss %</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={account.maxDailyLossPct}
                  onChange={(e) => setSettings({ maxDailyLossPct: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-input bg-background px-2 py-1.5"
                />
              </label>
              {riskWarning && (
                <p className="rounded border border-warn/40 bg-warn/10 p-2 text-xs text-warn">
                  This configuration allows up to{" "}
                  {(account.riskPerTradePct * account.maxOpenTrades).toFixed(1)}% of the account at risk
                  simultaneously. Consider reducing risk per trade or open-trade limits.
                </p>
              )}
              <button
                onClick={() => {
                  reset(10_000);
                  toast.success("Paper account reset to $10,000");
                }}
                className="w-full rounded border border-border px-3 py-2 text-sm hover:bg-secondary"
              >
                Reset account
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Open positions
            </h2>
            {account.positions.length === 0 ? (
              <StateMessage title="No open positions" detail="Simulated orders appear here." />
            ) : (
              <div className="panel divide-y divide-border">
                {account.positions.map((p) => {
                  const mark = prices[p.pair];
                  const pnl =
                    mark != null ? (mark - p.entry) * (p.side === "BUY" ? 1 : -1) * p.units : null;
                  return (
                    <div key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                      <ActionTag action={p.side} />
                      <span className="font-medium">{p.pair}</span>
                      <span className="tabular text-xs text-muted-foreground">
                        {p.units.toFixed(0)} units @ {formatPrice(p.pair, p.entry)}
                      </span>
                      <span className="tabular text-xs text-muted-foreground">
                        SL {p.stopLoss ? formatPrice(p.pair, p.stopLoss) : "—"} · TP{" "}
                        {p.takeProfit ? formatPrice(p.pair, p.takeProfit) : "—"}
                      </span>
                      <span
                        className={`tabular ml-auto text-sm ${
                          pnl == null ? "text-muted-foreground" : pnl >= 0 ? "text-bull" : "text-bear"
                        }`}
                      >
                        {pnl == null ? "price unavailable" : `$${pnl.toFixed(2)}`}
                      </span>
                      <button
                        disabled={mark == null}
                        onClick={() => {
                          closePosition(p.id, mark!);
                          toast.success("Position closed");
                        }}
                        className="rounded border border-border px-2 py-1 text-xs hover:bg-secondary disabled:opacity-40"
                      >
                        Close
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            {account.positions.some((p) => prices[p.pair] == null) && (
              <p className="mt-2 text-xs text-warn">
                Positions on other pairs are marked "price unavailable" until you select that pair —
                prices are never substituted.
              </p>
            )}
          </div>

          <div>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Trade history
            </h2>
            {account.trades.length === 0 ? (
              <StateMessage title="No closed trades yet" />
            ) : (
              <div className="panel overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <tr>
                      {["Pair", "Side", "Entry", "Exit", "Units", "P&L", "Closed"].map((h) => (
                        <th key={h} className="px-3 py-2 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {account.trades.map((t) => (
                      <tr key={t.id} className="border-b border-border/60 last:border-0">
                        <td className="px-3 py-2">{t.pair}</td>
                        <td className="px-3 py-2">{t.side}</td>
                        <td className="tabular px-3 py-2">{formatPrice(t.pair, t.entry)}</td>
                        <td className="tabular px-3 py-2">{formatPrice(t.pair, t.exit)}</td>
                        <td className="tabular px-3 py-2">{t.units.toFixed(0)}</td>
                        <td className={`tabular px-3 py-2 ${t.pnl >= 0 ? "text-bull" : "text-bear"}`}>
                          ${t.pnl.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {new Date(t.closedAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Marked-to-market using the last available candle close for {meta.symbol}; simulated fills ignore
        broker-specific execution behaviour.
      </p>
    </Shell>
  );
}
