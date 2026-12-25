// Extraction allocation across sectors under an annual budget.
// Rule order: domestic guarantee first, then the fairness floor for the other
// sectors, then the remaining budget by priority. With linear benefits and box
// constraints this greedy fill is the exact optimum of the allocation problem.
import { SECTORS, type Sector } from "./data";

export type Allocation = Record<Sector, number>;

export interface OptimiserSettings {
  domesticGuarantee: number; // share of domestic demand reserved first, 0..1
  fairnessFloor: number; // minimum share of demand for agriculture and industry, 0..1
  secondPriority: "agricultural" | "industrial";
}

export const DEFAULT_SETTINGS: OptimiserSettings = {
  domesticGuarantee: 1,
  fairnessFloor: 0.3,
  secondPriority: "agricultural",
};

export interface StrategyResult {
  id: "optimised" | "proportional" | "unrestricted";
  name: string;
  description: string;
  allocation: Allocation;
  unmet: Allocation;
  total: number;
  totalUnmet: number;
  budget: number;
  compliant: boolean;
  overshoot: number;
  domesticSatisfaction: number;
  fairnessIndex: number; // Jain index over sector satisfaction ratios
}

const zero = (): Allocation => ({ domestic: 0, agricultural: 0, industrial: 0 });

function summarise(
  id: StrategyResult["id"],
  name: string,
  description: string,
  allocation: Allocation,
  demand: Allocation,
  budget: number,
): StrategyResult {
  const unmet = zero();
  let total = 0;
  let totalUnmet = 0;
  const ratios: number[] = [];
  for (const s of SECTORS) {
    unmet[s] = Math.max(0, demand[s] - allocation[s]);
    total += allocation[s];
    totalUnmet += unmet[s];
    ratios.push(demand[s] > 0 ? allocation[s] / demand[s] : 1);
  }
  const sum = ratios.reduce((a, b) => a + b, 0);
  const sumSq = ratios.reduce((a, b) => a + b * b, 0);
  return {
    id,
    name,
    description,
    allocation,
    unmet,
    total,
    totalUnmet,
    budget,
    compliant: total <= budget + 1e-6,
    overshoot: Math.max(0, total - budget),
    domesticSatisfaction: demand.domestic > 0 ? allocation.domestic / demand.domestic : 1,
    fairnessIndex: sumSq > 0 ? (sum * sum) / (ratios.length * sumSq) : 1,
  };
}

export function optimise(
  demand: Allocation,
  budget: number,
  settings: OptimiserSettings,
): StrategyResult {
  const alloc = zero();
  let left = Math.max(0, budget);
  const give = (s: Sector, amount: number) => {
    const x = Math.max(0, Math.min(amount, left, demand[s] - alloc[s]));
    alloc[s] += x;
    left -= x;
  };
  give("domestic", demand.domestic * settings.domesticGuarantee);
  const others: Sector[] =
    settings.secondPriority === "agricultural"
      ? ["agricultural", "industrial"]
      : ["industrial", "agricultural"];
  const floors = others.map((s) => demand[s] * settings.fairnessFloor);
  const floorSum = floors.reduce((a, b) => a + b, 0);
  const scale = floorSum > left && floorSum > 0 ? left / floorSum : 1;
  others.forEach((s, i) => give(s, (floors[i] ?? 0) * scale));
  give("domestic", demand.domestic);
  for (const s of others) give(s, demand[s]);
  return summarise(
    "optimised",
    "Aquifer Pulse optimiser",
    "Domestic first, fairness floor, then priority order",
    alloc,
    demand,
    budget,
  );
}

export function proportional(demand: Allocation, budget: number): StrategyResult {
  const totalDemand = SECTORS.reduce((a, s) => a + demand[s], 0);
  const share = totalDemand > 0 ? Math.min(1, budget / totalDemand) : 0;
  const alloc = zero();
  for (const s of SECTORS) alloc[s] = demand[s] * share;
  return summarise(
    "proportional",
    "Proportional cut",
    "Every sector reduced by the same percentage",
    alloc,
    demand,
    budget,
  );
}

export function unrestricted(demand: Allocation, budget: number): StrategyResult {
  return summarise(
    "unrestricted",
    "Unrestricted pumping",
    "All demand met regardless of the budget",
    { ...demand },
    demand,
    budget,
  );
}

export function compareStrategies(
  demand: Allocation,
  budget: number,
  settings: OptimiserSettings,
): StrategyResult[] {
  return [
    optimise(demand, budget, settings),
    proportional(demand, budget),
    unrestricted(demand, budget),
  ];
}
