import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { ActionTag, Shell, Stat, StateMessage } from "@/components/terminal/Shell";
import { Skeleton } from "@/components/ui/skeleton";
import { deletePrediction, listPredictions } from "@/lib/data/persistence.functions";
import { formatPrice } from "@/lib/forex/pairs";

export const Route = createFileRoute("/_authenticated/history")({
  head: () => ({
    meta: [
      { title: "Prediction History & Accuracy — FXQuant" },
      {
        name: "description",
        content:
          "Every saved forex prediction with its horizon, model votes and the realised outcome scored automatically once the horizon expires.",
      },
      { property: "og:title", content: "Prediction History & Accuracy — FXQuant" },
      {
        property: "og:description",
        content: "Track hit rate, pip returns and model disagreement across your saved predictions.",
      },
    ],
  }),
  component: History,
});

interface ModelVote {
  kind: string;
  label: string;
  weight: number;
  up: number;
  down: number;
  neutral: number;
  direction: string;
  macroF1: number;
}

function History() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"all" | "pending" | "evaluated">("all");
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["predictions"],
    queryFn: () => listPredictions(),
    refetchInterval: 60_000,
  });

  const del = useMutation({
    mutationFn: (id: string) => deletePrediction({ data: { id } }),
    onSuccess: () => {
      toast.success("Prediction removed");
      void qc.invalidateQueries({ queryKey: ["predictions"] });
    },
  });

  const rows = data ?? [];
  const stats = useMemo(() => {
    const done = rows.filter((r) => r.status === "evaluated");
    const hits = done.filter((r) => r.correct).length;
    const pips = done.reduce((s, r) => s + Number(r.return_pips ?? 0), 0);
    return {
      total: rows.length,
      pending: rows.filter((r) => r.status === "pending").length,
      evaluated: done.length,
      hitRate: done.length ? (hits / done.length) * 100 : null,
      pips,
      avgDisagreement: rows.length
        ? (rows.reduce((s, r) => s + Number(r.disagreement ?? 0), 0) / rows.length) * 100
        : 0,
    };
  }, [rows]);

  const visible = rows.filter((r) => filter === "all" || r.status === filter);

  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Prediction history</h1>
          <p className="text-sm text-muted-foreground">
            Saved predictions are scored automatically against real candles once their horizon
            expires. Nothing is back-filled or guessed.
          </p>
        </div>
        <div className="flex gap-1 text-sm">
          {(["all", "pending", "evaluated"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded border px-3 py-1.5 capitalize ${
                filter === f ? "border-primary/50 bg-secondary" : "border-border text-muted-foreground"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Saved" value={String(stats.total)} />
        <Stat label="Awaiting expiry" value={String(stats.pending)} />
        <Stat label="Scored" value={String(stats.evaluated)} />
        <Stat
          label="Hit rate"
          value={stats.hitRate == null ? "—" : `${stats.hitRate.toFixed(1)}%`}
          tone={stats.hitRate == null ? "neutral" : stats.hitRate >= 50 ? "bull" : "bear"}
          hint="Directional accuracy of scored predictions"
        />
        <Stat
          label="Net pips"
          value={stats.pips.toFixed(1)}
          tone={stats.pips > 0 ? "bull" : stats.pips < 0 ? "bear" : "neutral"}
        />
      </section>

      <p className="mt-3 text-xs text-muted-foreground">
        Average ensemble disagreement across saved predictions: {stats.avgDisagreement.toFixed(0)}%.
        {isFetching && " Refreshing outcomes…"}
      </p>

      <div className="mt-4">
        {isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : visible.length === 0 ? (
          <StateMessage
            title="No predictions saved yet"
            detail="Open a market, review the ensemble and use 'Save prediction' to track it here."
          />
        ) : (
          <div className="panel overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                <tr>
                  {[
                    "Pair",
                    "TF",
                    "Signal",
                    "Predicted",
                    "P(dir)",
                    "Disagree",
                    "Entry",
                    "Expiry",
                    "Outcome",
                    "Pips",
                    "",
                  ].map((h) => (
                    <th key={h} className="px-3 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const models = (r.models ?? []) as unknown as ModelVote[];
                  const dirProb =
                    r.direction === "UP"
                      ? Number(r.prob_up)
                      : r.direction === "DOWN"
                        ? Number(r.prob_down)
                        : Number(r.prob_neutral);
                  return (
                    <tr key={r.id} className="border-b border-border/60 align-top last:border-0">
                      <td className="px-3 py-2 font-medium">{r.pair}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{r.timeframe}</td>
                      <td className="px-3 py-2">
                        <ActionTag action={r.action as "BUY" | "SELL" | "HOLD"} />
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={
                            r.direction === "UP"
                              ? "text-bull"
                              : r.direction === "DOWN"
                                ? "text-bear"
                                : "text-muted-foreground"
                          }
                        >
                          {r.direction}
                        </span>
                        <div
                          className="text-[11px] text-muted-foreground"
                          title={models
                            .map((m) => `${m.label}: ${m.direction} (${(m.up * 100).toFixed(0)}% up)`)
                            .join("\n")}
                        >
                          {models.length ? `${models.length} models` : "single model"}
                        </div>
                      </td>
                      <td className="tabular px-3 py-2">{(dirProb * 100).toFixed(0)}%</td>
                      <td className="tabular px-3 py-2">
                        <span className={Number(r.disagreement) > 0 ? "text-warn" : "text-muted-foreground"}>
                          {(Number(r.disagreement) * 100).toFixed(0)}%
                        </span>
                      </td>
                      <td className="tabular px-3 py-2">{formatPrice(r.pair, Number(r.entry_price))}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {new Date(r.expires_at).toLocaleString()}
                        <div>{r.horizon} candles</div>
                      </td>
                      <td className="px-3 py-2">
                        {r.status === "pending" ? (
                          <span className="text-xs text-muted-foreground">Awaiting expiry</span>
                        ) : (
                          <span className={r.correct ? "text-bull" : "text-bear"}>
                            {r.correct ? "Correct" : "Wrong"}
                            <span className="ml-1 text-xs text-muted-foreground">
                              ({r.actual_direction})
                            </span>
                          </span>
                        )}
                      </td>
                      <td
                        className={`tabular px-3 py-2 ${
                          r.return_pips == null
                            ? "text-muted-foreground"
                            : Number(r.return_pips) >= 0
                              ? "text-bull"
                              : "text-bear"
                        }`}
                      >
                        {r.return_pips == null ? "—" : Number(r.return_pips).toFixed(1)}
                      </td>
                      <td className="px-3 py-2">
                        <button
                          onClick={() => del.mutate(r.id)}
                          className="rounded border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-secondary"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Shell>
  );
}
