// Recalibrated project risk model. This is NOT an official groundwater classification.
//
// Threshold audit (2026-12): the original `levelFor` classified a station Critical
// when the peak monthly probability of crossing its synthetic critical depth was
// >= 0.7. Because most demo stations have already crossed that depth (the generator's
// drift terms exceed the headroom it allots), the probability saturates at 1.0 and
// ~54% of stations landed in Critical with a near-empty High band. Depth alone cannot
// separate the network.
//
// The score is now a 0-100 composite of four absolute (non-percentile) indicators:
//
//   extraction stage (0-35 pts): mean annual demand / sustainable yield, in the
//       spirit of the standard CGWB stage-of-extraction methodology — 60% scores 0,
//       120% or more scores full. This deliberately measures extraction pressure,
//       not depth.
//   decline urgency (0-30 pts): 5-year level trend; full weight at 2 m/yr decline,
//       recovering stations score 0. An over-threshold but recovering station is
//       therefore High, not Critical.
//   depth buffer (0-20 pts): current simulated depth vs the demo critical depth;
//       full weight beyond the threshold, zero at half of it.
//   rainfall deficit (0-15 pts): 12-month anomaly vs climatology; full at -30%.
//
// Bands: Critical >= 70, High >= 50, Moderate >= 25, Low below. The composite,
// its weights and every band are project-generated for the demo dataset — not
// CGWB categories.

import { getRegion, getSeries, SECTORS } from "./data";
import { type Drivers, type ModelId, forecast } from "./models";

export type RiskLevel = "Low" | "Moderate" | "High" | "Critical";
export const RISK_LEVELS: readonly RiskLevel[] = ["Low", "Moderate", "High", "Critical"];

export const RISK_BANDS = { Critical: 70, High: 50, Moderate: 25 } as const;
export const RISK_WEIGHTS = { stage: 35, urgency: 30, buffer: 20, rain: 15 } as const;

export const RISK_MODEL_NOTE =
  "Composite of extraction stage (35 pts, demand vs sustainable yield), decline urgency (30), depth buffer vs the demo critical depth (20) and rainfall deficit (15). Project-generated for the simulated dataset — not an official CGWB classification.";

export function levelFor(prob: number): RiskLevel {
  if (prob >= RISK_BANDS.Critical) return "Critical";
  if (prob >= RISK_BANDS.High) return "High";
  if (prob >= RISK_BANDS.Moderate) return "Moderate";
  return "Low";
}

function normalCdf(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p =
    d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

export interface RiskAssessment {
  regionId: string;
  score: number; // 0-100 composite
  probability: number; // peak monthly chance of exceeding the threshold within the horizon
  level: RiskLevel;
  currentDepth: number;
  peakDepth: number;
  endDepth: number;
  criticalDepth: number;
  monthsToThreshold: number | null; // first month the central forecast crosses; 0 = already beyond
  trendPerYear: number; // last 5 years
  rainAnomaly: number; // last 12 months vs climatology
  components: { stage: number; urgency: number; buffer: number; rain: number };
}

export function assessRisk(
  regionId: string,
  modelId: ModelId,
  horizon: number,
  drivers: Drivers,
): RiskAssessment {
  const region = getRegion(regionId);
  const s = getSeries(regionId);
  const fc = forecast(regionId, modelId, horizon, drivers);
  const n = s.depth.length;
  const current = s.depth[n - 1] ?? 0;
  let prob = 0;
  let peak = 0;
  let months: number | null = current > region.criticalDepth ? 0 : null;
  fc.forEach((p, i) => {
    prob = Math.max(prob, 1 - normalCdf((region.criticalDepth - p.mean) / Math.max(p.sd, 1e-6)));
    peak = Math.max(peak, p.mean);
    if (months === null && p.mean > region.criticalDepth) months = i + 1;
  });

  const last12 = s.depth.slice(-12).reduce((a, b) => a + b, 0) / 12;
  const prev12 = s.depth.slice(-72, -60).reduce((a, b) => a + b, 0) / 12;
  const trendPerYear = (last12 - prev12) / 5;
  const rainAnomaly = s.rainNorm.slice(-12).reduce((a, b) => a + b, 0) / 12 - 1;

  // --- composite components, each clamped to its weight ---
  // extraction stage: 0 at 60% of sustainable yield, full weight at >= 120%
  const demandTotal = SECTORS.reduce((a, sec) => a + region.demand[sec], 0);
  const stage = Math.max(0, Math.min(1, (demandTotal / region.sustainableYield - 0.6) / 0.6));
  const stagePts = RISK_WEIGHTS.stage * stage;
  // decline urgency: full weight at 2 m/yr decline, recovering stations score 0
  const urgency = RISK_WEIGHTS.urgency * Math.max(0, Math.min(1, trendPerYear / 2));
  // depth buffer: 0 at half the critical depth, full weight beyond it
  const buffer =
    RISK_WEIGHTS.buffer *
    Math.max(0, Math.min(1, (current - 0.5 * region.criticalDepth) / (0.5 * region.criticalDepth)));
  // rain: full weight at a 30% deficit
  const rain = RISK_WEIGHTS.rain * Math.max(0, Math.min(1, -rainAnomaly / 0.3));
  const score = Math.round((stagePts + urgency + buffer + rain) * 10) / 10;

  return {
    regionId,
    score,
    probability: prob,
    level: levelFor(score),
    currentDepth: current,
    peakDepth: peak,
    endDepth: fc[fc.length - 1]?.mean ?? current,
    criticalDepth: region.criticalDepth,
    monthsToThreshold: months,
    trendPerYear,
    rainAnomaly,
    components: { stage: stagePts, urgency, buffer, rain },
  };
}

export interface Sensitivity {
  label: string;
  detail: string;
  deltaPeak: number; // metres change in peak forecast depth
}

// Local explanation: re-run the forecast with one driver changed at a time.
export function sensitivities(
  regionId: string,
  modelId: ModelId,
  horizon: number,
  drivers: Drivers,
): Sensitivity[] {
  const peakOf = (d: Drivers) =>
    Math.max(...forecast(regionId, modelId, horizon, d).map((p) => p.mean));
  const base = peakOf(drivers);
  return [
    {
      label: "Rainfall 20% lower",
      detail: "Each forecast month receives 20% less rain",
      deltaPeak: peakOf({ ...drivers, rainFactor: drivers.rainFactor * 0.8 }) - base,
    },
    {
      label: "Rainfall 20% higher",
      detail: "Each forecast month receives 20% more rain",
      deltaPeak: peakOf({ ...drivers, rainFactor: drivers.rainFactor * 1.2 }) - base,
    },
    {
      label: "Extraction 20% higher",
      detail: "Pumping rises by a fifth",
      deltaPeak: peakOf({ ...drivers, draftFactor: drivers.draftFactor * 1.2 }) - base,
    },
    {
      label: "Extraction 20% lower",
      detail: "Pumping falls by a fifth",
      deltaPeak: peakOf({ ...drivers, draftFactor: drivers.draftFactor * 0.8 }) - base,
    },
  ];
}
