import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { Activity } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Disclaimer } from "@/components/terminal/Shell";
import { useAuth } from "@/hooks/useAuth";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in or create an account — FXQuant" },
      {
        name: "description",
        content:
          "Sign in to FXQuant to save predictions, backtests and paper-trading results to your account.",
      },
      { property: "og:title", content: "Sign in or create an account — FXQuant" },
      {
        property: "og:description",
        content: "Access your persistent forex research terminal, prediction history and paper portfolio.",
      },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const { session, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && session) navigate({ to: "/dashboard", replace: true });
  }, [loading, session, navigate]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { display_name: displayName || email.split("@")[0] },
          },
        });
        if (error) throw error;
        toast.success("Account created");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Signed in");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.error) {
      toast.error("Google sign-in failed");
      return;
    }
    if (result.redirected) return;
    navigate({ to: "/dashboard", replace: true });
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center px-4">
          <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <Activity className="size-5 text-primary" aria-hidden />
            FXQuant
          </Link>
        </div>
      </header>

      <main className="mx-auto flex max-w-md flex-col px-4 py-14">
        <h1 className="text-xl font-semibold">
          {mode === "signin" ? "Sign in to your terminal" : "Create your terminal account"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Predictions, backtests and paper trades are stored against your account and survive
          refreshes.
        </p>

        <form onSubmit={submit} className="panel mt-6 space-y-3 p-4">
          {mode === "signup" && (
            <label className="block text-sm">
              <span className="text-xs text-muted-foreground">Display name</span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                autoComplete="nickname"
                className="mt-1 w-full rounded border border-input bg-background px-3 py-2"
                placeholder="Alex"
              />
            </label>
          )}
          <label className="block text-sm">
            <span className="text-xs text-muted-foreground">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              className="mt-1 w-full rounded border border-input bg-background px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="text-xs text-muted-foreground">Password</span>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              className="mt-1 w-full rounded border border-input bg-background px-3 py-2"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded bg-primary px-3 py-2 font-medium text-primary-foreground disabled:opacity-50"
          >
            {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
          </button>
          <button
            type="button"
            onClick={google}
            className="w-full rounded border border-border px-3 py-2 text-sm hover:bg-secondary"
          >
            Continue with Google
          </button>
        </form>

        <button
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
          className="mt-4 text-sm text-muted-foreground hover:text-foreground"
        >
          {mode === "signin"
            ? "No account yet? Create one"
            : "Already registered? Sign in instead"}
        </button>
      </main>
      <Disclaimer />
    </div>
  );
}
