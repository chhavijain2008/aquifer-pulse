import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Waves, AlertTriangle, CloudRain, TrendingDown, ListFilter } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
  ZAxis,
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
import { allSnapshots, RISK_COLOR, type StationSnapshot } from "@/lib/aquifer/app-data";
import { RISK_BANDS, RISK_LEVELS, RISK_WEIGHTS, RISK_MODEL_NOTE } from "@/lib/aquifer/risk";
import { getSeries } from "@/lib/aquifer/data";

export const Route = createFileRoute("/stress-intelligence")({
  component: StressIntelligence,
});

function StressIntelligence() {
  const snaps = useMemo(() => allSnapshots(), []);
  const [filter, setFilter] = useState<string>("All");

  const filtered = filter === "All" ? snaps : snaps.filter((s) => s.risk.level === filter);

  const critical = snaps.filter((s) => s.risk.level === "Critical").length;
  const high = snaps.filter((s) => s.risk.level === "High").length;
  const moderate = snaps.filter((s) => s.risk.level === "Moderate").length;
  const low = snaps.filter((s) => s.risk.level === "Low").length;
  const deficits = snaps.filter((s) => s.risk.rainAnomaly < -0.05).length;

  const distData = RISK_LEVELS.map((lv) => ({
    level: lv,
    stations: snaps.filter((s) => s.risk.level === lv).length,
  }));

  // scatter: decline rate vs extraction pressure, size = depth
  const scatter = snaps.map((s) => ({
    x: Math.round((s.demandTotal / s.region.sustainableYield) * 100),
    y: Math.round(s.risk.trendPerYear * 100) / 100,
    z: s.risk.currentDepth,
    name: s.region.name,
    level: s.risk.level,
    score: s.risk.score,
  }));

  const priority = [...snaps]
    .filter((s) => s.risk.level === "Critical" || s.risk.level === "High")
    .sort((a, b) => b.risk.score - a.risk.score);

  // rainfall deficit analysis: worst anomalies
  const rainWorst = [...snaps]
    .sort((a, b) => a.risk.rainAnomaly - b.risk.rainAnomaly)
    .slice(0, 8)
    .map((s) => ({
      name: s.region.name,
      deficit: Math.round(-s.risk.rainAnomaly * 1000) / 10,
    }));

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 lg:p-6">
      <PageHeader
        icon={Waves}
        title="Stress Intelligence"
        subtitle="Project-generated stress classification across the network. The composite, its weights and its bands are AQUIFER PULSE's own — kept strictly separate from official CGWB assessments."
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Critical"
          value={critical}
          icon={AlertTriangle}
          tone="danger"
          hint={`score ≥ ${RISK_BANDS.Critical}`}
        />
        <StatCard
          label="High"
          value={high}
          icon={Waves}
          tone="warn"
          hint={`score ≥ ${RISK_BANDS.High}`}
        />
        <StatCard
          label="Moderate"
          value={moderate}
          icon={Waves}
          hint={`score ≥ ${RISK_BANDS.Moderate}`}
        />
        <StatCard label="Low" value={low} icon={Waves} tone="good" hint="below moderate band" />
        <StatCard
          label="Rain deficit >5%"
          value={deficits}
          icon={CloudRain}
          tone="warn"
          hint="last 12 months vs climatology"
        />
        <StatCard
          label="Declining"
          value={snaps.filter((s) => s.risk.trendPerYear > 0).length}
          icon={TrendingDown}
          hint="stations with rising depth"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section title="Risk distribution" description="Station count per project band">
          <div className="rounded-xl border border-border/70 bg-card/70 p-3">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={distData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="level" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <ReTooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: number) => [`${v} stations`, "count"]}
                  />
                  <Bar dataKey="stations" radius={[4, 4, 0, 0]}>
                    {distData.map((d) => (
                      <Cell key={d.level} fill={RISK_COLOR[d.level]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Section>

        <Section
          title="Extraction pressure vs decline"
          description="Each point is a station: demand/yield (%) vs 5-yr depth trend (m/yr); bubble size = depth"
        >
          <div className="rounded-xl border border-border/70 bg-card/70 p-3">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 4, right: 12, left: -8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="x" name="Demand/yield" unit="%" tick={{ fontSize: 10 }} />
                  <YAxis dataKey="y" name="Trend" unit=" m/yr" tick={{ fontSize: 10 }} width={52} />
                  <ZAxis dataKey="z" range={[20, 160]} />
                  <ReTooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: number, name: string) => [
                      name === "Trend" ? `${v} m/yr` : `${v}%`,
                      name,
                    ]}
                    labelFormatter={() => ""}
                    content={({ payload }) => {
                      const p = payload?.[0]?.payload as (typeof scatter)[number] | undefined;
                      if (!p) return null;
                      return (
                        <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs">
                          <div className="font-medium">{p.name}</div>
                          <div className="text-muted-foreground">
                            Demand/yield {p.x}% · trend {p.y} m/yr · {p.level} ({p.score})
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Scatter data={scatter} fillOpacity={0.75}>
                    {scatter.map((p) => (
                      <Cell key={p.name} fill={RISK_COLOR[p.level]} />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Section>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Section
          title="Rainfall deficit analysis"
          description="Worst 12-month anomalies vs climatology (simulated)"
        >
          <div className="rounded-xl border border-border/70 bg-card/70 p-3">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={rainWorst}
                  layout="vertical"
                  margin={{ left: 20, right: 12, top: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis type="number" tick={{ fontSize: 10 }} unit="%" />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={90} />
                  <ReTooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: number) => [`${v}%`, "deficit"]}
                  />
                  <Bar dataKey="deficit" fill="var(--color-chart-4)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </Section>

        <Section
          title="Priority regions"
          description="Critical and High stations ranked by composite score"
          actions={
            <div className="flex items-center gap-2">
              <ListFilter className="size-3.5 text-muted-foreground" />
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="rounded-md border border-input bg-background px-2 py-1 text-xs"
                aria-label="Filter by risk level"
              >
                <option value="All">All levels</option>
                {RISK_LEVELS.map((lv) => (
                  <option key={lv} value={lv}>
                    {lv}
                  </option>
                ))}
              </select>
            </div>
          }
        >
          <div className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-border/70 bg-card/70 p-2">
            {(filter === "All" ? priority : filtered).map((s) => (
              <StationRow key={s.region.id} snap={s} />
            ))}
            {filter !== "All" && filtered.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                No stations at this level.
              </p>
            ) : null}
          </div>
        </Section>
      </div>

      <Reveal label="Risk methodology & thresholds">
        <div className="space-y-2 text-xs leading-relaxed text-muted-foreground">
          <p>{RISK_MODEL_NOTE}</p>
          <p>
            Weights: extraction stage {RISK_WEIGHTS.stage}, decline urgency {RISK_WEIGHTS.urgency},
            depth buffer {RISK_WEIGHTS.buffer}, rainfall {RISK_WEIGHTS.rain}. Bands: Critical ≥{" "}
            {RISK_BANDS.Critical}, High ≥ {RISK_BANDS.High}, Moderate ≥ {RISK_BANDS.Moderate}.
          </p>
          <p>
            Why the calibration changed: the previous classification relied only on the probability
            of crossing a demo depth threshold, which saturates once a station is already beyond it
            — over half the network collapsed into one band. Extraction stage follows the logic of
            the standard CGWB stage-of-extraction methodology (demand vs available recharge),
            computed here entirely from simulated values.
          </p>
        </div>
      </Reveal>
      <SimulatedNote />
    </div>
  );
}

function StationRow({ snap }: { snap: StationSnapshot }) {
  const series = getSeries(snap.region.id);
  return (
    <div className="flex items-center justify-between gap-3 rounded-md px-2.5 py-2 text-xs">
      <div className="min-w-0">
        <div className="truncate font-medium text-foreground">
          {snap.region.name}, {snap.region.state}
        </div>
        <div className="text-[10px] text-muted-foreground">
          {series.baseExt > 1 ? "Extraction above demo yield" : "Within demo yield"} · trend{" "}
          {snap.risk.trendPerYear.toFixed(2)} m/yr
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="font-mono tabular-nums text-muted-foreground">{snap.risk.score}</span>
        <RiskBadge level={snap.risk.level} />
      </div>
    </div>
  );
}
