// Consistent per-model chart colours, shared by Forecast Lab and Research Observatory.
import type { ModelId } from "@/lib/aquifer/models";

export const MODEL_COLOR: Record<ModelId, string> = {
  seasonal: "oklch(0.6 0.1 250)",
  ridge: "oklch(0.72 0.14 140)",
  rf: "oklch(0.82 0.15 95)",
  gbt: "oklch(0.78 0.12 195)",
};
