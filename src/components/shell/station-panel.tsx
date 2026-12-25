// Detailed intelligence panel for a selected station.
// Combines region metadata, the risk engine, forecast models and history.
import { Droplets, CloudRain, Gauge, TrendingDown, CalendarClock, ShieldCheck } from "lucide-react";
import { getRegion, getSeries, SECTOR_LABEL, SECTORS } from "@/lib/aquifer/data";
import { forecast, evaluate, MODELS } from "@/lib/aquifer/models";
import { assessRisk, RISK_MODEL_NOTE } from "@/lib/aquifer/risk";
import { BASELINE_DRIVERS, DEFAULT_HORIZON, DEFAULT_MODEL, layerColor, LAYERS } from "@/lib/aquifer/app-data";
import { RiskBadge, SimulatedNote, Reveal } from "./widgets";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as ReTooltip, ResponsiveContainer, ReferenceLine } from "recharts";

export function StationPanel({ regionId }: { regionId: string }) {
  const region = getRegion(regionId);
  const series = getSeries(regionId);
  const risk = assessRisk(regionId, DEFAULT_MODEL, DEFAULT_HORIZON, BASELINE_DRIVERS);
  const fc = forecast(regionId, DEFAULT_MODEL, DEFAULT_HORIZON, BASELINE_DRIVERS);
  const evaln = evaluate(regionId, DEFAULT_MODEL);

  const last24 = series.dates.slice(-36).map((d, i) => ({
    date: d,
    depth: series.depth[series.dates.length - 36 + i] ?? 0,
  }));
  const chart = [
    ...last24,
    ...fc.map((p) => ({ date: p.date, depth: null as number | null, fc: p.mean, lo: p.band[0], hi: p.band[1] })),
  ];

  const stagePct = Math.round((series.baseExt * 100) / 1);
  const demandTotal = SECTORS.reduce((a, s) => a + region.demand[s], 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-lg font-bold text-foreground">{region.name}</h3>
          <p className="text-xs text-muted-foreground">
            {region.state} · {region.aquifer} · {region.lat.toFixed(2)}°N {region.lng.toFixed(2)}°E
          </p>
        </div>
        <RiskBadge level={risk.level} />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Metric icon={Droplets} label="Latest level" value={`${risk.currentDepth.toFixed(1)} m`} hint="below ground (simulated)" />
        <Metric icon={TrendingDown} label="5-yr trend" value={`${risk.trendPerYear >= 0 ? "+" : ""}${risk.trendPerYear.toFixed(2)} m/yr`} hint={risk.trendPerYear >= 0 ? "declining" : "recovering"} />
        <Metric icon={Gauge} label="Extraction index" value={`${series.baseExt.toFixed(2)}`} hint="vs demo network mean" />
        <Metric icon={CloudRain} label="Rain (12 mo)" value={`${Math.round(series.rainMm.slice(-12).reduce((a, b) => a + b, 0))} mm`} hint={`anomaly ${(risk.rainAnomaly * 100).toFixed(0)}%`} />
        <Metric icon={CalendarClock} label="Forecast 24 mo" value={`${(fc[fc.length - 1]?.mean ?? 0).toFixed(1)} m`} hint="central estimate" />
        <Metric icon={ShieldCheck} label="Threshold" value={`${region.criticalDepth} m`} hint={risk.monthsToThreshold === null ? "not crossed in horizon" : risk.monthsToThreshold === 0 ? "already beyond" : `cross in ~${risk.monthsToThreshold} mo`} />
      </div>

      <div className="rounded-lg border border-border/70 bg-card/60 p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            History + {DEFAULT_HORIZON}-month forecast ({MODELS.find((m) => m.id === DEFAULT_MODEL)?.name})
          </span>
        </div>
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
              <XAxis dataKey="date" tick={{ fontSize: 9 }} tickFormatter={(v: string) => v.slice(2)} interval={11} />
              <YAxis tick={{ fontSize: 10 }} width={44} unit=" m" />
              <ReTooltip
                contentStyle={{ background: "var(--color-popover)", border: "1px solid var(--color-border)", borderRadius: 8, fontSize: 12 }}
                formatter={(value: number | null, name: string) => [value == null ? "—" : `${value.toFixed(1)} m`, name]}
              />
              <ReferenceLine y={region.criticalDepth} stroke="var(--color-stress-critical)" strokeDasharray="4 4" label={{ value: "demo critical depth", fontSize: 9, fill: "var(--color-muted-foreground)" }} />
              <Area dataKey="lo" name="90% lower" stroke="none" fill="var(--color-primary)" fillOpacity={0.15} connectNulls={false} />
              <Area dataKey="hi" name="90% upper" stroke="none" fill="var(--color-primary)" fillOpacity={0.15} connectNulls={false} />
              <Area dataKey="depth" name="Observed (sim)" stroke="var(--color-chart-1)" strokeWidth={2} fill="none" connectNulls={false} />
              <Area dataKey="fc" name="Forecast" stroke="var(--color-chart-4)" strokeWidth={2} strokeDasharray="5 3" fill="none" connectNulls={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border border-border/70 bg-card/60 p-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Annual demand (simulated)</h4>
          <ul className="mt-2 space-y-1.5">
            {SECTORS.map((s) => (
              <li key={s} className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">{SECTOR_LABEL[s]}</span>
                <span className="font-mono">{region.demand[s]} MCM</span>
              </li>
            ))}
            <li className="flex items-center justify-between border-t border-border/60 pt-1.5 text-xs font-medium">
              <span>Total</span>
              <span className="font-mono">{demandTotal} MCM</span>
            </li>
          </ul>
          <p className="mt-2 text-[10px] text-muted-foreground">Demo sustainable yield: {region.sustainableYield} MCM/yr · extraction index ≈ {stagePct}%</p>
        </div>
        <div className="rounded-lg border border-border/70 bg-card/60 p-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Model skill at this station</h4>
          <ul className="mt-2 space-y-1.5 text-xs">
            <li className="flex justify-between"><span className="text-muted-foreground">One-step MAE</span><span className="font-mono">{evaln.metrics.mae.toFixed(2)} m</span></li>
            <li className="flex justify-between"><span className="text-muted-foreground">One-step RMSE</span><span className="font-mono">{evaln.metrics.rmse.toFixed(2)} m</span></li>
            <li className="flex justify-between"><span className="text-muted-foreground">90% interval coverage</span><span className="font-mono">{Math.round(evaln.metrics.coverage * 100)}%</span></li>
            <li className="flex justify-between"><span className="text-muted-foreground">Train months</span><span className="font-mono">{evaln.nTrain}</span></li>
          </ul>
          <p className="mt-2 text-[10px] text-muted-foreground">Held-out months of the simulated series.</p>
        </div>
      </div>

      <Reveal label="How is this stress classification calculated?">
        <p className="text-xs leading-relaxed text-muted-foreground">{RISK_MODEL_NOTE}</p>
      </Reveal>
      <SimulatedNote>
        Station measurements, thresholds and demand figures are generated for demonstration. The stress badge is AQUIFER PULSE's
        project-generated risk category, not an official CGWB classification.
      </SimulatedNote>
    </div>
  );
}

function Metric({ icon: Icon, label, value, hint }: { icon: typeof Droplets; label: string; value: string; hint: string }) {
  return (
    <div className="rounded-lg border border-border/70 bg-card/60 p-2.5">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        <Icon className="size-3" /> {label}
      </div>
      <div className="mt-1 font-display text-base font-semibold tabular-nums text-foreground">{value}</div>
      <div className="text-[10px] text-muted-foreground">{hint}</div>
    </div>
  );
}
