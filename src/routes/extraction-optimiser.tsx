import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  Droplets,
  RotateCcw,
  Scale,
  ShieldCheck,
  Users,
  Factory,
  Tractor,
  Info,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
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
  SimulatedNote,
  Reveal,
  tooltipStyle,
} from "@/components/shell/widgets";
import { REGIONS, SECTORS, SECTOR_LABEL } from "@/lib/aquifer/data";
import {
  compareStrategies,
  DEFAULT_SETTINGS,
  type OptimiserSettings,
  type StrategyResult,
} from "@/lib/aquifer/optimiser";
import {
  extractionBudget,
  scenarioDemand,
  BASELINE_SCENARIO,
  toDrivers,
  totalOf,
} from "@/lib/aquifer/scenario";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/extraction-optimiser")({
  component: ExtractionOptimiser,
});

const SECTOR_ICONS = { domestic: Users, agricultural: Tractor, industrial: Factory } as const;

function ExtractionOptimiser() {
  const [regionId, setRegionId] = useState(REGIONS[0]!.id);
  const [demandPct, setDemandPct] = useState(0);
  const [budgetPct, setBudgetPct] = useState(80);
  const [settings, setSettings] = useState<OptimiserSettings>({ ...DEFAULT_SETTINGS });

  const region = REGIONS.find((r) => r.id === regionId)!;
  const scenario = { ...BASELINE_SCENARIO, demandPct };
  const demand = useMemo(() => scenarioDemand(region, scenario), [region, scenario]);
  const budget = useMemo(
    () => extractionBudget(region, BASELINE_SCENARIO, budgetPct),
    [region, budgetPct],
  );
  const strategies = useMemo(
    () => compareStrategies(demand, budget, settings),
    [demand, budget, settings],
  );

  const optimised = strategies.find((s) => s.id === "optimised")!;
  const unrestricted = strategies.find((s) => s.id === "unrestricted")!;

  const chartData = SECTORS.map((s) => ({
    sector: SECTOR_LABEL[s],
    "Demand-only": Math.round(unrestricted.allocation[s]),
    Optimised: Math.round(optimised.allocation[s]),
    Unmet: Math.round(optimised.unmet[s]),
  }));

  const util = budget > 0 ? optimised.total / budget : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-6">
      <PageHeader
        icon={Droplets}
        title="Smart Extraction Optimiser"
        subtitle="Allocation of the scenario resource budget across domestic, agricultural and industrial demand. Domestic demand is guaranteed first, the fairness floor is respected, and the budget is never exceeded."
        actions={
          <Button variant="outline" size="sm" onClick={() => setSettings({ ...DEFAULT_SETTINGS })}>
            <RotateCcw className="size-3.5" /> Reset rules
          </Button>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        {/* controls */}
        <Section title="Inputs & constraints" description={`${region.name}, ${region.state}`}>
          <div className="space-y-5 rounded-xl border border-border/70 bg-card/70 p-4">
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

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">Demand change</span>
                <span className="font-mono text-xs text-primary">
                  {demandPct > 0 ? "+" : ""}
                  {demandPct}%
                </span>
              </div>
              <Slider
                value={[demandPct]}
                min={-30}
                max={80}
                step={5}
                onValueChange={(v) => setDemandPct(v[0] ?? 0)}
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">
                  Budget (share of demo yield)
                </span>
                <span className="font-mono text-xs text-primary">{budgetPct}%</span>
              </div>
              <Slider
                value={[budgetPct]}
                min={20}
                max={100}
                step={5}
                onValueChange={(v) => setBudgetPct(v[0] ?? 80)}
              />
              <p className="mt-1.5 text-[10px] text-muted-foreground">
                Annual budget: {Math.round(budget)} MCM (demo sustainable yield{" "}
                {region.sustainableYield} MCM × {budgetPct}%)
              </p>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">Domestic guarantee</span>
                <span className="font-mono text-xs text-primary">
                  {Math.round(settings.domesticGuarantee * 100)}%
                </span>
              </div>
              <Slider
                value={[settings.domesticGuarantee]}
                min={0.5}
                max={1}
                step={0.05}
                onValueChange={(v) => setSettings((s) => ({ ...s, domesticGuarantee: v[0] ?? 1 }))}
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">
                  Fairness floor (agri & industry)
                </span>
                <span className="font-mono text-xs text-primary">
                  {Math.round(settings.fairnessFloor * 100)}%
                </span>
              </div>
              <Slider
                value={[settings.fairnessFloor]}
                min={0}
                max={0.6}
                step={0.05}
                onValueChange={(v) => setSettings((s) => ({ ...s, fairnessFloor: v[0] ?? 0.3 }))}
              />
            </div>

            <div>
              <div className="mb-2 text-xs font-medium text-foreground">Second priority sector</div>
              <Select
                value={settings.secondPriority}
                onValueChange={(v) =>
                  setSettings((s) => ({
                    ...s,
                    secondPriority: v as OptimiserSettings["secondPriority"],
                  }))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="agricultural">Agricultural first after domestic</SelectItem>
                  <SelectItem value="industrial">Industrial first after domestic</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </Section>

        {/* results */}
        <Section
          title="Optimised allocation"
          description="Live output of the existing optimiser"
          className="xl:col-span-2"
        >
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard
              label="Budget"
              value={Math.round(budget)}
              unit="MCM"
              icon={Droplets}
              hint={`${budgetPct}% of demo yield`}
            />
            <StatCard
              label="Allocated"
              value={Math.round(optimised.total)}
              unit="MCM"
              icon={Scale}
              hint={`${Math.round(util * 100)}% of budget used`}
            />
            <StatCard
              label="Unmet demand"
              value={Math.round(optimised.totalUnmet)}
              unit="MCM"
              icon={Info}
              tone={optimised.totalUnmet > 0 ? "warn" : "good"}
              hint="after optimised allocation"
            />
            <StatCard
              label="Budget compliance"
              value={optimised.compliant ? "Pass" : "Fail"}
              icon={ShieldCheck}
              tone={optimised.compliant ? "good" : "danger"}
              hint={`overshoot ${Math.round(optimised.overshoot)} MCM`}
            />
          </div>

          <div className="mt-3 space-y-2">
            {SECTORS.map((s) => {
              const Icon = SECTOR_ICONS[s];
              const alloc = optimised.allocation[s];
              const dem = demand[s];
              const pct = dem > 0 ? Math.round((alloc / dem) * 100) : 100;
              return (
                <div key={s} className="rounded-lg border border-border/70 bg-card/70 p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-foreground">
                      <Icon className="size-3.5 text-muted-foreground" /> {SECTOR_LABEL[s]}
                    </span>
                    <span className="font-mono text-muted-foreground">
                      {Math.round(alloc)} / {Math.round(dem)} MCM · {pct}% met
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all ${pct >= 100 ? "bg-[--stress-low]" : pct >= 50 ? "bg-[--stress-moderate]" : "bg-[--stress-high]"}`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
            <div className="flex items-center justify-between rounded-lg border border-primary/25 bg-primary/5 p-3 text-xs">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Scale className="size-3.5" /> Fairness index (1 = equal satisfaction)
              </span>
              <span className="font-mono font-medium">{optimised.fairnessIndex.toFixed(3)}</span>
            </div>
          </div>
        </Section>
      </div>

      <Section
        title="Before & after: demand-only vs optimised"
        description="Unrestricted pumping vs the optimiser's recommendation (MCM)"
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl border border-border/70 bg-card/70 p-3">
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="sector" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <ReTooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: number) => [`${v} MCM`, ""]}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Demand-only" fill="var(--color-chart-4)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Optimised" fill="var(--color-chart-1)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border/70">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/70 bg-muted/40 text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Strategy</th>
                  {SECTORS.map((s) => (
                    <th key={s} className="px-3 py-2 text-right font-medium">
                      {SECTOR_LABEL[s]}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right font-medium">Total</th>
                  <th className="px-3 py-2 text-right font-medium">Compliant</th>
                </tr>
              </thead>
              <tbody>
                {strategies.map((st) => (
                  <StrategyRow key={st.id} st={st} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <Reveal label="Why the optimiser recommends this allocation">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Rule order: (1) domestic demand is guaranteed first, up to{" "}
            {Math.round(settings.domesticGuarantee * 100)}% of its scenario demand — essential
            drinking water is not traded off; (2) agriculture and industry each receive at least{" "}
            {Math.round(settings.fairnessFloor * 100)}% of their demand while budget remains, so no
            sector is cut to zero; (3) the remainder is filled in priority order (
            {SECTOR_LABEL[settings.secondPriority]} before the other). With linear benefits and
            per-sector caps this greedy fill is the exact optimum, and total allocation can never
            exceed the budget. Unmet demand of {Math.round(optimised.totalUnmet)} MCM falls on the
            lowest-priority sectors first.
          </p>
        </Reveal>
      </Section>

      <SimulatedNote>
        Demand, sustainable yield and budget figures are synthetic demo values. The optimiser
        enforces project rules on those numbers — it does not reflect any real allocation decision
        or official assessment.
      </SimulatedNote>
    </div>
  );
}

function StrategyRow({ st }: { st: StrategyResult }) {
  return (
    <tr className="border-b border-border/50 last:border-0">
      <td className="px-3 py-2">
        <span className="font-medium text-foreground">{st.name}</span>
        <span className="block text-[10px] text-muted-foreground">{st.description}</span>
      </td>
      {SECTORS.map((s) => (
        <td key={s} className="px-3 py-2 text-right font-mono">
          {Math.round(st.allocation[s])}
        </td>
      ))}
      <td className="px-3 py-2 text-right font-mono">{Math.round(st.total)}</td>
      <td className="px-3 py-2 text-right">
        {st.compliant ? (
          <span className="text-[--stress-low]">yes</span>
        ) : (
          <span className="text-[--stress-critical]">no (+{Math.round(st.overshoot)})</span>
        )}
      </td>
    </tr>
  );
}
