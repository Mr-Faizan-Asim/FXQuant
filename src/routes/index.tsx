import { Link, createFileRoute } from "@tanstack/react-router";
import {
  Activity,
  BarChart3,
  Brain,
  LineChart,
  ShieldCheck,
  TestTube2,
} from "lucide-react";

import { Disclaimer } from "@/components/terminal/Shell";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "FXQuant — AI Forex Research & Paper Trading Terminal" },
      {
        name: "description",
        content:
          "Probabilistic AI forex direction models, transparent signals, out-of-sample backtesting and paper trading. Research tooling, not financial advice.",
      },
      { property: "og:title", content: "FXQuant — AI Forex Research & Paper Trading Terminal" },
      {
        property: "og:description",
        content:
          "Train direction models on real OHLCV data, inspect probabilities, backtest without look-ahead bias, and practise with paper trading.",
      },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  {
    icon: Brain,
    title: "Probabilistic predictions",
    body: "A softmax direction model trained on chronologically split data outputs UP / DOWN / NEUTRAL probabilities — never certainties.",
  },
  {
    icon: LineChart,
    title: "25 engineered features",
    body: "Trend, momentum, volatility, price-action and market-structure features, all computed strictly causally with warm-up handling.",
  },
  {
    icon: TestTube2,
    title: "Honest backtesting",
    body: "The simulation runs only on the untouched test slice, with spread, slippage and stop-first fill assumptions.",
  },
  {
    icon: ShieldCheck,
    title: "Risk first",
    body: "Position sizing from account risk and stop distance, exposure limits, and explicit warnings on aggressive configurations.",
  },
  {
    icon: BarChart3,
    title: "Model transparency",
    body: "Precision, recall, F1, ROC-AUC, Brier score and calibration buckets — accuracy alone is not the objective.",
  },
  {
    icon: Activity,
    title: "Paper trading",
    body: "Virtual account, stop-loss and take-profit orders, live P&L and trade history. No real-money execution.",
  },
];

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-4">
          <span className="flex items-center gap-2 font-semibold">
            <Activity className="size-5 text-primary" aria-hidden /> FXQuant
          </span>
          <Link
            to="/dashboard"
            className="rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
          >
            Open terminal
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-[1200px] px-4 py-20">
        <p className="text-xs uppercase tracking-[0.2em] text-primary">
          Quantitative research platform
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
          Forex direction models you can actually audit.
        </h1>
        <p className="mt-5 max-w-2xl text-muted-foreground">
          FXQuant trains a real model on real OHLCV data, shows the probability behind every signal,
          and validates it out-of-sample before you risk a single virtual dollar.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/dashboard"
            className="rounded bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Launch dashboard
          </Link>
          <Link
            to="/backtest"
            className="rounded border border-border px-4 py-2 text-sm font-medium hover:bg-secondary"
          >
            Run a backtest
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 pb-16">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="panel p-5">
              <f.icon className="size-5 text-primary" aria-hidden />
              <h2 className="mt-3 text-sm font-semibold">{f.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-[1200px] px-4 pb-16">
        <h2 className="text-lg font-semibold">How it works</h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            "Market data is fetched server-side through a provider abstraction, then validated and cleaned.",
            "Causal indicators become a feature matrix; labels use forward returns with an ATR neutral band.",
            "The data is split chronologically 70/15/15 and the model is scaled on the training slice only.",
            "Signals, risk levels and backtests are derived from the out-of-sample model output.",
          ].map((step, i) => (
            <li key={i} className="panel p-4 text-sm text-muted-foreground">
              <span className="tabular text-primary">0{i + 1}</span>
              <p className="mt-2">{step}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-[900px] px-4 pb-12">
        <h2 className="text-lg font-semibold">FAQ</h2>
        <Accordion type="single" collapsible className="mt-3">
          <AccordionItem value="a">
            <AccordionTrigger>Does this predict the market reliably?</AccordionTrigger>
            <AccordionContent>
              No. The model outputs probability estimates that are frequently wrong. Calibration and
              trading costs matter far more than headline accuracy.
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="b">
            <AccordionTrigger>Where does the market data come from?</AccordionTrigger>
            <AccordionContent>
              From whichever provider is configured through FOREX_API_KEY and FOREX_API_URL. Without
              credentials the app runs on a clearly labelled sample dataset marked "Demo data".
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="c">
            <AccordionTrigger>Can it place real trades?</AccordionTrigger>
            <AccordionContent>
              No. Execution is simulated only. There is no broker connection in this version.
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </section>

      <Disclaimer />
    </div>
  );
}
