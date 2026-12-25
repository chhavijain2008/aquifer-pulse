// Project-generated stress score. This is NOT an official groundwater classification.
import { getRegion, getSeries } from "./data";
import { type Drivers, type ModelId, forecast } from "./models";

export type RiskLevel = "Low" | "Moderate" | "High" | "Critical";
export const RISK_LEVELS: readonly RiskLevel[] = ["Low", "Moderate", "High", "Critical"];

export function levelFor(prob: number): RiskLevel {
  if (prob >= 0.7) return "Critical";
  if (prob >= 0.4) return "High";
  if (prob >= 0.15) return "Moderate";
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
  probability: number; // peak monthly chance of exceeding the threshold within the horizon
  level: RiskLevel;
  currentDepth: number;
  peakDepth: number;
  endDepth: number;
  criticalDepth: number;
  monthsToThreshold: number | null; // first month the central forecast crosses; 0 = already beyond
  trendPerYear: number; // last 5 years
  rainAnomaly: number; // last 12 months vs climatology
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
  const rain12 = s.rainNorm.slice(-12).reduce((a, b) => a + b, 0) / 12;
  return {
    regionId,
    probability: prob,
    level: levelFor(prob),
    currentDepth: current,
    peakDepth: peak,
    endDepth: fc[fc.length - 1]?.mean ?? current,
    criticalDepth: region.criticalDepth,
    monthsToThreshold: months,
    trendPerYear: (last12 - prev12) / 5,
    rainAnomaly: rain12 - 1,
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
