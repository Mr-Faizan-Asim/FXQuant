import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Shell, SourceBadge, Stat, StateMessage } from "@/components/terminal/Shell";
import { Skeleton } from "@/components/ui/skeleton";
import { analysisQuery, candlesQuery } from "@/lib/analysis";
import { PAIRS, TIMEFRAMES } from "@/lib/forex/pairs";
import { walkForward } from "@/lib/forex/model";
import type { Timeframe } from "@/lib/forex/types";

export const Route = createFileRoute("/models")({
  head: () => ({
    meta: [
      { title: "Model Metrics & Walk-Forward — FXQuant" },
      {
        name: "description",
        content:
          "Precision, recall, F1, ROC-AUC, Brier score, calibration buckets and walk-forward folds for the forex direction model.",
      },
      { property: "og:title", content: "Model Metrics & Walk-Forward — FXQuant" },
      {
        property: "og:description",
        content: "Evaluate models on out-of-sample data before trusting any signal.",
      },
    ],
  }),
  component: Models,
});

function Models() {
  const [pair, setPair] = useState(PAIRS[0]!.symbol);
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [horizon, setHorizon] = useState(5);
  const [wfRun, setWfRun] = useState(0);

  const { data, isLoading } = useQuery(analysisQuery(pair, timeframe, horizon));
  const { data: candleData } = useQuery(candlesQuery(pair, timeframe, 1500));

  const wf = useMemo(() => {
    if (!wfRun || !candleData?.candles.length) return null;
    try {
      return walkForward(candleData.candles, horizon, 5);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Walk-forward failed" } as const;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wfRun]);

  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Model management</h1>
          <p className="text-sm text-muted-foreground">
            Softmax direction classifier v1 — evaluated on the chronological test slice.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {data && "data" in data && <SourceBadge source={data.data.source} />}
          <select value={pair} onChange={(e) => setPair(e.target.value)} className="rounded border border-input bg-panel px-2 py-1.5">
            {PAIRS.map((p) => (
              <option key={p.symbol}>{p.symbol}</option>
            ))}
          </select>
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
            value={horizon}
            onChange={(e) => setHorizon(Number(e.target.value))}
            className="rounded border border-input bg-panel px-2 py-1.5"
          >
            {[5, 10, 20].map((h) => (
              <option key={h} value={h}>
                Horizon {h}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading && <Skeleton className="mt-4 h-64 w-full" />}
      {!isLoading && data && data.status !== "ok" && (
        <div className="mt-4">
          <StateMessage
            title={data.status === "no-data" ? "Market data unavailable" : "Model not trained"}
            detail={data.message}
          />
        </div>
      )}

      {!isLoading && data && data.status === "ok" && (
        <>
          <section className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
            <Stat label="Accuracy (test)" value={`${(data.training.model.metrics.accuracy * 100).toFixed(1)}%`} />
            <Stat label="Macro F1" value={data.training.model.metrics.macroF1.toFixed(3)} />
            <Stat label="ROC-AUC (UP)" value={data.training.model.metrics.rocAucUp.toFixed(3)} />
            <Stat label="Brier score" value={data.training.model.metrics.brier.toFixed(4)} hint="Lower is better" />
            <Stat label="Validation F1" value={data.training.model.valMetrics.macroF1.toFixed(3)} />
            <Stat label="Trained" value={new Date(data.training.model.trainedAt).toLocaleTimeString()} />
          </section>

          <p className="mt-3 text-xs text-muted-foreground">
            Accuracy alone is not the objective: a 60% directional model with good calibration and payoff
            can outperform a 70% model that is poorly calibrated once spread and slippage are paid.
          </p>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="panel overflow-x-auto p-3">
              <h2 className="mb-2 text-sm font-semibold">Per-class metrics (test slice)</h2>
              <table className="w-full text-sm">
                <thead className="text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    {["Class", "Precision", "Recall", "F1", "Support"].map((h) => (
                      <th key={h} className="py-1 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular">
                  {data.training.model.metrics.perClass.map((c) => (
                    <tr key={c.cls} className="border-t border-border/60">
                      <td className="py-1.5">{c.cls}</td>
                      <td>{c.precision.toFixed(3)}</td>
                      <td>{c.recall.toFixed(3)}</td>
                      <td>{c.f1.toFixed(3)}</td>
                      <td>{c.support}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="panel p-3">
              <h2 className="mb-2 text-sm font-semibold">Calibration — P(UP) vs realised</h2>
              <div className="h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.training.model.metrics.calibration}>
                    <CartesianGrid stroke="var(--grid)" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} />
                    <YAxis tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} domain={[0, 1]} />
                    <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)" }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="predicted" name="Predicted" fill="var(--chart-1)" />
                    <Bar dataKey="actual" name="Realised" fill="var(--chart-2)" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="panel p-3">
              <h2 className="mb-2 text-sm font-semibold">Confusion matrix (rows = actual)</h2>
              <table className="tabular w-full text-sm">
                <thead className="text-xs uppercase text-muted-foreground">
                  <tr>
                    <th />
                    {["DOWN", "NEUTRAL", "UP"].map((h) => (
                      <th key={h} className="py-1 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.training.model.metrics.confusion.map((row, i) => (
                    <tr key={i} className="border-t border-border/60 text-center">
                      <td className="py-1.5 text-left text-muted-foreground">
                        {["DOWN", "NEUTRAL", "UP"][i]}
                      </td>
                      {row.map((v, j) => (
                        <td key={j} className={i === j ? "text-bull" : ""}>
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="panel p-3 text-sm">
              <h2 className="mb-2 text-sm font-semibold">Model card</h2>
              <dl className="space-y-1 text-xs text-muted-foreground">
                {[
                  ["Name", "Softmax direction classifier"],
                  ["Version", "v1.0"],
                  ["Status", "Active (per-session training)"],
                  ["Dataset", `${data.data.pair} ${timeframe}, ${data.data.candles.length} candles`],
                  ["Features", `${data.training.model.featureNames.length} causal features`],
                  ["Split", `${data.training.model.counts.train}/${data.training.model.counts.val}/${data.training.model.counts.test} chronological`],
                  ["Labels", `Forward ${horizon}-candle return vs 0.5×ATR neutral band`],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt>{k}</dt>
                    <dd className="text-right text-foreground">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className="panel mt-4 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Walk-forward validation</h2>
              <button
                onClick={() => setWfRun((r) => r + 1)}
                className="rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
              >
                Run 5 folds
              </button>
            </div>
            {!wf && (
              <p className="mt-2 text-xs text-muted-foreground">
                Expanding training window with contiguous out-of-sample folds. This trains five models in
                the browser and takes a few seconds.
              </p>
            )}
            {wf && "error" in wf && <p className="mt-2 text-xs text-warn">{wf.error}</p>}
            {wf && Array.isArray(wf) && (
              <table className="mt-3 w-full text-sm">
                <thead className="text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    {["Fold", "Accuracy", "Macro F1", "ROC-AUC (UP)", "Brier"].map((h) => (
                      <th key={h} className="py-1 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular">
                  {wf.map((f) => (
                    <tr key={f.fold} className="border-t border-border/60">
                      <td className="py-1.5">{f.fold}</td>
                      <td>{(f.metrics.accuracy * 100).toFixed(1)}%</td>
                      <td>{f.metrics.macroF1.toFixed(3)}</td>
                      <td>{f.metrics.rocAucUp.toFixed(3)}</td>
                      <td>{f.metrics.brier.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </Shell>
  );
}
