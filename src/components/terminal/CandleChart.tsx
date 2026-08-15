import { useMemo, useState } from "react";

import type { IndicatorSet } from "@/lib/forex/features";
import type { Candle } from "@/lib/forex/types";

interface Marker {
  time: number;
  price: number;
  kind: "buy" | "sell" | "stop" | "target";
}

interface Props {
  candles: Candle[];
  indicators?: IndicatorSet | undefined;
  digits: number;
  markers?: Marker[];
  height?: number;
}

const OVERLAYS = ["EMA 20", "EMA 50", "SMA 200", "Bollinger"] as const;
type Overlay = (typeof OVERLAYS)[number];

export function CandleChart({ candles, indicators, digits, markers = [], height = 380 }: Props) {
  const [visibleCount, setVisibleCount] = useState(150);
  const [active, setActive] = useState<Overlay[]>(["EMA 20", "EMA 50"]);
  const [hover, setHover] = useState<number | null>(null);

  const start = Math.max(0, candles.length - visibleCount);
  const view = candles.slice(start);

  const { min, max } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const c of view) {
      lo = Math.min(lo, c.low);
      hi = Math.max(hi, c.high);
    }
    const pad = (hi - lo) * 0.08 || 0.001;
    return { min: lo - pad, max: hi + pad };
  }, [view]);

  const W = 1000;
  const H = height;
  const padRight = 62;
  const plotW = W - padRight;
  const x = (i: number) => (i / Math.max(view.length - 1, 1)) * (plotW - 12) + 6;
  const y = (p: number) => H - 22 - ((p - min) / (max - min)) * (H - 40);
  const bw = Math.max(1.2, (plotW / Math.max(view.length, 1)) * 0.62);

  const line = (arr: number[] | undefined) => {
    if (!arr) return "";
    let d = "";
    let open = false;
    for (let i = 0; i < view.length; i++) {
      const v = arr[start + i];
      if (v == null || !Number.isFinite(v)) {
        open = false;
        continue;
      }
      d += `${open ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      open = true;
    }
    return d.trim();
  };

  const hovered = hover != null ? view[hover] : null;
  const gridLines = 5;

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex flex-wrap gap-1">
          {OVERLAYS.map((o) => (
            <button
              key={o}
              onClick={() =>
                setActive((a) => (a.includes(o) ? a.filter((v) => v !== o) : [...a, o]))
              }
              className={`rounded px-2 py-1 text-xs transition-colors ${
                active.includes(o)
                  ? "bg-secondary text-secondary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {o}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <span className="hidden sm:inline">Bars</span>
          {[80, 150, 300, 600].map((n) => (
            <button
              key={n}
              onClick={() => setVisibleCount(n)}
              className={`rounded px-2 py-1 transition-colors ${
                visibleCount === n ? "bg-secondary text-secondary-foreground" : "hover:text-foreground"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full touch-pan-y"
          style={{ height }}
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - rect.left) / rect.width) * W;
            const idx = Math.round(((px - 6) / (plotW - 12)) * (view.length - 1));
            setHover(idx >= 0 && idx < view.length ? idx : null);
          }}
        >
          {Array.from({ length: gridLines + 1 }, (_, i) => {
            const p = min + ((max - min) * i) / gridLines;
            return (
              <g key={i}>
                <line x1={0} x2={plotW} y1={y(p)} y2={y(p)} stroke="var(--grid)" strokeWidth={1} />
                <text
                  x={plotW + 6}
                  y={y(p) + 4}
                  fill="var(--muted-foreground)"
                  fontSize={11}
                  fontFamily="var(--font-mono)"
                >
                  {p.toFixed(digits)}
                </text>
              </g>
            );
          })}

          {active.includes("Bollinger") && indicators && (
            <>
              <path d={line(indicators.bb.upper)} fill="none" stroke="var(--chart-5)" strokeWidth={1} opacity={0.7} />
              <path d={line(indicators.bb.lower)} fill="none" stroke="var(--chart-5)" strokeWidth={1} opacity={0.7} />
            </>
          )}
          {active.includes("EMA 20") && indicators && (
            <path d={line(indicators.ema[20])} fill="none" stroke="var(--chart-1)" strokeWidth={1.4} />
          )}
          {active.includes("EMA 50") && indicators && (
            <path d={line(indicators.ema[50])} fill="none" stroke="var(--chart-3)" strokeWidth={1.4} />
          )}
          {active.includes("SMA 200") && indicators && (
            <path d={line(indicators.sma[200])} fill="none" stroke="var(--muted-foreground)" strokeWidth={1.2} />
          )}

          {view.map((c, i) => {
            const up = c.close >= c.open;
            const color = up ? "var(--bull)" : "var(--bear)";
            const top = y(Math.max(c.open, c.close));
            const bot = y(Math.min(c.open, c.close));
            return (
              <g key={c.time}>
                <line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} stroke={color} strokeWidth={1} />
                <rect
                  x={x(i) - bw / 2}
                  y={top}
                  width={bw}
                  height={Math.max(bot - top, 1)}
                  fill={color}
                />
              </g>
            );
          })}

          {markers
            .filter((m) => m.time >= (view[0]?.time ?? 0))
            .map((m, i) => {
              const idx = view.findIndex((c) => c.time >= m.time);
              const px = x(idx < 0 ? view.length - 1 : idx);
              const colors = {
                buy: "var(--bull)",
                sell: "var(--bear)",
                stop: "var(--bear)",
                target: "var(--chart-1)",
              } as const;
              if (m.kind === "stop" || m.kind === "target") {
                return (
                  <line
                    key={i}
                    x1={0}
                    x2={plotW}
                    y1={y(m.price)}
                    y2={y(m.price)}
                    stroke={colors[m.kind]}
                    strokeDasharray="5 4"
                    strokeWidth={1}
                  />
                );
              }
              return (
                <polygon
                  key={i}
                  points={
                    m.kind === "buy"
                      ? `${px},${y(m.price) + 4} ${px - 6},${y(m.price) + 16} ${px + 6},${y(m.price) + 16}`
                      : `${px},${y(m.price) - 4} ${px - 6},${y(m.price) - 16} ${px + 6},${y(m.price) - 16}`
                  }
                  fill={colors[m.kind]}
                />
              );
            })}

          {hovered && (
            <line
              x1={x(hover!)}
              x2={x(hover!)}
              y1={8}
              y2={H - 22}
              stroke="var(--muted-foreground)"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
          )}
        </svg>

        {hovered && (
          <div className="pointer-events-none absolute left-3 top-2 flex flex-wrap gap-3 rounded bg-popover/90 px-2 py-1 text-[11px] tabular text-muted-foreground">
            <span>{new Date(hovered.time).toLocaleString()}</span>
            <span>O {hovered.open.toFixed(digits)}</span>
            <span>H {hovered.high.toFixed(digits)}</span>
            <span>L {hovered.low.toFixed(digits)}</span>
            <span className={hovered.close >= hovered.open ? "text-bull" : "text-bear"}>
              C {hovered.close.toFixed(digits)}
            </span>
            <span>V {hovered.volume ?? "n/a"}</span>
          </div>
        )}
      </div>
    </div>
  );
}
