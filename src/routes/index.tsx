import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Droplets,
  Gauge,
  MapPin,
  Radio,
  RadioTower,
  TrendingDown,
  Waves,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  tooltipStyle,
} from "@/components/shell/widgets";
import { allSnapshots, regionalRollup, RISK_COLOR } from "@/lib/aquifer/app-data";
import { RISK_LEVELS } from "@/lib/aquifer/risk";
import { getSeries } from "@/lib/aquifer/data";

export const Route = createFileRoute("/")({
  component: CommandCentre,
});

function CommandCentre() {
  const snaps = useMemo(() => allSnapshots(), []);
  const rollup = useMemo(() => regionalRollup(), []);

  const total = snaps.length;
  const critical = snaps.filter((s) => s.risk.level === "Critical").length;
  const high = snaps.filter((s) => s.risk.level === "High").length;
  const avgDepth = snaps.reduce((a, s) => a + s.risk.currentDepth, 0) / total;
  const declining = snaps.filter((s) => s.risk.trendPerYear > 0.5).length;
  const overExtraction = snaps.filter((s) => s.demandTotal / s.region.sustainableYield > 1).length;
  const alerts = snaps
    .filter((s) => s.risk.level === "Critical" || s.risk.level === "High")
    .sort((a, b) => b.risk.score - a.risk.score)
    .slice(0, 5);

  const distData = RISK_LEVELS.map((lv) => ({
    level: lv,
    stations: snaps.filter((s) => s.risk.level === lv).length,
  }));

  // network-mean depth over the last 5 years, monthly
  const trendData = useMemo(() => {
    const n = getSeries(snaps[0]!.region.id).depth.length;
    const out: { date: string; depth: number }[] = [];
    for (let i = n - 60; i < n; i++) {
      let sum = 0;
      for (const s of snaps) {
        const series = getSeries(s.region.id);
        sum += series.depth[i] ?? 0;
      }
      out.push({
        date: getSeries(snaps[0]!.region.id).dates[i] ?? "",
        depth: Math.round((sum / snaps.length) * 100) / 100,
      });
    }
    return out;
  }, [snaps]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-6">
      <PageHeader
        icon={Radio}
        title="Command Centre"
        subtitle="Network-wide groundwater intelligence across 28 simulated monitoring stations on real Indian districts. Every value is generated demo data — not observed measurements."
      />

      {/* hero stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Stations"
          value={total}
          icon={RadioTower}
          hint="simulated monitoring network"
        />
        <StatCard
          label="Avg depth"
          value={avgDepth.toFixed(1)}
          unit="m bgl"
          icon={Droplets}
          hint="mean below-ground level"
        />
        <StatCard
          label="Critical"
          value={critical}
          icon={AlertTriangle}
          tone="danger"
          hint="project risk category"
        />
        <StatCard
          label="High stress"
          value={high}
          icon={Waves}
          tone="warn"
          hint="project risk category"
        />
        <StatCard
          label="Declining >0.5 m/yr"
          value={declining}
          icon={TrendingDown}
          tone="warn"
          hint="5-year simulated trend"
        />
        <StatCard
          label="Over-extracting"
          value={overExtraction}
          icon={Gauge}
          tone="danger"
          hint="demand > demo sustainable yield"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        {/* alerts */}
        <Section
          title="Forecast risk alerts"
          description="Highest composite risk from the 24-month forecast"
          className="xl:col-span-3"
        >
          <div className="space-y-2">
            {alerts.map((s) => (
              <Link
                key={s.region.id}
                to="/aquifer-intelligence"
                className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-card/70 p-3 transition-colors hover:border-primary/40"
              >
                <div className="flex items-center gap-3">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: RISK_COLOR[s.risk.level] }}
                  />
                  <div>
                    <div className="text-sm font-medium text-foreground">
                      {s.region.name}, {s.region.state}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Score {s.risk.score} ·{" "}
                      {s.risk.monthsToThreshold === 0
                        ? "already beyond demo threshold"
                        : `trend ${s.risk.trendPerYear.toFixed(2)} m/yr`}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <RiskBadge level={s.risk.level} />
                  <ArrowRight className="size-3.5 text-muted-foreground" />
                </div>
              </Link>
            ))}
          </div>
        </Section>

        {/* regional rollup */}
        <Section
          title="Regional risk distribution"
          description="Mean composite score by state"
          className="xl:col-span-2"
        >
          <div className="rounded-xl border border-border/70 bg-card/70 p-3">
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={rollup.slice(0, 9)}
                  layout="vertical"
                  margin={{ left: 70, right: 12, top: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <YAxis type="category" dataKey="state" tick={{ fontSize: 10 }} width={100} />
                  <ReTooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: number) => [`${v}`, "mean score"]}
                  />
                  <Bar dataKey="avgScore" radius={[0, 4, 4, 0]}>
                    {rollup.slice(0, 9).map((r) => (
                      <Cell
                        key={r.state}
                        fill={
                          r.avgScore >= 70
                            ? RISK_COLOR.Critical
                            : r.avgScore >= 50
                              ? RISK_COLOR.High
                              : r.avgScore >= 25
                                ? RISK_COLOR.Moderate
                                : RISK_COLOR.Low
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Section>
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        {/* network trend */}
        <Section
          title="Network depth trend"
          description="Mean simulated depth across all stations, last 5 years"
          className="xl:col-span-3"
        >
          <div className="rounded-xl border border-border/70 bg-card/70 p-3">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 4, right: 8, left: -14, bottom: 0 }}>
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
                    formatter={(v: number) => [`${v.toFixed(1)} m`, "network mean"]}
                  />
                  <Area
                    dataKey="depth"
                    stroke="var(--color-chart-1)"
                    strokeWidth={2}
                    fill="var(--color-chart-1)"
                    fillOpacity={0.15}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Section>

        {/* risk distribution */}
        <Section
          title="Risk categories"
          description="Project-generated composite, 28 stations"
          className="xl:col-span-2"
        >
          <div className="grid grid-cols-2 gap-2">
            {distData.map((d) => (
              <div key={d.level} className="rounded-lg border border-border/70 bg-card/70 p-3">
                <div className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-sm"
                    style={{ background: RISK_COLOR[d.level] }}
                  />
                  <span className="text-xs font-medium text-foreground">{d.level}</span>
                </div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums">
                  {d.stations}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {Math.round((d.stations / total) * 100)}% of network
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-3">
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Extraction indicators: {overExtraction} of {total} stations show simulated annual
              demand above their demo sustainable yield. These are project calculations — not
              official Central Ground Water Board assessments.
            </p>
          </div>
        </Section>
      </div>

      <SimulatedNote />
    </div>
  );
}
