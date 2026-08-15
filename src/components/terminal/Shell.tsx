import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Activity, AlertTriangle, Menu } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

const NAV = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/markets", label: "Markets" },
  { to: "/history", label: "History" },
  { to: "/backtest", label: "Backtesting" },
  { to: "/paper", label: "Paper trading" },
  { to: "/models", label: "Models" },
] as const;

function AccountMenu() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  if (loading) return null;
  if (!session) {
    return (
      <Link
        to="/auth"
        className="rounded border border-border px-3 py-1.5 text-sm hover:bg-secondary"
      >
        Sign in
      </Link>
    );
  }

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="flex items-center gap-2">
      <span className="hidden max-w-[180px] truncate text-xs text-muted-foreground sm:inline">
        {session.user.email}
      </span>
      <button
        onClick={signOut}
        className="rounded border border-border px-2.5 py-1.5 text-xs hover:bg-secondary"
      >
        Sign out
      </button>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-4 px-4">
          <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <Activity className="size-5 text-primary" aria-hidden />
            FXQuant
          </Link>
          <nav className="hidden items-center gap-1 lg:flex">
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                className="rounded px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                activeProps={{ className: "bg-secondary text-foreground" }}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden rounded border border-warn/40 px-2 py-1 text-[11px] uppercase tracking-wide text-warn xl:inline">
              Paper trading only
            </span>
            <AccountMenu />
            <button
              className="rounded p-2 text-muted-foreground hover:text-foreground lg:hidden"
              onClick={() => setOpen((v) => !v)}
              aria-label="Toggle navigation"
            >
              <Menu className="size-5" />
            </button>
          </div>
        </div>

        {open && (
          <nav className="flex flex-col border-t border-border px-4 py-2 md:hidden">
            {NAV.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                onClick={() => setOpen(false)}
                className="rounded px-2 py-2 text-sm text-muted-foreground hover:text-foreground"
                activeProps={{ className: "text-foreground" }}
              >
                {n.label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className="mx-auto max-w-[1600px] px-4 py-6">{children}</main>
      <Disclaimer />
    </div>
  );
}

export function Disclaimer() {
  return (
    <footer className="mx-auto max-w-[1600px] px-4 pb-10">
      <div className="flex items-start gap-3 rounded-lg border border-warn/30 bg-warn/5 p-4 text-xs leading-relaxed text-muted-foreground">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
        <p>
          AI predictions are probabilistic estimates, not financial advice. Past performance does not
          guarantee future results. Paper trading should be used before considering any real-money
          strategy.
        </p>
      </div>
    </footer>
  );
}

export function SourceBadge({ source }: { source: "demo" | "live" }) {
  return source === "demo" ? (
    <span className="rounded bg-warn/15 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-warn">
      Demo data
    </span>
  ) : (
    <span className="rounded bg-bull/15 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-bull">
      Live data
    </span>
  );
}

export function Stat({
  label,
  value,
  tone = "neutral",
  hint,
}: {
  label: string;
  value: string;
  tone?: "neutral" | "bull" | "bear";
  hint?: string;
}) {
  const color = tone === "bull" ? "text-bull" : tone === "bear" ? "text-bear" : "text-foreground";
  return (
    <div className="panel p-3" title={hint}>
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`tabular mt-1 text-lg ${color}`}>{value}</div>
    </div>
  );
}

export function ProbBar({ up, down, neutral }: { up: number; down: number; neutral: number }) {
  return (
    <div className="space-y-2">
      <div className="flex h-2 overflow-hidden rounded bg-muted">
        <div className="bg-bull" style={{ width: `${up * 100}%` }} />
        <div className="bg-muted-foreground/50" style={{ width: `${neutral * 100}%` }} />
        <div className="bg-bear" style={{ width: `${down * 100}%` }} />
      </div>
      <div className="tabular flex justify-between text-xs">
        <span className="text-bull">UP {(up * 100).toFixed(1)}%</span>
        <span className="text-muted-foreground">NEUTRAL {(neutral * 100).toFixed(1)}%</span>
        <span className="text-bear">DOWN {(down * 100).toFixed(1)}%</span>
      </div>
    </div>
  );
}

export function ActionTag({ action }: { action: "BUY" | "SELL" | "HOLD" }) {
  const cls =
    action === "BUY"
      ? "bg-bull/15 text-bull border-bull/40"
      : action === "SELL"
        ? "bg-bear/15 text-bear border-bear/40"
        : "bg-muted text-muted-foreground border-border";
  return (
    <span className={`rounded border px-2 py-0.5 text-xs font-semibold tracking-wide ${cls}`}>
      {action}
    </span>
  );
}

export function StateMessage({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="panel flex flex-col items-center justify-center gap-1 p-8 text-center">
      <p className="text-sm font-medium text-foreground">{title}</p>
      {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}
