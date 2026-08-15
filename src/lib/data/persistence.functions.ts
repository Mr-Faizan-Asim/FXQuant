import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import {
  backtestInput,
  closePositionInput,
  openPositionInput,
  paperSettingsInput,
  predictionInput,
} from "./schemas";

/* ----------------------------- profile ----------------------------- */

export const getProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("profiles")
      .select("id, display_name, avatar_url")
      .eq("id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ?? { id: context.userId, display_name: null, avatar_url: null };
  });

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ displayName: z.string().min(1).max(60) }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("profiles")
      .upsert({ id: context.userId, display_name: data.displayName });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/* --------------------------- predictions --------------------------- */

export const savePrediction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => predictionInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("predictions")
      .insert({
        user_id: context.userId,
        pair: data.pair,
        timeframe: data.timeframe,
        horizon: data.horizon,
        action: data.action,
        direction: data.direction,
        prob_up: data.probUp,
        prob_down: data.probDown,
        prob_neutral: data.probNeutral,
        confidence: data.confidence,
        entry_price: data.entryPrice,
        stop_loss: data.stopLoss ?? null,
        take_profit: data.takeProfit ?? null,
        models: data.models as never,
        disagreement: data.disagreement,
        expires_at: data.expiresAt,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

/**
 * Evaluates every expired-but-unresolved prediction against real candles and
 * persists the outcome, then returns the full history.
 */
export const listPredictions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const nowIso = new Date().toISOString();
    const { data: pending } = await context.supabase
      .from("predictions")
      .select("id, pair, timeframe, direction, entry_price, expires_at")
      .eq("user_id", context.userId)
      .eq("status", "pending")
      .lte("expires_at", nowIso)
      .limit(200);

    if (pending && pending.length) {
      const { resolveOutcomes } = await import("./evaluate.server");
      const outcomes = await resolveOutcomes(
        pending.map((p) => ({ ...p, entry_price: Number(p.entry_price) })),
      );
      for (const o of outcomes) {
        await context.supabase
          .from("predictions")
          .update({
            status: o.status,
            exit_price: o.exit_price,
            actual_direction: o.actual_direction,
            correct: o.correct,
            return_pips: o.return_pips,
            evaluated_at: o.evaluated_at,
          })
          .eq("id", o.id)
          .eq("user_id", context.userId);
      }
    }

    const { data, error } = await context.supabase
      .from("predictions")
      .select("*")
      .eq("user_id", context.userId)
      .order("predicted_at", { ascending: false })
      .limit(300);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const deletePrediction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("predictions")
      .delete()
      .eq("id", data.id)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/* ---------------------------- backtests ---------------------------- */

export const saveBacktest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => backtestInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("backtest_runs")
      .insert({
        user_id: context.userId,
        pair: data.pair,
        timeframe: data.timeframe,
        horizon: data.horizon,
        config: data.config as never,
        metrics: data.metrics as never,
        equity: data.equity as never,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const listBacktests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("backtest_runs")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/* -------------------------- paper trading -------------------------- */

export const getPaperState = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    let { data: account } = await supabase
      .from("paper_accounts")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (!account) {
      const { data: created, error } = await supabase
        .from("paper_accounts")
        .insert({ user_id: userId })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      account = created;
    }
    const [{ data: positions }, { data: trades }] = await Promise.all([
      supabase.from("paper_positions").select("*").eq("user_id", userId).order("opened_at", { ascending: false }),
      supabase.from("paper_trades").select("*").eq("user_id", userId).order("closed_at", { ascending: false }).limit(200),
    ]);
    return { account, positions: positions ?? [], trades: trades ?? [] };
  });

export const openPaperPosition = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => openPositionInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: account, error: accErr } = await supabase
      .from("paper_accounts")
      .select("id, max_open_trades")
      .eq("user_id", userId)
      .single();
    if (accErr) throw new Error(accErr.message);
    const { count } = await supabase
      .from("paper_positions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);
    if ((count ?? 0) >= account.max_open_trades) {
      throw new Error(`Maximum ${account.max_open_trades} open trades reached`);
    }
    const { error } = await supabase.from("paper_positions").insert({
      user_id: userId,
      account_id: account.id,
      pair: data.pair,
      side: data.side,
      units: data.units,
      entry: data.entry,
      stop_loss: data.stopLoss,
      take_profit: data.takeProfit,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const closePaperPosition = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => closePositionInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: pos, error: posErr } = await supabase
      .from("paper_positions")
      .select("*")
      .eq("id", data.id)
      .eq("user_id", userId)
      .single();
    if (posErr) throw new Error(posErr.message);
    const pnl =
      (data.price - Number(pos.entry)) * (pos.side === "BUY" ? 1 : -1) * Number(pos.units);
    const { data: account, error: accErr } = await supabase
      .from("paper_accounts")
      .select("id, balance")
      .eq("user_id", userId)
      .single();
    if (accErr) throw new Error(accErr.message);

    const { error: tradeErr } = await supabase.from("paper_trades").insert({
      user_id: userId,
      account_id: account.id,
      pair: pos.pair,
      side: pos.side,
      units: pos.units,
      entry: pos.entry,
      exit: data.price,
      pnl,
      stop_loss: pos.stop_loss,
      take_profit: pos.take_profit,
      opened_at: pos.opened_at,
    });
    if (tradeErr) throw new Error(tradeErr.message);
    await supabase.from("paper_positions").delete().eq("id", pos.id).eq("user_id", userId);
    const { error: balErr } = await supabase
      .from("paper_accounts")
      .update({ balance: Number(account.balance) + pnl })
      .eq("id", account.id);
    if (balErr) throw new Error(balErr.message);
    return { pnl };
  });

export const updatePaperSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => paperSettingsInput.parse(d))
  .handler(async ({ data, context }) => {
    const patch: {
      risk_per_trade_pct?: number;
      max_open_trades?: number;
      max_daily_loss_pct?: number;
    } = {};
    if (data.riskPerTradePct != null) patch.risk_per_trade_pct = data.riskPerTradePct;
    if (data.maxOpenTrades != null) patch.max_open_trades = data.maxOpenTrades;
    if (data.maxDailyLossPct != null) patch.max_daily_loss_pct = data.maxDailyLossPct;
    const { error } = await context.supabase
      .from("paper_accounts")
      .update(patch)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const resetPaperAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ startingBalance: z.number().min(100).max(1e7) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    await supabase.from("paper_positions").delete().eq("user_id", userId);
    await supabase.from("paper_trades").delete().eq("user_id", userId);
    const { error } = await supabase
      .from("paper_accounts")
      .update({ balance: data.startingBalance, starting_balance: data.startingBalance })
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
