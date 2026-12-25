import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Map as MapIcon, MapPin } from "lucide-react";
import { IndiaMap } from "@/components/map/india-map";
import { StationPanel } from "@/components/shell/station-panel";
import { PageHeader, Section, SimulatedNote, RiskLegend } from "@/components/shell/widgets";
import { allSnapshots, type LayerId } from "@/lib/aquifer/app-data";

export const Route = createFileRoute("/aquifer-intelligence")({
  component: AquiferIntelligence,
});

function AquiferIntelligence() {
  const snaps = useMemo(() => allSnapshots(), []);
  const [layer, setLayer] = useState<LayerId>("stress");
  const [selected, setSelected] = useState<string | null>(null);

  const selectedSnap = snaps.find((s) => s.region.id === selected) ?? null;
  const sorted = [...snaps].sort((a, b) => b.risk.score - a.risk.score);

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 lg:p-6">
      <PageHeader
        icon={MapIcon}
        title="Aquifer Intelligence"
        subtitle="Interactive station map over real Indian districts. Colours encode project-computed indicators from the simulated dataset — never district-level measurements. Project risk categories are not official CGWB classifications."
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <IndiaMap
            snapshots={snaps}
            layer={layer}
            onLayerChange={setLayer}
            selectedId={selected}
            onSelect={setSelected}
            className="h-[520px] lg:h-[640px]"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <RiskLegend />
            <SimulatedNote>
              Markers are station points at real district coordinates; values are simulated. No
              district averaging is implied.
            </SimulatedNote>
          </div>
        </div>

        <div className="space-y-4">
          {selectedSnap ? (
            <Section
              title="Station intelligence"
              description="Computed on selection from the risk and forecast engines"
            >
              <div className="rounded-xl border border-border/70 bg-card/70 p-4">
                <StationPanel regionId={selectedSnap.region.id} />
              </div>
            </Section>
          ) : (
            <Section
              title="Station intelligence"
              description="Select a marker or search to open the detail panel"
            >
              <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/70 bg-card/40 text-center">
                <MapPin className="size-6 text-muted-foreground" />
                <p className="max-w-56 text-xs text-muted-foreground">
                  Click any station marker on the map, or use search, to see depth, trend, forecast
                  and model skill.
                </p>
              </div>
            </Section>
          )}

          <Section title="All stations" description="Ranked by composite risk score">
            <div className="max-h-80 space-y-1 overflow-y-auto rounded-xl border border-border/70 bg-card/70 p-2">
              {sorted.map((s) => (
                <button
                  key={s.region.id}
                  onClick={() => setSelected(s.region.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                    selected === s.region.id ? "bg-accent" : "hover:bg-accent/50"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-foreground">
                      {s.region.name}
                    </span>
                    <span className="block truncate text-[10px] text-muted-foreground">
                      {s.region.state}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                    {s.risk.score}
                  </span>
                </button>
              ))}
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
