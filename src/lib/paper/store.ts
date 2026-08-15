import { useMutation, useQuery, useQueryClient, queryOptions } from "@tanstack/react-query";
import { useCallback } from "react";

import {
  closePaperPosition,
  getPaperState,
  openPaperPosition,
  resetPaperAccount,
  updatePaperSettings,
} from "@/lib/data/persistence.functions";

export interface PaperPosition {
  id: string;
  pair: string;
  side: "BUY" | "SELL";
  units: number;
  entry: number;
  stopLoss: number | null;
  takeProfit: number | null;
  openedAt: number;
}

export interface PaperTrade extends PaperPosition {
  exit: number;
  closedAt: number;
  pnl: number;
}

export interface PaperAccount {
  balance: number;
  startingBalance: number;
  positions: PaperPosition[];
  trades: PaperTrade[];
  riskPerTradePct: number;
  maxOpenTrades: number;
  maxDailyLossPct: number;
}

export const emptyAccount = (startingBalance = 10_000): PaperAccount => ({
  balance: startingBalance,
  startingBalance,
  positions: [],
  trades: [],
  riskPerTradePct: 1,
  maxOpenTrades: 5,
  maxDailyLossPct: 5,
});

export const paperQuery = queryOptions({
  queryKey: ["paper-account"],
  queryFn: async (): Promise<PaperAccount> => {
    const state = await getPaperState();
    const a = state.account;
    return {
      balance: Number(a.balance),
      startingBalance: Number(a.starting_balance),
      riskPerTradePct: Number(a.risk_per_trade_pct),
      maxOpenTrades: Number(a.max_open_trades),
      maxDailyLossPct: Number(a.max_daily_loss_pct),
      positions: state.positions.map((p) => ({
        id: p.id,
        pair: p.pair,
        side: p.side as "BUY" | "SELL",
        units: Number(p.units),
        entry: Number(p.entry),
        stopLoss: p.stop_loss == null ? null : Number(p.stop_loss),
        takeProfit: p.take_profit == null ? null : Number(p.take_profit),
        openedAt: Date.parse(p.opened_at),
      })),
      trades: state.trades.map((t) => ({
        id: t.id,
        pair: t.pair,
        side: t.side as "BUY" | "SELL",
        units: Number(t.units),
        entry: Number(t.entry),
        exit: Number(t.exit),
        pnl: Number(t.pnl),
        stopLoss: t.stop_loss == null ? null : Number(t.stop_loss),
        takeProfit: t.take_profit == null ? null : Number(t.take_profit),
        openedAt: Date.parse(t.opened_at),
        closedAt: Date.parse(t.closed_at),
      })),
    };
  },
  staleTime: 10_000,
});

/** Cloud-persisted paper account — survives refreshes and device changes. */
export function usePaperAccount() {
  const qc = useQueryClient();
  const { data, isSuccess } = useQuery(paperQuery);
  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ["paper-account"] });
  }, [qc]);

  const open = useMutation({
    mutationFn: (p: Omit<PaperPosition, "id" | "openedAt">) =>
      openPaperPosition({
        data: {
          pair: p.pair,
          side: p.side,
          units: p.units,
          entry: p.entry,
          stopLoss: p.stopLoss,
          takeProfit: p.takeProfit,
        },
      }),
    onSuccess: invalidate,
  });

  const close = useMutation({
    mutationFn: (v: { id: string; price: number }) => closePaperPosition({ data: v }),
    onSuccess: invalidate,
  });

  const resetMut = useMutation({
    mutationFn: (startingBalance: number) => resetPaperAccount({ data: { startingBalance } }),
    onSuccess: invalidate,
  });

  const settingsMut = useMutation({
    mutationFn: (s: Partial<Pick<PaperAccount, "riskPerTradePct" | "maxOpenTrades" | "maxDailyLossPct">>) =>
      updatePaperSettings({ data: s }),
    onSuccess: invalidate,
  });

  return {
    account: data ?? emptyAccount(),
    hydrated: isSuccess,
    openPosition: (p: Omit<PaperPosition, "id" | "openedAt">) => open.mutateAsync(p),
    closePosition: (id: string, price: number) => close.mutateAsync({ id, price }),
    reset: (startingBalance: number) => resetMut.mutateAsync(startingBalance),
    setSettings: (
      s: Partial<Pick<PaperAccount, "riskPerTradePct" | "maxOpenTrades" | "maxDailyLossPct">>,
    ) => settingsMut.mutateAsync(s),
    pending: open.isPending || close.isPending || resetMut.isPending,
  };
}

export const unrealised = (positions: PaperPosition[], prices: Record<string, number>) =>
  positions.reduce((sum, p) => {
    const price = prices[p.pair];
    if (price == null) return sum;
    return sum + (price - p.entry) * (p.side === "BUY" ? 1 : -1) * p.units;
  }, 0);
