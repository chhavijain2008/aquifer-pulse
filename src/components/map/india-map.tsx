// Interactive India groundwater map — vanilla Leaflet with CARTO dark tiles,
// loaded dynamically so server-side rendering never touches `window`.
// Stations are shown as real points at district coordinates — values are never
// spread across districts. Circle size + colour encode the active layer.
import { useEffect, useMemo, useRef, useState } from "react";
import type * as LeafletNS from "leaflet";
import "leaflet/dist/leaflet.css";
import { Layers, Search, X, Crosshair, Info } from "lucide-react";
import { REGIONS } from "@/lib/aquifer/data";
import { LAYERS, layerColor, type LayerId, type StationSnapshot } from "@/lib/aquifer/app-data";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const INDIA_CENTER: [number, number] = [22.8, 82];
const DEFAULT_ZOOM = 5;

export interface IndiaMapProps {
  snapshots: StationSnapshot[];
  layer: LayerId;
  onLayerChange: (id: LayerId) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  className?: string;
}

interface MarkerEntry {
  marker: LeafletNS.CircleMarker;
  region: (typeof REGIONS)[number];
  snap: StationSnapshot;
  value: number;
  t: number;
}

export function IndiaMap({
  snapshots,
  layer,
  onLayerChange,
  selectedId,
  onSelect,
  className,
}: IndiaMapProps) {
  const def = LAYERS.find((l) => l.id === layer) ?? LAYERS[0]!;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletNS.Map | null>(null);
  const LRef = useRef<typeof LeafletNS | null>(null);
  const markersRef = useRef<MarkerEntry[]>([]);
  const layerGroupRef = useRef<LeafletNS.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState("");
  const [showLayers, setShowLayers] = useState(false);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return REGIONS.filter(
      (r) => r.name.toLowerCase().includes(q) || r.state.toLowerCase().includes(q),
    ).slice(0, 6);
  }, [query]);

  const byId = useMemo(() => {
    const m = new Map<string, StationSnapshot>();
    for (const s of snapshots) m.set(s.region.id, s);
    return m;
  }, [snapshots]);

  const marks = useMemo(
    () =>
      REGIONS.flatMap((r) => {
        const snap = byId.get(r.id);
        if (!snap) return [];
        const value = def.value(snap);
        const [lo, hi] = def.domain;
        const t = def.id === "rain" ? (value + 20) / 40 : (value - lo) / (hi - lo);
        return [{ region: r, snap, value, t: Math.max(0, Math.min(1, t)) }];
      }),
    [byId, def],
  );

  // create map once, in the browser only
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;
      LRef.current = L;
      const map = L.map(containerRef.current, {
        center: INDIA_CENTER,
        zoom: DEFAULT_ZOOM,
        minZoom: 4,
        maxZoom: 12,
        zoomControl: false,
        attributionControl: true,
      });
      L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: "abcd",
        maxZoom: 12,
      }).addTo(map);
      L.control.zoom({ position: "bottomright" }).addTo(map);
      layerGroupRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setReady(true);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markersRef.current = [];
    };
  }, []);

  // redraw markers when data / layer / readiness change
  useEffect(() => {
    const L = LRef.current;
    const group = layerGroupRef.current;
    if (!ready || !L || !group) return;
    group.clearLayers();
    markersRef.current = [];
    for (const { region, snap, value, t } of marks) {
      const color = layerColor(def, snap);
      const selected = selectedRef.current === region.id;
      const marker = L.circleMarker([region.lat, region.lng], {
        radius: 7 + t * 7 + (selected ? 3 : 0),
        color: selected ? "#ffffff" : color,
        weight: selected ? 2.5 : 1.2,
        fillColor: color,
        fillOpacity: 0.82,
      });
      marker.bindTooltip(
        `<div style="line-height:1.35"><strong>${region.name}, ${region.state}</strong><br/>` +
          `${def.label}: ${Math.round(value * 10) / 10} ${def.unit}<br/>` +
          `<span style="opacity:.7">Risk: ${snap.risk.level} (${snap.risk.score})</span></div>`,
        { direction: "top", offset: L.point(0, -6), opacity: 1 },
      );
      marker.on("click", () => onSelectRef.current(region.id));
      marker.addTo(group);
      markersRef.current.push({ marker, region, snap, value, t });
    }
  }, [marks, def, ready]);

  // selection ring without full redraw
  useEffect(() => {
    if (!ready) return;
    for (const { marker, region, snap, t } of markersRef.current) {
      const selected = selectedId === region.id;
      marker.setStyle({
        radius: 7 + t * 7 + (selected ? 3 : 0),
        color: selected ? "#ffffff" : layerColor(def, snap),
        weight: selected ? 2.5 : 1.2,
      });
    }
  }, [selectedId, def, ready]);

  const flyTo = (lat: number, lng: number) => {
    mapRef.current?.flyTo([lat, lng], Math.max(mapRef.current.getZoom(), 7), { duration: 0.8 });
  };

  const resetView = () => mapRef.current?.flyTo(INDIA_CENTER, DEFAULT_ZOOM, { duration: 0.8 });

  return (
    <div className={cn("relative overflow-hidden rounded-xl border border-border/70", className)}>
      <div ref={containerRef} className="h-full w-full" />

      {/* search */}
      <div className="absolute left-3 top-3 z-[1000] w-56 sm:w-64">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search district or state…"
            className="bg-popover/95 pl-8 text-sm shadow-md"
          />
          {query ? (
            <button
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
        {matches.length > 0 ? (
          <div className="mt-1 overflow-hidden rounded-lg border border-border bg-popover/95 shadow-lg">
            {matches.map((r) => (
              <button
                key={r.id}
                onClick={() => {
                  onSelect(r.id);
                  flyTo(r.lat, r.lng);
                  setQuery("");
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-accent"
              >
                <span>
                  <span className="font-medium">{r.name}</span>
                  <span className="ml-1 text-muted-foreground">· {r.state}</span>
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {r.lat.toFixed(1)}°N
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* layer control */}
      <div className="absolute right-3 top-3 z-[1000] w-52 sm:w-60">
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-between bg-popover/95 shadow-md"
          onClick={() => setShowLayers((v) => !v)}
        >
          <span className="flex items-center gap-2">
            <Layers className="size-3.5" /> {def.label}
          </span>
          <span className="text-[10px] text-muted-foreground">{showLayers ? "▲" : "▼"}</span>
        </Button>
        {showLayers ? (
          <div className="mt-1 overflow-hidden rounded-lg border border-border bg-popover/95 shadow-lg">
            {LAYERS.map((l) => (
              <button
                key={l.id}
                onClick={() => {
                  onLayerChange(l.id);
                  setShowLayers(false);
                }}
                className={cn(
                  "flex w-full flex-col gap-0.5 px-3 py-2 text-left text-xs hover:bg-accent",
                  l.id === layer && "bg-accent/80",
                )}
              >
                <span className="font-medium">{l.label}</span>
                <span className="text-[10px] leading-snug text-muted-foreground">
                  {l.description}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* legend + reset */}
      <div className="absolute bottom-3 left-3 z-[1000] max-w-[230px] rounded-lg border border-border/70 bg-popover/90 p-2.5 shadow-md backdrop-blur">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-foreground/80">
            {def.label}
          </span>
          <button
            onClick={resetView}
            className="flex items-center gap-1 text-[10px] text-primary hover:underline"
          >
            <Crosshair className="size-3" /> Reset view
          </button>
        </div>
        <div
          className="h-1.5 w-full rounded-full"
          style={{
            background: `linear-gradient(to right, ${def.stops.map(([t, c]) => `${c} ${t * 100}%`).join(", ")})`,
          }}
        />
        <div className="mt-0.5 flex justify-between text-[9px] text-muted-foreground">
          <span>
            {def.domain[0]} {def.unit}
          </span>
          <span>
            {def.domain[1]} {def.unit}
          </span>
        </div>
        <p className="mt-1.5 flex items-start gap-1 text-[9px] leading-snug text-muted-foreground">
          <Info className="mt-px size-2.5 shrink-0" />
          {def.note}
        </p>
      </div>
    </div>
  );
}
