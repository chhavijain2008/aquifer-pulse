// Shared selectors joining the demo dataset, models and risk engine for the UI.
// Everything here is computed from src/lib/aquifer — no hard-coded outputs.
import { REGIONS, getRegion, getSeries, type Region } from "./data";
import { forecast, evaluate, type Drivers, BASELINE_DRIVERS, type ModelId } from "./models";
import { assessRisk, levelFor, type RiskAssessment, type RiskLevel } from "./risk";

export const DEFAULT_MODEL: ModelId = "gbt";
export const DEFAULT_HORIZON = 24;

export interface StationSnapshot {
  region: Region;
  risk: RiskAssessment;
  extractionStage: number; // mean extraction / sustainable yield
  rain12Mm: number;
}

// NOTE: evaluates with the gradient-boosting model over 24 months; the heavy
// per-region model fits are cached inside evaluate(), so repeat calls are cheap.
export function snapshot(regionId: string, drivers: Drivers = BASELINE_DRIVERS): StationSnapshot {
  const region = getRegion(regionId);
  const risk = assessRisk(regionId, DEFAULT_MODEL, DEFAULT_HORIZON, drivers);
  const s = getSeries(regionId);
  return {
    region,
    risk,
    extractionStage: s.baseExt,
    rain12Mm: s.rainMm.slice(-12).reduce((a, b) => a + b, 0),
  };
}

export function allSnapshots(drivers: Drivers = BASELINE_DRIVERS): StationSnapshot[] {
  return REGIONS.map((r) => snapshot(r.id, drivers));
}

export function riskDistribution(drivers: Drivers = BASELINE_DRIVERS): Record<RiskLevel, number> {
  const out: Record<RiskLevel, number> = { Low: 0, Moderate: 0, High: 0, Critical: 0 };
  for (const snap of allSnapshots(drivers)) out[snap.risk.level]++;
  return out;
}

export function regionalRollup(drivers: Drivers = BASELINE_DRIVERS) {
  const byState = new Map<string, { state: string; stations: number; scoreSum: number }>();
  for (const snap of allSnapshots(drivers)) {
    const key = snap.region.state;
    const cur = byState.get(key) ?? { state: key, stations: 0, scoreSum: 0 };
    cur.stations++;
    cur.scoreSum += snap.risk.score;
    byState.set(key, cur);
  }
  return Array.from(byState.values())
    .map((v) => ({
      state: v.state,
      stations: v.stations,
      avgScore: Math.round((v.scoreSum / v.stations) * 10) / 10,
      worst: levelFor(v.scoreSum / v.stations),
    }))
    .sort((a, b) => b.avgScore - a.avgScore);
}

export const RISK_ORDER: readonly RiskLevel[] = ["Low", "Moderate", "High", "Critical"];

export const RISK_COLOR: Record<RiskLevel, string> = {
  Low: "oklch(0.72 0.14 145)",
  Moderate: "oklch(0.82 0.15 95)",
  High: "oklch(0.74 0.16 55)",
  Critical: "oklch(0.64 0.2 27)",
};

// ---------- map layers ----------
export type LayerId = "stress" | "forecast" | "depth" | "rain" | "pumping" | "priority";

export interface LayerDef {
  id: LayerId;
  label: string;
  description: string;
  unit: string;
  value: (snap: StationSnapshot) => number;
  // colour ramp stops: [t, color] with t in 0..1 normalised value
  stops: [number, string][];
  domain: [number, number];
  note: string;
}

const lerpColor = (a: string, b: string, t: number) =>
  `color-mix(in oklch, ${a} ${Math.round((1 - t) * 100)}%, ${b})`;

function ramp(stops: [number, string][], t: number): string {
  const v = Math.max(0, Math.min(1, t));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i]!;
    const [t1, c1] = stops[i + 1]!;
    if (v >= t0 && v <= t1) return lerpColor(c0, c1, (v - t0) / (t1 - t0 || 1));
  }
  return stops[stops.length - 1]?.[1] ?? "#888";
}

export const LAYERS: LayerDef[] = [
  {
    id: "stress",
    label: "Current stress",
    description: "Composite risk score of the latest observed month",
    unit: "score",
    value: (s) => s.risk.score,
    domain: [0, 100],
    stops: [
      [0, "oklch(0.72 0.14 145)"],
      [0.25, "oklch(0.82 0.15 95)"],
      [0.5, "oklch(0.74 0.16 55)"],
      [1, "oklch(0.64 0.2 27)"],
    ],
    note: "Project-generated composite risk score (simulated data)",
  },
  {
    id: "forecast",
    label: "Forecast stress",
    description: "Composite risk score of the 24-month forecast",
    unit: "score",
    value: (s) => s.risk.score,
    domain: [0, 100],
    stops: [
      [0, "oklch(0.72 0.14 145)"],
      [0.25, "oklch(0.82 0.15 95)"],
      [0.5, "oklch(0.74 0.16 55)"],
      [1, "oklch(0.64 0.2 27)"],
    ],
    note: "Same composite applied to the forecast trajectory (simulated)",
  },
  {
    id: "depth",
    label: "Groundwater depth",
    description: "Latest simulated water level, metres below ground",
    unit: "m bgl",
    value: (s) => s.risk.currentDepth,
    domain: [0, 60],
    stops: [
      [0, "oklch(0.62 0.11 220)"],
      [0.5, "oklch(0.78 0.1 200)"],
      [1, "oklch(0.6 0.14 60)"],
    ],
    note: "Station-level simulated depth; stations are shown as points, not district averages",
  },
  {
    id: "rain",
    label: "Rainfall deficit",
    description: "Last 12 months vs climatological normal",
    unit: "%",
    value: (s) => -s.risk.rainAnomaly * 100,
    domain: [-20, 20],
    stops: [
      [0, "oklch(0.62 0.11 220)"],
      [0.5, "oklch(0.78 0.1 200)"],
      [1, "oklch(0.6 0.16 55)"],
    ],
    note: "Positive = deficit. Station-level simulated indicator",
  },
  {
    id: "pumping",
    label: "Extraction intensity",
    description: "Recent pumping index relative to the demo network mean",
    unit: "index",
    value: (s) => s.extractionStage,
    domain: [0, 2.5],
    stops: [
      [0, "oklch(0.72 0.14 145)"],
      [0.5, "oklch(0.82 0.15 95)"],
      [1, "oklch(0.64 0.2 27)"],
    ],
    note: "Simulated pumping index, not an official extraction-stage classification",
  },
  {
    id: "priority",
    label: "Priority interventions",
    description: "Stations with Critical/High forecast stress, ranked by score",
    unit: "rank",
    value: (s) => s.risk.score,
    domain: [0, 100],
    stops: [
      [0, "oklch(0.72 0.14 145)"],
      [1, "oklch(0.64 0.2 27)"],
    ],
    note: "Derived from the project risk engine on simulated data",
  },
];

export function layerColor(layer: LayerDef, snap: StationSnapshot): string {
  const v = layer.value(snap);
  const [lo, hi] = layer.domain;
  const t = layer.id === "rain" ? (v + 20) / 40 : (v - lo) / (hi - lo);
  return ramp(layer.stops, t);
}

// ---------- forecast helpers ----------
export function history(regionId: string) {
  const s = getSeries(regionId);
  return s.dates.map((date, i) => ({
    date,
    depth: s.depth[i] ?? 0,
    rain: s.rainMm[i] ?? 0,
    draft: s.draft[i] ?? 0,
  }));
}

export function forecastWithHistory(regionId: string, modelId: ModelId, horizon: number, drivers: Drivers) {
  const fc = forecast(regionId, modelId, horizon, drivers);
  return fc.map((p) => ({
    date: p.date,
    depth: p.mean,
    lo: p.band[0],
    hi: p.band[1],
  }));
}

export { evaluate, forecast, assessRisk, levelFor };
