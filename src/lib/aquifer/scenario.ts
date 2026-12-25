import { SECTORS, type Region } from "./data";
import type { Drivers } from "./models";
import type { Allocation } from "./optimiser";

export interface Scenario {
  rainPct: number; // change in rainfall, %
  demandPct: number; // change in water demand, %
  restrictionPct: number; // extraction restriction, %
}
export const BASELINE_SCENARIO: Scenario = { rainPct: 0, demandPct: 0, restrictionPct: 0 };

export const PRESETS: { id: string; name: string; description: string; scenario: Scenario }[] = [
  {
    id: "baseline",
    name: "Baseline",
    description: "Normal rainfall, current demand",
    scenario: BASELINE_SCENARIO,
  },
  {
    id: "drought",
    name: "Drought",
    description: "Rainfall 35% below normal",
    scenario: { rainPct: -35, demandPct: 10, restrictionPct: 0 },
  },
  {
    id: "surge",
    name: "Demand surge",
    description: "Water demand up 25%",
    scenario: { rainPct: 0, demandPct: 25, restrictionPct: 0 },
  },
  {
    id: "compound",
    name: "Drought + surge",
    description: "Dry year and rising demand",
    scenario: { rainPct: -35, demandPct: 25, restrictionPct: 0 },
  },
  {
    id: "restricted",
    name: "Restricted pumping",
    description: "20% extraction restriction",
    scenario: { rainPct: 0, demandPct: 0, restrictionPct: 20 },
  },
];

export interface Interventions {
  rwhAdoptionPct: number; // share of rooftop area fitted with harvesting
  rechargeStructures: number; // count of recharge structures
  structureYield: number; // MCM per structure per normal year (assumption)
  microIrrigationPct: number; // share of irrigated demand moved to micro-irrigation
  microIrrigationSaving: number; // % water saved on converted area (assumption)
}
export const NO_INTERVENTIONS: Interventions = {
  rwhAdoptionPct: 0,
  rechargeStructures: 0,
  structureYield: 0.05,
  microIrrigationPct: 0,
  microIrrigationSaving: 30,
};

export const RWH_RUNOFF = 0.8;
export const RWH_RECHARGE_SHARE = 0.6;

export interface InterventionImpact {
  id: string;
  name: string;
  volume: number | null; // MCM / year; null = no estimate possible
  assumptions: string[];
}

export function interventionImpacts(
  region: Region,
  scenario: Scenario,
  iv: Interventions,
): InterventionImpact[] {
  const rain = 1 + scenario.rainPct / 100;
  const rainM = (region.annualRainMm / 1000) * rain;
  return [
    {
      id: "rwh",
      name: "Rooftop rainwater harvesting",
      volume:
        region.rooftopKm2 * (iv.rwhAdoptionPct / 100) * rainM * RWH_RUNOFF * RWH_RECHARGE_SHARE,
      assumptions: [
        `Rooftop area ${region.rooftopKm2} km² (synthetic demo value)`,
        `Runoff coefficient ${RWH_RUNOFF}`,
        `${RWH_RECHARGE_SHARE * 100}% of harvested water reaches the aquifer`,
        `Annual rainfall ${Math.round(rainM * 1000)} mm under the active scenario`,
      ],
    },
    {
      id: "recharge",
      name: "Artificial recharge structures",
      volume: iv.rechargeStructures * iv.structureYield * rain,
      assumptions: [
        `${iv.structureYield.toFixed(2)} MCM recharged per structure in a normal year (your input)`,
        "Recharge scales linearly with scenario rainfall",
      ],
    },
    {
      id: "micro",
      name: "Demand reduction through micro-irrigation",
      volume:
        region.demand.agricultural *
        (1 + scenario.demandPct / 100) *
        (iv.microIrrigationPct / 100) *
        (iv.microIrrigationSaving / 100),
      assumptions: [
        `${iv.microIrrigationSaving}% less water on converted irrigation demand (your input)`,
        "Saved water is not pumped elsewhere",
      ],
    },
    {
      id: "crops",
      name: "Crop diversification",
      volume: null,
      assumptions: ["No estimate: crop-wise water use and cropping area are not in this dataset"],
    },
  ];
}

export function scenarioDemand(region: Region, scenario: Scenario): Allocation {
  const f = 1 + scenario.demandPct / 100;
  const out: Allocation = { domestic: 0, agricultural: 0, industrial: 0 };
  for (const s of SECTORS) out[s] = region.demand[s] * f;
  return out;
}

export function totalOf(a: Allocation): number {
  return SECTORS.reduce((sum, s) => sum + a[s], 0);
}

// Share of pumping offset by interventions, capped at 60%.
export function interventionRelief(region: Region, scenario: Scenario, iv: Interventions): number {
  const volume = interventionImpacts(region, scenario, iv).reduce((a, i) => a + (i.volume ?? 0), 0);
  const draft = totalOf(scenarioDemand(region, scenario)) * (1 - scenario.restrictionPct / 100);
  return draft > 0 ? Math.min(0.6, volume / draft) : 0;
}

export function toDrivers(
  region: Region,
  scenario: Scenario,
  iv: Interventions = NO_INTERVENTIONS,
): Drivers {
  return {
    rainFactor: 1 + scenario.rainPct / 100,
    draftFactor:
      (1 + scenario.demandPct / 100) *
      (1 - scenario.restrictionPct / 100) *
      (1 - interventionRelief(region, scenario, iv)),
  };
}

// Annual extraction budget: estimated recharge scaled with scenario rainfall.
export function extractionBudget(region: Region, scenario: Scenario, budgetPct: number): number {
  return region.sustainableYield * (1 + scenario.rainPct / 100) * (budgetPct / 100);
}

export function isBaseline(s: Scenario): boolean {
  return s.rainPct === 0 && s.demandPct === 0 && s.restrictionPct === 0;
}
