import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { CandleChart } from "@/components/terminal/CandleChart";
import { DisagreementPanel, EnsembleConfigurator } from "@/components/terminal/EnsemblePanel";
import {
  ActionTag,
  ProbBar,
  Shell,
  SourceBadge,
  Stat,
  StateMessage,
} from "@/components/terminal/Shell";
import { Skeleton } from "@/components/ui/skeleton";
import { ensembleQuery, type EnsembleAnalysisResult } from "@/lib/analysis";
import { savePrediction } from "@/lib/data/persistence.functions";
import { DEFAULT_ENSEMBLE, type EnsembleConfig } from "@/lib/forex/ensemble";
import { TIMEFRAMES, formatPrice, fromSlug, getPair, tfMinutes } from "@/lib/forex/pairs";
import { positionSize } from "@/lib/forex/signal";
import type { Timeframe } from "@/lib/forex/types";

export const Route = createFileRoute("/_authenticated/markets/$slug")({
  beforeLoad: ({ params }) => {
    if (!getPair(fromSlug(params.slug))) throw notFound();
  },
  head: ({ params }) => {
    const pair = fromSlug(params.slug);
    return {
      meta: [
        { title: `${pair} AI Analysis & Signal — FXQuant` },
        {
          name: "description",
          content: `${pair} candlestick chart, technical indicators, model direction probabilities and a fully explained trade signal.`,
        },
        { property: "og:title", content: `${pair} AI Analysis & Signal — FXQuant` },
        {
          property: "og:description",
          content: `Probabilistic direction model, regime detection and risk levels for ${pair}.`,
        },
      ],
    };
  },
  component: MarketDetail,
});

const HORIZONS = [5, 10, 20];

function MarketDetail() {
  const { slug } = Route.useParams();
  const pair = fromSlug(slug);
  const meta = getPair(pair)!;
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [horizon, setHorizon] = useState(5);
  const [config, setConfig] = useState<EnsembleConfig>(DEFAULT_ENSEMBLE);

  const { data, isLoading, isFetching } = useQuery(
    ensembleQuery(pair, timeframe, horizon, config),
  );

  return (
    <Shell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{pair}</h1>
          <p className="text-sm text-muted-foreground">
            Model retrained per request on the training slice of this series.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {data && "data" in data && <SourceBadge source={data.data.source} />}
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
            {HORIZONS.map((h) => (
              <option key={h} value={h}>
                Horizon: {h} candles
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading && (
        <div className="mt-4 space-y-3">
          <Skeleton className="h-[380px] w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}

      {!isLoading && data && data.status !== "ok" && (
        <div className="mt-4">
          <StateMessage
            title={data.status === "no-data" ? "Market data unavailable" : "Model not trained"}
            detail={data.message}
          />
        </div>
      )}

      {!isLoading && data && data.status === "ok" && (
        <Detail
          analysis={data}
          pair={pair}
          digits={meta.digits}
          timeframe={timeframe}
          horizon={horizon}
          config={config}
          onConfigChange={setConfig}
          retraining={isFetching}
        />
      )}
    </Shell>
  );
}

function Detail({
  analysis,
  pair,
  digits,
  timeframe,
  horizon,
  config,
  onConfigChange,
  retraining,
}: {
  analysis: Extract<EnsembleAnalysisResult, { status: "ok" }>;
  pair: string;
  digits: number;
  timeframe: Timeframe;
  horizon: number;
  config: EnsembleConfig;
  onConfigChange: (c: EnsembleConfig) => void;
  retraining: boolean;
}) {
  const { signal, indicators, lastIndex, ensemble, data } = analysis;
  const last = data.candles.at(-1)!;
  const size = positionSize(10_000, 1, signal.entry, signal.stopLoss);

  const save = useMutation({
    mutationFn: () =>
      savePrediction({
        data: {
          pair,
          timeframe,
          horizon,
          action: signal.action,
          direction: ensemble.direction,
          probUp: signal.probabilities.up,
          probDown: signal.probabilities.down,
          probNeutral: signal.probabilities.neutral,
          confidence: Math.max(
            signal.probabilities.up,
            signal.probabilities.down,
            signal.probabilities.neutral,
          ),
          entryPrice: last.close,
          stopLoss: signal.action === "HOLD" ? null : signal.stopLoss,
          takeProfit: signal.action === "HOLD" ? null : signal.takeProfit,
          disagreement: ensemble.disagreement,
          models: ensemble.members.map((m) => ({
            kind: m.kind,
            label: m.label,
            weight: m.weight,
            down: m.proba[0]!,
            neutral: m.proba[1]!,
            up: m.proba[2]!,
            direction: m.direction,
            macroF1: m.metrics.macroF1,
          })),
          expiresAt: new Date(last.time + horizon * tfMinutes(timeframe) * 60_000).toISOString(),
        },
      }),
    onSuccess: () => toast.success("Prediction saved — it will be scored after the horizon expires"),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <CandleChart
            candles={data.candles}
            indicators={indicators}
            digits={digits}
            markers={
              signal.action === "HOLD"
                ? []
                : [
                    { time: last.time, price: signal.entry, kind: signal.action === "BUY" ? "buy" : "sell" },
                    { time: last.time, price: signal.stopLoss, kind: "stop" },
                    { time: last.time, price: signal.takeProfit, kind: "target" },
                  ]
            }
          />

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
            <Stat label="Price" value={formatPrice(pair, last.close)} />
            <Stat label="RSI 14" value={indicators.rsi14[lastIndex]!.toFixed(1)} />
            <Stat
              label="MACD hist"
              value={indicators.macd.hist[lastIndex]!.toFixed(digits)}
              tone={indicators.macd.hist[lastIndex]! > 0 ? "bull" : "bear"}
            />
            <Stat label="ATR %" value={`${signal.regime.atrPct.toFixed(2)}%`} />
            <Stat label="Regime" value={signal.regime.trend} />
            <Stat label="Volatility" value={signal.regime.volatility} />
          </div>

          <div className="panel p-4">
            <h2 className="text-sm font-semibold">AI analysis</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {pair} on the {timeframe} timeframe is classified as <b>{signal.regime.trend}</b> with{" "}
              {signal.regime.volatility.toLowerCase()} volatility (ATR {signal.regime.atrPct.toFixed(2)}% of
              price). Over the next {horizon} candles the model estimates{" "}
              <b>{(signal.probabilities.up * 100).toFixed(1)}% UP</b>,{" "}
              <b>{(signal.probabilities.down * 100).toFixed(1)}% DOWN</b> and{" "}
              {(signal.probabilities.neutral * 100).toFixed(1)}% NEUTRAL. The{" "}
              {ensemble.members.length}-model ensemble votes <b>{ensemble.direction}</b> with{" "}
              {(ensemble.disagreement * 100).toFixed(0)}% disagreement; mean out-of-sample macro-F1
              across members is{" "}
              {(
                ensemble.members.reduce((s, m) => s + m.metrics.macroF1, 0) /
                ensemble.members.length
              ).toFixed(3)}{" "}
              — treat the probability as an estimate, not a forecast.
            </p>
          </div>

          <DisagreementPanel ensemble={ensemble} />
        </div>

        <aside className="space-y-4">
          <div className="panel p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Signal</h2>
              <ActionTag action={signal.action} />
            </div>
            <div className="mt-3">
              <ProbBar {...signal.probabilities} />
            </div>
            <dl className="tabular mt-4 space-y-1.5 text-sm">
              {[
                ["Entry", formatPrice(pair, signal.entry)],
                ["Stop loss", formatPrice(pair, signal.stopLoss)],
                ["Take profit", formatPrice(pair, signal.takeProfit)],
                ["Risk / reward", `1:${signal.riskReward.toFixed(2)}`],
                ["Signal strength", signal.strength],
                ["Risk level", signal.riskLevel],
                ["Prediction expiry", `${horizon} candles`],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[11px] text-muted-foreground">
              Model probability estimate — not a guarantee. Levels are ATR-derived suggestions.
            </p>
          </div>

          <div className="panel p-4">
            <h2 className="text-sm font-semibold">Why this signal?</h2>
            <ul className="mt-2 space-y-1.5 text-sm">
              {signal.reasons.map((r: { ok: boolean; text: string }) => (
                <li key={r.text} className={r.ok ? "text-foreground" : "text-muted-foreground"}>
                  <span className={r.ok ? "text-bull" : "text-bear"}>{r.ok ? "✓" : "✕"}</span> {r.text}
                </li>
              ))}
            </ul>
          </div>

          <div className="panel p-4">
            <h2 className="text-sm font-semibold">Position sizing</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Risk 1% of a $10,000 account: risk ${size.riskAmount.toFixed(2)} ÷ stop distance{" "}
              {size.distance.toFixed(digits)}.
            </p>
            <p className="tabular mt-2 text-sm">
              {size.units.toFixed(0)} units ({size.lots.toFixed(2)} standard lots)
            </p>
          </div>

          <div className="panel p-4">
            <h2 className="text-sm font-semibold">Track this prediction</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Saves the current ensemble vote, probabilities and levels to your account. It is scored
              automatically against real candles after {horizon} candles.
            </p>
            <button
              onClick={() => save.mutate()}
              disabled={save.isPending || retraining}
              className="mt-3 w-full rounded bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {save.isPending ? "Saving…" : "Save prediction"}
            </button>
          </div>

          <EnsembleConfigurator config={config} onChange={onConfigChange} />

          <div className="panel p-4 text-xs text-muted-foreground">
            <h2 className="text-sm font-semibold text-foreground">Training snapshot</h2>
            <p className="mt-2">
              Train {ensemble.counts.train} / validation {ensemble.counts.val} / test{" "}
              {ensemble.counts.test} rows, chronologically split. {ensemble.featureNames.length}{" "}
              features. Scaler fit on the training slice only.{retraining && " Retraining…"}
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
