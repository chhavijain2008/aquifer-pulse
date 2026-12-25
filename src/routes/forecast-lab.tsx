import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Activity } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  PageHeader,
  StatCard,
  Section,
  SimulatedNote,
  Reveal,
  tooltipStyle,
} from "@/components/shell/widgets";
import { MODELS, evaluate, forecast, type ModelId } from "@/lib/aquifer/models";
import { REGIONS, getSeries } from "@/lib/aquifer/data";
import { BASELINE_DRIVERS, DEFAULT_HORIZON } from "@/lib/aquifer/app-data";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";

export const Route = createFileRoute("/forecast-lab")({
  component: ForecastLab,
});

const MODEL_COLORS: Record<ModelId, string> = {
  seasonal: "oklch(0.6 0.1 250)",
  ridge: "oklch(0.72 0.14 140)",
  rf: "oklch(0.82 0.15 95)",
  gbt: "oklch(0.78 0.12 195)",
};

function ForecastLab() {
  const [regionId, setRegionId] = useState(REGIONS[0]!.id);
  const [modelId, setModelId] = useState<ModelId>("gbt");
  const [horizon, setHorizon] = useState<number>(DEFAULT_HORIZON);

  const region = REGIONS.find((r) => r.id === regionId)!;
  const series = getSeries(regionId);
  const ev = evaluate(regionId, modelId);
  const fc = forecast(regionId, modelId, horizon, BASELINE_DRIVERS);

  // history (last 60 months) + forecast with the selected model's intervals
  const n = series.dates.length;
  const hist = series.dates.slice(-60).map((d, i) => ({
    date: d,
    actual: series.depth[n - 60 + i] ?? 0,
  }));
  const chart = [
    ...hist,
    ...fc.map((p) => ({
      date: p.date,
      actual: null as number | null,
      forecast: p.mean,
      lo: p.band[0],
      hi: p.band[1],
    })),
  ];

  // model comparison on this station (all four, actual evaluated metrics)
  const comparisons = useMemo(
    () => MODELS.map((m) => ({ ...m, metrics: evaluate(regionId, m.id).metrics })),
    [regionId],
  );

  // held-out one-step predictions from the evaluation
  const holdoutChart = ev.holdout.map((h) => ({
    date: h.date,
    actual: h.actual,
    predicted: h.oneStep,
    lo: h.band[0],
    hi: h.band[1],
  }));

  const m = ev.metrics;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-6">
      <PageHeader
        icon={Activity}
        title="Forecast Lab"
        subtitle="Train, evaluate and compare the four forecasting models on the simulated station series. All metrics are computed on held-out months of the demo dataset — not real-world validation."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={regionId} onValueChange={setRegionId}>
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REGIONS.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}, {r.state}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="One-step MAE"
          value={m.mae.toFixed(2)}
          unit="m"
          icon={Activity}
          hint="held-out test months"
        />
        <StatCard
          label="One-step RMSE"
          value={m.rmse.toFixed(2)}
          unit="m"
          icon={Activity}
          hint="held-out test months"
        />
        <StatCard
          label="90% coverage"
          value={`${Math.round(m.coverage * 100)}%`}
          icon={Activity}
          hint="conformal interval"
        />
        <StatCard
          label="24-mo recur. MAE"
          value={m.recMae.toFixed(2)}
          unit="m"
          icon={Activity}
          hint="recursive trajectory"
        />
        <StatCard
          label="24-mo recur. RMSE"
          value={m.recRmse.toFixed(2)}
          unit="m"
          icon={Activity}
          hint="recursive trajectory"
        />
        <StatCard label="Train months" value={ev.nTrain} icon={Activity} hint="of 204 total" />
      </div>

      <Section
        title="Forecast vs history"
        description={`${region.name}, ${region.state} — solid: observed (simulated); dashed: ${horizon}-month forecast with 90% prediction interval`}
        actions={
          <div className="flex items-center gap-3">
            <Select value={modelId} onValueChange={(v) => setModelId(v as ModelId)}>
              <SelectTrigger className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODELS.map((mm) => (
                  <SelectItem key={mm.id} value={mm.id}>
                    {mm.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="flex w-40 items-center gap-2">
              <Slider
                value={[horizon]}
                min={6}
                max={36}
                step={6}
                onValueChange={(v) => setHorizon(v[0] ?? 24)}
              />
              <span className="w-14 shrink-0 font-mono text-xs text-muted-foreground">
                {horizon} mo
              </span>
            </div>
          </div>
        }
      >
        <div className="rounded-xl border border-border/70 bg-card/70 p-3">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 9 }}
                  tickFormatter={(v: string) => v.slice(2)}
                  interval={11}
                />
                <YAxis tick={{ fontSize: 10 }} width={38} unit=" m" />
                <ReTooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: unknown, name: string) => [
                    v == null ? "—" : `${Number(v).toFixed(1)} m`,
                    name,
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area
                  dataKey="lo"
                  name="90% lower"
                  stroke="none"
                  fill={MODEL_COLORS[modelId]}
                  fillOpacity={0.12}
                  connectNulls
                />
                <Area
                  dataKey="hi"
                  name="90% upper"
                  stroke="none"
                  fill={MODEL_COLORS[modelId]}
                  fillOpacity={0.12}
                  connectNulls
                />
                <Area
                  dataKey="actual"
                  name="Observed (sim)"
                  stroke="var(--color-chart-1)"
                  strokeWidth={2}
                  fill="none"
                  connectNulls
                />
                <Area
                  dataKey="forecast"
                  name="Forecast"
                  stroke={MODEL_COLORS[modelId]}
                  strokeWidth={2}
                  strokeDasharray="5 3"
                  fill="none"
                  connectNulls
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Vertical divide: the left of the chart is history; everything after the last observed
            month is the model's recursive forecast driven by climatological rainfall and the recent
            extraction index.
          </p>
        </div>
      </Section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section
          title="Held-out test months"
          description="Actual vs one-step predicted level with the calibrated 90% interval"
        >
          <div className="rounded-xl border border-border/70 bg-card/70 p-3">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={holdoutChart} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 9 }}
                    tickFormatter={(v: string) => v.slice(2)}
                    interval={5}
                  />
                  <YAxis tick={{ fontSize: 10 }} width={38} unit=" m" />
                  <ReTooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: unknown, name: string) => [
                      v == null ? "—" : `${Number(v).toFixed(1)} m`,
                      name,
                    ]}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area
                    dataKey="lo"
                    name="90% lower"
                    stroke="none"
                    fill={MODEL_COLORS[modelId]}
                    fillOpacity={0.12}
                    connectNulls
                  />
                  <Area
                    dataKey="hi"
                    name="90% upper"
                    stroke="none"
                    fill={MODEL_COLORS[modelId]}
                    fillOpacity={0.12}
                    connectNulls
                  />
                  <Area
                    dataKey="actual"
                    name="Actual (sim)"
                    stroke="var(--color-chart-1)"
                    strokeWidth={2}
                    fill="none"
                  />
                  <Area
                    dataKey="predicted"
                    name="One-step predicted"
                    stroke={MODEL_COLORS[modelId]}
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    fill="none"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Section>

        <Section
          title="Model comparison"
          description="Same station, same split — every metric actually computed by evaluate()"
        >
          <div className="overflow-x-auto rounded-xl border border-border/70">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/70 bg-muted/40 text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Model</th>
                  <th className="px-3 py-2 text-right font-medium">MAE</th>
                  <th className="px-3 py-2 text-right font-medium">RMSE</th>
                  <th className="px-3 py-2 text-right font-medium">Cov 90%</th>
                  <th className="px-3 py-2 text-right font-medium">Rec MAE</th>
                </tr>
              </thead>
              <tbody>
                {comparisons.map((c) => (
                  <tr
                    key={c.id}
                    className={`border-b border-border/50 last:border-0 ${c.id === modelId ? "bg-primary/5" : ""}`}
                    onClick={() => setModelId(c.id)}
                  >
                    <td className="cursor-pointer px-3 py-2">
                      <span className="font-medium" style={{ color: MODEL_COLORS[c.id] }}>
                        ●
                      </span>{" "}
                      <span className="text-foreground">{c.name}</span>
                      <span className="ml-1.5 text-[10px] text-muted-foreground">{c.kind}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono">{c.metrics.mae.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono">{c.metrics.rmse.toFixed(2)}</td>
                    <td className="px-3 py-2 text-right font-mono">
                      {Math.round(c.metrics.coverage * 100)}%
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {c.metrics.recMae.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Reveal label="Model notes & feature importance">
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {MODELS.map((mm) => (
                <li key={mm.id}>
                  <span className="font-medium text-foreground">{mm.name}:</span> {mm.note}
                </li>
              ))}
            </ul>
            <div className="mt-3 space-y-1">
              <p className="text-xs font-medium text-foreground">
                Permutation importance (selected model, test months)
              </p>
              {ev.importance.map((imp) => (
                <div key={imp.group} className="flex items-center gap-2">
                  <span className="w-36 shrink-0 text-[11px] text-muted-foreground">
                    {imp.group}
                  </span>
                  <div className="h-1.5 flex-1 rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, imp.share * 100)}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-[10px]">
                    {Math.round(imp.share * 100)}%
                  </span>
                </div>
              ))}
            </div>
          </Reveal>
          <SimulatedNote>
            The "gradient boosting (XGBoost-style)" model is an in-app implementation inspired by
            gradient boosting — it is not the official XGBoost library. Metrics are on the simulated
            demo series only.
          </SimulatedNote>
        </Section>
      </div>
    </div>
  );
}
