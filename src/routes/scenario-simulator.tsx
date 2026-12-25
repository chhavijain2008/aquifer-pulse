import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CloudRain, Info, RotateCcw, SlidersHorizontal, Waves } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  PageHeader,
  StatCard,
  Section,
  RiskBadge,
  SimulatedNote,
  Reveal,
  tooltipStyle,
} from "@/components/shell/widgets";
import { REGIONS, SECTOR_LABEL, SECTORS, type Sector } from "@/lib/aquifer/data";
import { forecast } from "@/lib/aquifer/models";
import {
  BASELINE_SCENARIO,
  PRESETS,
  scenarioDemand,
  extractionBudget,
  toDrivers,
  totalOf,
  interventionImpacts,
  NO_INTERVENTIONS,
  type Scenario,
} from "@/lib/aquifer/scenario";
import { assessRisk, levelFor } from "@/lib/aquifer/risk";
import { DEFAULT_MODEL } from "@/lib/aquifer/app-data";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/scenario-simulator")({
  component: ScenarioSimulator,
});

const PRESET_MAP = new Map(PRESETS.map((p) => [p.id, p]));

function ScenarioSimulator() {
  const [regionId, setRegionId] = useState(REGIONS[0]!.id);
  const [scenario, setScenario] = useState<Scenario>({ ...BASELINE_SCENARIO });
  const [activePreset, setActivePreset] = useState<string>("baseline");

  const region = REGIONS.find((r) => r.id === regionId)!;
  const drivers = useMemo(() => toDrivers(region, scenario), [region, scenario]);
  const demand = useMemo(() => scenarioDemand(region, scenario), [region, scenario]);
  const budgetPct = 80;
  const budget = useMemo(() => extractionBudget(region, scenario, budgetPct), [region, scenario]);

  const baseRisk = useMemo(
    () => assessRisk(regionId, DEFAULT_MODEL, 24, { rainFactor: 1, draftFactor: 1 }),
    [regionId],
  );
  const simRisk = useMemo(
    () => assessRisk(regionId, DEFAULT_MODEL, 24, drivers),
    [regionId, drivers],
  );

  const baseFc = useMemo(
    () => forecast(regionId, DEFAULT_MODEL, 24, { rainFactor: 1, draftFactor: 1 }),
    [regionId],
  );
  const simFc = useMemo(() => forecast(regionId, DEFAULT_MODEL, 24, drivers), [regionId, drivers]);

  const chart = baseFc.map((p, i) => ({
    date: p.date,
    baseline: p.mean,
    simulated: simFc[i]?.mean ?? 0,
    simLo: simFc[i]?.band[0] ?? 0,
    simHi: simFc[i]?.band[1] ?? 0,
  }));

  const demandData = SECTORS.map((s) => ({
    sector: SECTOR_LABEL[s],
    demand: Math.round(demand[s]),
    budget: Math.round(Math.min(demand[s], (budget * demand[s]) / Math.max(totalOf(demand), 1))),
  }));

  const impacts = interventionImpacts(region, scenario, NO_INTERVENTIONS);

  const applyPreset = (id: string) => {
    const p = PRESET_MAP.get(id);
    if (!p) return;
    setScenario({ ...p.scenario });
    setActivePreset(id);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-6">
      <PageHeader
        icon={SlidersHorizontal}
        title="What-if Scenario Simulator"
        subtitle="A scenario-based decision simulator for the demo dataset — not a physically complete aquifer digital twin. All outputs are recomputed live from the existing forecast and risk engines."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setScenario({ ...BASELINE_SCENARIO });
              setActivePreset("baseline");
            }}
          >
            <RotateCcw className="size-3.5" /> Reset
          </Button>
        }
      />

      {/* presets */}
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            onClick={() => applyPreset(p.id)}
            className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
              activePreset === p.id
                ? "border-primary/50 bg-primary/10 text-foreground"
                : "border-border/70 bg-card/70 text-muted-foreground hover:border-primary/30 hover:text-foreground"
            }`}
          >
            <span className="block font-medium">{p.name}</span>
            <span className="block text-[10px]">{p.description}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {/* controls */}
        <Section title="Scenario parameters" description={`${region.name}, ${region.state}`}>
          <div className="space-y-5 rounded-xl border border-border/70 bg-card/70 p-4">
            <div>
              <Select value={regionId} onValueChange={setRegionId}>
                <SelectTrigger className="w-full">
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
            <ParamSlider
              icon={CloudRain}
              label="Rainfall change"
              value={scenario.rainPct}
              min={-60}
              max={30}
              onChange={(v) => {
                setScenario((s) => ({ ...s, rainPct: v }));
                setActivePreset("custom");
              }}
              format={(v) => `${v > 0 ? "+" : ""}${v}%`}
            />
            <ParamSlider
              icon={Waves}
              label="Water demand change"
              value={scenario.demandPct}
              min={-30}
              max={80}
              onChange={(v) => {
                setScenario((s) => ({ ...s, demandPct: v }));
                setActivePreset("custom");
              }}
              format={(v) => `${v > 0 ? "+" : ""}${v}%`}
            />
            <ParamSlider
              icon={SlidersHorizontal}
              label="Extraction restriction"
              value={scenario.restrictionPct}
              min={0}
              max={60}
              onChange={(v) => {
                setScenario((s) => ({ ...s, restrictionPct: v }));
                setActivePreset("custom");
              }}
              format={(v) => `${v}%`}
            />
            <div className="grid grid-cols-2 gap-2 border-t border-border/60 pt-3 text-xs">
              <div>
                <div className="text-muted-foreground">Extraction budget (80% of demo yield)</div>
                <div className="font-mono text-sm text-foreground">{Math.round(budget)} MCM/yr</div>
              </div>
              <div>
                <div className="text-muted-foreground">Scenario demand</div>
                <div className="font-mono text-sm text-foreground">
                  {Math.round(totalOf(demand))} MCM/yr
                </div>
              </div>
            </div>
          </div>
        </Section>

        {/* impact stats */}
        <Section
          title="Simulated impact"
          description="Baseline vs scenario, same station and model"
          className="xl:col-span-2"
        >
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard
              label="Risk score"
              value={simRisk.score}
              icon={Waves}
              tone={
                simRisk.score >= 70
                  ? "danger"
                  : simRisk.score >= 50
                    ? "warn"
                    : simRisk.score >= 25
                      ? "default"
                      : "good"
              }
              hint={`baseline ${baseRisk.score}`}
            />
            <div className="rounded-xl border border-border/70 bg-card/80 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  Risk category
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <RiskBadge level={baseRisk.level} />
                <span className="text-muted-foreground">→</span>
                <RiskBadge level={simRisk.level} />
              </div>
              <p className="mt-1.5 text-[11px] text-muted-foreground">Change under scenario</p>
            </div>
            <StatCard
              label="Forecast 24-mo"
              value={(simFc[simFc.length - 1]?.mean ?? 0).toFixed(1)}
              unit="m"
              icon={Waves}
              hint={`baseline ${(baseFc[baseFc.length - 1]?.mean ?? 0).toFixed(1)} m`}
            />
            <StatCard
              label="Budget balance"
              value={`${Math.round(totalOf(demand) - budget)}`}
              unit="MCM"
              icon={Info}
              tone={totalOf(demand) > budget ? "danger" : "good"}
              hint={totalOf(demand) > budget ? "demand exceeds budget" : "demand within budget"}
            />
          </div>

          <div className="mt-3 rounded-xl border border-border/70 bg-card/70 p-3">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Baseline vs simulated groundwater level (24 months)
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chart} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 9 }}
                    tickFormatter={(v: string) => v.slice(2)}
                    interval={3}
                  />
                  <YAxis tick={{ fontSize: 10 }} width={38} unit=" m" />
                  <ReTooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: unknown, name: string) => [`${Number(v).toFixed(1)} m`, name]}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area
                    dataKey="simLo"
                    name="Scenario 90% lower"
                    stroke="none"
                    fill="var(--color-chart-4)"
                    fillOpacity={0.08}
                    connectNulls
                  />
                  <Area
                    dataKey="simHi"
                    name="Scenario 90% upper"
                    stroke="none"
                    fill="var(--color-chart-4)"
                    fillOpacity={0.08}
                    connectNulls
                  />
                  <Area
                    dataKey="baseline"
                    name="Baseline"
                    stroke="var(--color-chart-1)"
                    strokeWidth={2}
                    fill="none"
                  />
                  <Area
                    dataKey="simulated"
                    name="Scenario"
                    stroke="var(--color-chart-4)"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    fill="none"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Section>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section
          title="Sector-wise demand"
          description="Scenario demand vs proportional budget share (MCM/yr)"
        >
          <div className="rounded-xl border border-border/70 bg-card/70 p-3">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={demandData} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="sector" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <ReTooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: number) => [`${v} MCM`, ""]}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="demand"
                    name="Scenario demand"
                    fill="var(--color-chart-1)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="budget"
                    name="Budget share"
                    fill="var(--color-chart-2)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Section>

        <Section
          title="Risk classification change"
          description="How each sector of the scenario drives the composite"
        >
          <div className="rounded-xl border border-border/70 bg-card/70 p-4 text-xs">
            <ul className="space-y-2">
              <li className="flex justify-between border-b border-border/50 pb-2">
                <span className="text-muted-foreground">Rainfall factor</span>
                <span className="font-mono">{drivers.rainFactor.toFixed(2)}× climatology</span>
              </li>
              <li className="flex justify-between border-b border-border/50 pb-2">
                <span className="text-muted-foreground">Extraction factor</span>
                <span className="font-mono">{drivers.draftFactor.toFixed(2)}× recent pumping</span>
              </li>
              <li className="flex justify-between border-b border-border/50 pb-2">
                <span className="text-muted-foreground">Baseline category</span>
                <RiskBadge level={baseRisk.level} />
              </li>
              <li className="flex justify-between">
                <span className="text-muted-foreground">Scenario category</span>
                <RiskBadge level={simRisk.level} />
              </li>
            </ul>
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
              Levels: {levelFor(simRisk.score)} at score {simRisk.score}. Restrictions cut pumping;
              demand change scales all sectors; rainfall change scales recharge. Interventions
              (Screen 6 detail) can offset part of the pumping.
            </p>
          </div>
        </Section>
      </div>

      <Reveal label="Assumptions & limits of this simulator">
        <div className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
          <p>
            • Forecasts use climatological rainfall and the recent extraction index, scaled by the
            scenario factors.
          </p>
          <p>
            • The extraction budget is 80% of the station's demo sustainable yield, scaled by
            scenario rainfall.
          </p>
          <p>
            • Intervention estimates (none applied here) use static assumptions: see the optimiser
            screen.
          </p>
          <p>
            • This is a decision-support scenario tool on simulated data, not a physically complete
            aquifer model.
          </p>
        </div>
      </Reveal>
      <SimulatedNote />
    </div>
  );
}

function ParamSlider({
  icon: Icon,
  label,
  value,
  min,
  max,
  onChange,
  format,
}: {
  icon: typeof CloudRain;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  format: (v: number) => string;
}) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          <Icon className="size-3.5 text-muted-foreground" /> {label}
        </span>
        <span className="font-mono text-xs text-primary">{format(value)}</span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={5}
        onValueChange={(v) => onChange(v[0] ?? value)}
      />
    </div>
  );
}
