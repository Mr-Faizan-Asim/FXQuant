import {
  ALL_MODELS,
  MODEL_DESCRIPTIONS,
  MODEL_LABELS,
  type EnsembleConfig,
  type EnsembleResult,
  type ModelKind,
} from "@/lib/forex/ensemble";

export function EnsembleConfigurator({
  config,
  onChange,
}: {
  config: EnsembleConfig;
  onChange: (c: EnsembleConfig) => void;
}) {
  const toggle = (kind: ModelKind) => {
    const models = config.models.includes(kind)
      ? config.models.filter((m) => m !== kind)
      : [...config.models, kind];
    if (models.length === 0) return;
    onChange({ ...config, models });
  };

  const setWeight = (kind: ModelKind, weight: number) =>
    onChange({ ...config, weights: { ...config.weights, [kind]: weight } });

  return (
    <div className="panel p-4">
      <h2 className="text-sm font-semibold">Ensemble configuration</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Each member trains on the same chronological split with the scaler fit on the training slice
        only. Weights are normalised across enabled members.
      </p>
      <div className="mt-3 space-y-2">
        {ALL_MODELS.map((kind) => {
          const on = config.models.includes(kind);
          return (
            <div key={kind} className="rounded border border-border p-2">
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggle(kind)}
                  className="mt-1 accent-[hsl(var(--primary))]"
                />
                <span>
                  <span className="font-medium">{MODEL_LABELS[kind]}</span>
                  <span className="block text-[11px] leading-snug text-muted-foreground">
                    {MODEL_DESCRIPTIONS[kind]}
                  </span>
                </span>
              </label>
              {on && (
                <label className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
                  Weight
                  <input
                    type="range"
                    min={0.25}
                    max={3}
                    step={0.25}
                    value={config.weights[kind] ?? 1}
                    onChange={(e) => setWeight(kind, Number(e.target.value))}
                    className="flex-1"
                  />
                  <span className="tabular w-8 text-right text-foreground">
                    {(config.weights[kind] ?? 1).toFixed(2)}
                  </span>
                </label>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function DisagreementPanel({ ensemble }: { ensemble: EnsembleResult }) {
  const level =
    ensemble.disagreement === 0 ? "Unanimous" : ensemble.disagreement < 0.5 ? "Split" : "Conflicted";
  const tone =
    ensemble.disagreement === 0 ? "text-bull" : ensemble.disagreement < 0.5 ? "text-warn" : "text-bear";

  return (
    <div className="panel p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Model disagreement</h2>
        <span className={`text-xs font-semibold uppercase tracking-wide ${tone}`}>{level}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {(ensemble.disagreement * 100).toFixed(0)}% of members vote against the ensemble's modal
        direction; the widest gap on P(UP) between any two members is{" "}
        {(ensemble.probSpread * 100).toFixed(1)} points. High disagreement means the edge is not
        robust — treat the signal with more caution.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-[11px] uppercase text-muted-foreground">
            <tr>
              {["Model", "Weight", "Vote", "UP", "NEUTRAL", "DOWN", "Test macro-F1"].map((h) => (
                <th key={h} className="py-1.5 pr-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular">
            {ensemble.members.map((m) => (
              <tr key={m.kind} className="border-b border-border/50 last:border-0">
                <td className="py-1.5 pr-3">{m.label}</td>
                <td className="py-1.5 pr-3">{m.weight.toFixed(2)}</td>
                <td
                  className={`py-1.5 pr-3 ${
                    m.direction === "UP"
                      ? "text-bull"
                      : m.direction === "DOWN"
                        ? "text-bear"
                        : "text-muted-foreground"
                  }`}
                >
                  {m.direction}
                </td>
                <td className="py-1.5 pr-3">{(m.proba[2]! * 100).toFixed(1)}%</td>
                <td className="py-1.5 pr-3">{(m.proba[1]! * 100).toFixed(1)}%</td>
                <td className="py-1.5 pr-3">{(m.proba[0]! * 100).toFixed(1)}%</td>
                <td className="py-1.5 pr-3">{m.metrics.macroF1.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">
        Metrics are out-of-sample on the held-out test slice ({ensemble.counts.test} rows).
      </p>
    </div>
  );
}
