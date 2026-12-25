// Forecasting models, trained in the browser on the demo series.
// Every metric returned here is computed from held-out months; nothing is hard-coded.
import { N_MONTHS, PUMP, getSeries, monthLabel, mulberry32 } from "./data";

export type ModelId = "seasonal" | "ridge" | "rf" | "gbt";

export interface ModelInfo {
  id: ModelId;
  name: string;
  kind: "Baseline" | "Advanced";
  note: string;
}

export const MODELS: ModelInfo[] = [
  {
    id: "seasonal",
    name: "Seasonal naive",
    kind: "Baseline",
    note: "Repeats the change seen in the same month last year. Ignores rainfall and extraction.",
  },
  {
    id: "ridge",
    name: "Ridge regression",
    kind: "Baseline",
    note: "Linear model on rainfall, extraction and lagged levels.",
  },
  {
    id: "rf",
    name: "Random Forest",
    kind: "Advanced",
    note: "30 bagged regression trees, depth 6, 3 features per split.",
  },
  {
    id: "gbt",
    name: "Gradient boosting (XGBoost-style)",
    kind: "Advanced",
    note: "80 boosted trees, depth 3, learning rate 0.1, 80% row subsampling. In-app implementation, not the XGBoost library.",
  },
];

export const modelName = (id: ModelId) => MODELS.find((m) => m.id === id)?.name ?? id;

export const FEATURES = [
  { key: "rain_t", group: "Rainfall" },
  { key: "rain_t1", group: "Rainfall" },
  { key: "rain_3m", group: "Rainfall" },
  { key: "draft_t", group: "Extraction pressure" },
  { key: "month_sin", group: "Season" },
  { key: "month_cos", group: "Season" },
  { key: "level_t1", group: "Current water level" },
  { key: "delta_t1", group: "Recent level change" },
  { key: "delta_t12", group: "Recent level change" },
] as const;
const IDX_DELTA12 = 8;
const FIRST_T = 13;
export const N_TEST = 24;
export const N_CAL = 24;
export const INTERVAL_LEVEL = 0.9;

const at = (a: readonly number[], i: number) => a[i] ?? 0;

function features(
  depth: readonly number[],
  rain: readonly number[],
  draft: readonly number[],
  t: number,
): number[] {
  const m = t % 12;
  return [
    at(rain, t),
    at(rain, t - 1),
    at(rain, t - 1) + at(rain, t - 2) + at(rain, t - 3),
    at(draft, t),
    Math.sin((2 * Math.PI * m) / 12),
    Math.cos((2 * Math.PI * m) / 12),
    at(depth, t - 1),
    at(depth, t - 1) - at(depth, t - 2),
    at(depth, t - 12) - at(depth, t - 13),
  ];
}

interface Predictor {
  predict(x: readonly number[]): number;
}

// ---------- regression tree ----------
interface TreeNode {
  feature: number;
  threshold: number;
  value: number;
  left: TreeNode | null;
  right: TreeNode | null;
}
interface TreeOpts {
  maxDepth: number;
  minLeaf: number;
  mtry: number;
}

function fitTree(
  X: number[][],
  y: number[],
  idx: number[],
  opts: TreeOpts,
  rng: () => number,
  depth = 0,
): TreeNode {
  const n = idx.length;
  let sum = 0;
  for (const i of idx) sum += at(y, i);
  const node: TreeNode = {
    feature: -1,
    threshold: 0,
    value: n > 0 ? sum / n : 0,
    left: null,
    right: null,
  };
  if (depth >= opts.maxDepth || n < 2 * opts.minLeaf) return node;
  const p = X[0]?.length ?? 0;
  const feats: number[] = [];
  for (let f = 0; f < p; f++) feats.push(f);
  if (opts.mtry < p) {
    for (let i = p - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = at(feats, i);
      feats[i] = at(feats, j);
      feats[j] = tmp;
    }
    feats.length = opts.mtry;
  }
  const base = (sum * sum) / n;
  let bestGain = 1e-10;
  let bestF = -1;
  let bestThr = 0;
  for (const f of feats) {
    const sorted = idx.slice().sort((a, b) => at(X[a] ?? [], f) - at(X[b] ?? [], f));
    let sl = 0;
    for (let k = 1; k < n; k++) {
      const prev = at(sorted, k - 1);
      sl += at(y, prev);
      if (k < opts.minLeaf || n - k < opts.minLeaf) continue;
      const xa = at(X[prev] ?? [], f);
      const xb = at(X[at(sorted, k)] ?? [], f);
      if (xa === xb) continue;
      const gain = (sl * sl) / k + ((sum - sl) * (sum - sl)) / (n - k) - base;
      if (gain > bestGain) {
        bestGain = gain;
        bestF = f;
        bestThr = (xa + xb) / 2;
      }
    }
  }
  if (bestF < 0) return node;
  const li: number[] = [];
  const ri: number[] = [];
  for (const i of idx) (at(X[i] ?? [], bestF) <= bestThr ? li : ri).push(i);
  node.feature = bestF;
  node.threshold = bestThr;
  node.left = fitTree(X, y, li, opts, rng, depth + 1);
  node.right = fitTree(X, y, ri, opts, rng, depth + 1);
  return node;
}

function predictTree(node: TreeNode, x: readonly number[]): number {
  let cur = node;
  while (cur.left && cur.right) cur = at(x, cur.feature) <= cur.threshold ? cur.left : cur.right;
  return cur.value;
}

// ---------- model fitting ----------
function fitRidge(X: number[][], y: number[], lambda = 1): Predictor {
  const n = X.length;
  const p = X[0]?.length ?? 0;
  const mean = new Array<number>(p).fill(0);
  const sd = new Array<number>(p).fill(0);
  for (const row of X) for (let j = 0; j < p; j++) mean[j] = at(mean, j) + at(row, j) / n;
  for (const row of X)
    for (let j = 0; j < p; j++) sd[j] = at(sd, j) + (at(row, j) - at(mean, j)) ** 2 / n;
  for (let j = 0; j < p; j++) sd[j] = Math.sqrt(at(sd, j)) || 1;
  const yMean = y.reduce((a, b) => a + b, 0) / n;
  const A: number[][] = [];
  for (let j = 0; j < p; j++) A.push(new Array<number>(p + 1).fill(0));
  for (let i = 0; i < n; i++) {
    const row = X[i] ?? [];
    const z = row.map((v, j) => (v - at(mean, j)) / at(sd, j));
    for (let j = 0; j < p; j++) {
      const Aj = A[j] ?? [];
      for (let k = 0; k < p; k++) Aj[k] = at(Aj, k) + at(z, j) * at(z, k);
      Aj[p] = at(Aj, p) + at(z, j) * (at(y, i) - yMean);
    }
  }
  for (let j = 0; j < p; j++) {
    const Aj = A[j] ?? [];
    Aj[j] = at(Aj, j) + lambda;
  }
  for (let col = 0; col < p; col++) {
    let piv = col;
    for (let r = col + 1; r < p; r++)
      if (Math.abs(at(A[r] ?? [], col)) > Math.abs(at(A[piv] ?? [], col))) piv = r;
    const tmp = A[col] ?? [];
    A[col] = A[piv] ?? [];
    A[piv] = tmp;
    const pr = A[col] ?? [];
    const d = at(pr, col) || 1e-12;
    for (let r = 0; r < p; r++) {
      if (r === col) continue;
      const row = A[r] ?? [];
      const factor = at(row, col) / d;
      for (let k = col; k <= p; k++) row[k] = at(row, k) - factor * at(pr, k);
    }
  }
  const w = A.map((row, j) => at(row, p) / (at(row, j) || 1e-12));
  return {
    predict: (x) => {
      let out = yMean;
      for (let j = 0; j < p; j++) out += (at(w, j) * (at(x, j) - at(mean, j))) / at(sd, j);
      return out;
    },
  };
}

function fitForest(X: number[][], y: number[], seed: number): Predictor {
  const rng = mulberry32(seed);
  const n = X.length;
  const trees: TreeNode[] = [];
  for (let b = 0; b < 30; b++) {
    const idx: number[] = [];
    for (let i = 0; i < n; i++) idx.push(Math.floor(rng() * n));
    trees.push(fitTree(X, y, idx, { maxDepth: 6, minLeaf: 3, mtry: 3 }, rng));
  }
  return { predict: (x) => trees.reduce((s, t) => s + predictTree(t, x), 0) / trees.length };
}

function fitBoosting(X: number[][], y: number[], seed: number): Predictor {
  const rng = mulberry32(seed);
  const n = X.length;
  const lr = 0.1;
  const init = y.reduce((a, b) => a + b, 0) / n;
  const pred = new Array<number>(n).fill(init);
  const trees: TreeNode[] = [];
  const p = X[0]?.length ?? 0;
  for (let round = 0; round < 80; round++) {
    const resid = y.map((v, i) => v - at(pred, i));
    const idx: number[] = [];
    for (let i = 0; i < n; i++) if (rng() < 0.8) idx.push(i);
    const tree = fitTree(X, resid, idx, { maxDepth: 3, minLeaf: 4, mtry: p }, rng);
    trees.push(tree);
    for (let i = 0; i < n; i++) pred[i] = at(pred, i) + lr * predictTree(tree, X[i] ?? []);
  }
  return { predict: (x) => trees.reduce((s, t) => s + lr * predictTree(t, x), init) };
}

function fit(modelId: ModelId, X: number[][], y: number[], seed: number): Predictor {
  if (modelId === "seasonal") return { predict: (x) => at(x, IDX_DELTA12) };
  if (modelId === "ridge") return fitRidge(X, y);
  if (modelId === "rf") return fitForest(X, y, seed);
  return fitBoosting(X, y, seed);
}

// ---------- evaluation ----------
export interface Metrics {
  mae: number; // one-step, metres
  rmse: number;
  coverage: number; // share of test months inside the 90% interval
  recMae: number; // 24-month recursive trajectory
  recRmse: number;
  recCoverage: number;
}

export interface HoldoutPoint {
  date: string;
  actual: number;
  oneStep: number;
  recursive: number;
  band: [number, number];
}

export interface Evaluation {
  modelId: ModelId;
  metrics: Metrics;
  q: number; // calibrated half-width of the one-step 90% interval
  importance: { group: string; share: number }[];
  holdout: HoldoutPoint[];
  final: Predictor;
  nTrain: number;
}

const evalCache = new Map<string, Evaluation>();

export function evaluate(regionId: string, modelId: ModelId): Evaluation {
  const key = `${regionId}|${modelId}`;
  const hit = evalCache.get(key);
  if (hit) return hit;
  const s = getSeries(regionId);
  const X: number[][] = [];
  const y: number[] = [];
  for (let t = FIRST_T; t < N_MONTHS; t++) {
    X.push(features(s.depth, s.rainNorm, s.draft, t));
    y.push(at(s.depth, t) - at(s.depth, t - 1));
  }
  const n = X.length;
  const nTrain = n - N_TEST - N_CAL;
  const seed = 97 + regionId.length * 131 + regionId.charCodeAt(0);
  const model = fit(modelId, X.slice(0, nTrain), y.slice(0, nTrain), seed);

  // split-conformal calibration of the one-step interval
  const calRes: number[] = [];
  for (let i = nTrain; i < nTrain + N_CAL; i++)
    calRes.push(Math.abs(at(y, i) - model.predict(X[i] ?? [])));
  calRes.sort((a, b) => a - b);
  const k = Math.min(calRes.length, Math.ceil((calRes.length + 1) * INTERVAL_LEVEL));
  const q = at(calRes, k - 1);

  // one-step test
  const testStart = nTrain + N_CAL;
  let ae = 0;
  let se = 0;
  let cov = 0;
  const oneStep: number[] = [];
  for (let i = testStart; i < n; i++) {
    const p = model.predict(X[i] ?? []);
    const err = at(y, i) - p;
    ae += Math.abs(err);
    se += err * err;
    if (Math.abs(err) <= q) cov++;
    oneStep.push(at(s.depth, FIRST_T + i - 1) + p);
  }

  // recursive 24-month trajectory, observed rainfall and extraction as inputs
  const t0 = FIRST_T + testStart;
  const sim = s.depth.slice(0, t0);
  let rae = 0;
  let rse = 0;
  let rcov = 0;
  const holdout: HoldoutPoint[] = [];
  for (let h = 1; h <= N_TEST; h++) {
    const t = t0 + h - 1;
    const next = Math.max(0, at(sim, t - 1) + model.predict(features(sim, s.rainNorm, s.draft, t)));
    sim.push(next);
    const actual = at(s.depth, t);
    const half = q * Math.sqrt(h);
    rae += Math.abs(actual - next);
    rse += (actual - next) ** 2;
    if (Math.abs(actual - next) <= half) rcov++;
    holdout.push({
      date: monthLabel(t),
      actual,
      oneStep: at(oneStep, h - 1),
      recursive: next,
      band: [next - half, next + half],
    });
  }

  // permutation importance on the test months
  const baseRmse = Math.sqrt(se / N_TEST);
  const rng = mulberry32(seed + 5);
  const groups = new Map<string, number>();
  const groupNames = Array.from(new Set(FEATURES.map((f) => f.group)));
  for (const g of groupNames) {
    const cols = FEATURES.map((f, j) => (f.group === g ? j : -1)).filter((j) => j >= 0);
    let total = 0;
    for (let rep = 0; rep < 5; rep++) {
      const perm: number[] = [];
      for (let i = 0; i < N_TEST; i++) perm.push(i);
      for (let i = N_TEST - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = at(perm, i);
        perm[i] = at(perm, j);
        perm[j] = tmp;
      }
      let pse = 0;
      for (let i = 0; i < N_TEST; i++) {
        const row = (X[testStart + i] ?? []).slice();
        const src = X[testStart + at(perm, i)] ?? [];
        for (const c of cols) row[c] = at(src, c);
        pse += (at(y, testStart + i) - model.predict(row)) ** 2;
      }
      total += Math.max(0, Math.sqrt(pse / N_TEST) - baseRmse);
    }
    groups.set(g, total / 5);
  }
  const sumImp = Array.from(groups.values()).reduce((a, b) => a + b, 0) || 1;
  const importance = groupNames
    .map((g) => ({ group: g, share: (groups.get(g) ?? 0) / sumImp }))
    .sort((a, b) => b.share - a.share);

  const result: Evaluation = {
    modelId,
    metrics: {
      mae: ae / N_TEST,
      rmse: baseRmse,
      coverage: cov / N_TEST,
      recMae: rae / N_TEST,
      recRmse: Math.sqrt(rse / N_TEST),
      recCoverage: rcov / N_TEST,
    },
    q,
    importance,
    holdout,
    final: fit(modelId, X, y, seed + 1),
    nTrain,
  };
  evalCache.set(key, result);
  return result;
}

// ---------- forecasting ----------
export interface Drivers {
  rainFactor: number; // 1 = climatological rainfall
  draftFactor: number; // 1 = extraction at the last 12 months' level
}
export const BASELINE_DRIVERS: Drivers = { rainFactor: 1, draftFactor: 1 };

export interface ForecastPoint {
  date: string;
  mean: number;
  band: [number, number];
  sd: number;
}

export function forecast(
  regionId: string,
  modelId: ModelId,
  horizon: number,
  drivers: Drivers,
): ForecastPoint[] {
  const s = getSeries(regionId);
  const ev = evaluate(regionId, modelId);
  const depth = s.depth.slice();
  const rain = s.rainNorm.slice();
  const draft = s.draft.slice();
  const out: ForecastPoint[] = [];
  for (let h = 1; h <= horizon; h++) {
    const t = N_MONTHS + h - 1;
    const m = t % 12;
    rain.push(at(s.climRain, m) * drivers.rainFactor);
    draft.push(s.baseExt * at(PUMP, m) * drivers.draftFactor);
    const next = Math.max(0, at(depth, t - 1) + ev.final.predict(features(depth, rain, draft, t)));
    depth.push(next);
    const half = ev.q * Math.sqrt(h);
    out.push({
      date: monthLabel(t),
      mean: next,
      band: [Math.max(0, next - half), next + half],
      sd: half / 1.645,
    });
  }
  return out;
}

export const HORIZONS = [6, 12, 24, 36] as const;
