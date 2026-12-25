// Recalibrated project risk model. This is NOT an official groundwater classification.
//
// Threshold audit (2026-12): the original `levelFor` classified a station Critical
// when the peak monthly probability of crossing its synthetic critical depth was
// >= 0.7. Because most demo stations have already crossed that depth, the
// probability saturates at 1.0 and ~54% of stations landed in Critical, with a
// near-empty High band. The score is now a 0-100 composite so the bands separate:
//
//   threshold proximity (0-45 pts): where the central forecast peak ends up
//       relative to the critical depth and the forecast uncertainty
//   exceedance probability (0-30 pts): calibrated forecast chance of crossing
//   decline rate (0-15 pts): |5-year trend| relative to the critical depth
//   rainfall anomaly (0-10 pts): 12-month rainfall deficit vs climatology
//
// Bands are fixed in code and surfaced in the UI: Critical >= 70, High >= 50,
// Moderate >= 25, Low below. The composite, its weights and every band are
// project-generated for the demo dataset — not CGWB categories.

import { getRegion, getSeries } from "./data";
import { type Drivers, type ModelId, forecast } from "./models";

export type RiskLevel = "Low" | "Moderate" | "High" | "Critical";
export const RISK_LEVELS: readonly RiskLevel[] = ["Low", "Moderate", "High", "Critical"];

export const RISK_BANDS = { Critical: 70, High: 50, Moderate: 25 } as const;
export const RISK_WEIGHTS = { proximity: 45, probability: 30, decline: 15, rain: 10 } as const;

export const RISK_MODEL_NOTE =
  "Composite of threshold proximity (45), exceedance probability (30), decline rate (15) and rainfall anomaly (10). Project-generated for the simulated dataset — not an official CGWB classification.";

export function levelFor(prob: number): RiskLevel {
  if (prob >= RISK_BANDS.Critical) return "Critical";
  if (prob >= RISK_BANDS.High) return "High";
  if (prob >= RISK_BANDS.Moderate) return "Moderate";
  return "Low";
}

function normalCdf(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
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
  components: { proximity: number; probability: number; decline: number; rain: number };
}

export function assessRisk(regionId: string, modelId: ModelId, horizon: number, drivers: Drivers): RiskAssessment {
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
  // proximity: 0 pts at 45% of the critical depth, full weight at/ beyond it
  const proximity = (RISK_WEIGHTS.proximity * Math.max(0, Math.min(1, (peak - 0.45 * region.criticalDepth) / (0.55 * region.criticalDepth))));
  const probabilityPts = RISK_WEIGHTS.probability * prob;
  // decline: full weight at 5%/yr of the critical depth, negative trend scores 0
  const decline = RISK_WEIGHTS.decline * Math.max(0, Math.min(1, trendPerYear / (0.05 * region.criticalDepth)));
  // rain: full weight at a 30% deficit
  const rain = RISK_WEIGHTS.rain * Math.max(0, Math.min(1, -rainAnomaly / 0.3));
  const score = Math.round((proximity + probabilityPts + decline + rain) * 10) / 10;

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
    components: { proximity, probability: probabilityPts, decline, rain },
  };
}

export interface Sensitivity {
  label: string;
  detail: string;
  deltaPeak: number; // metres change in peak forecast depth
}

// Local explanation: re-run the forecast with one driver changed at a time.
export function sensitivities(regionId: string, modelId: ModelId, horizon: number, drivers: Drivers): Sensitivity[] {
  const peakOf = (d: Drivers) => Math.max(...forecast(regionId, modelId, horizon, d).map((p) => p.mean));
  const base = peakOf(drivers);
  return [
    { label: "Rainfall 20% lower", detail: "Each forecast month receives 20% less rain", deltaPeak: peakOf({ ...drivers, rainFactor: drivers.rainFactor * 0.8 }) - base },
    { label: "Rainfall 20% higher", detail: "Each forecast month receives 20% more rain", deltaPeak: peakOf({ ...drivers, rainFactor: drivers.rainFactor * 1.2 }) - base },
    { label: "Extraction 20% higher", detail: "Pumping rises by a fifth", deltaPeak: peakOf({ ...drivers, draftFactor: drivers.draftFactor * 1.2 }) - base },
    { label: "Extraction 20% lower", detail: "Pumping falls by a fifth", deltaPeak: peakOf({ ...drivers, draftFactor: drivers.draftFactor * 0.8 }) - base },
  ];
}
