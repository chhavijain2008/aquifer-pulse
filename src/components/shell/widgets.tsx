import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { RISK_COLOR } from "@/lib/aquifer/app-data";
import type { RiskLevel } from "@/lib/aquifer/risk";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useState, type ReactNode } from "react";

export function PageHeader({
  title,
  subtitle,
  icon: Icon,
  actions,
}: {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border/70 pb-5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex size-10 items-center justify-center rounded-lg bg-primary/15 ring-1 ring-primary/25">
          <Icon className="size-5 text-primary" />
        </span>
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">{title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  unit,
  icon: Icon,
  tone = "default",
  hint,
  loading,
}: {
  label: string;
  value: string | number;
  unit?: string;
  icon: LucideIcon;
  tone?: "default" | "warn" | "danger" | "good";
  hint?: string;
  loading?: boolean;
}) {
  const toneCls =
    tone === "danger"
      ? "text-[--stress-critical]"
      : tone === "warn"
        ? "text-[--stress-high]"
        : tone === "good"
          ? "text-[--stress-low]"
          : "text-foreground";
  return (
    <div className="rounded-xl border border-border/70 bg-card/80 p-4 transition-colors hover:border-primary/30">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
        <Icon className="size-4 text-muted-foreground" />
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-20" />
      ) : (
        <div className={cn("mt-1.5 font-display text-2xl font-bold tabular-nums", toneCls)}>
          {value}
          {unit ? <span className="ml-1 text-sm font-medium text-muted-foreground">{unit}</span> : null}
        </div>
      )}
      {hint ? <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function Section({
  title,
  description,
  children,
  actions,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-foreground">{title}</h2>
          {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

const levelBg: Record<RiskLevel, string> = {
  Low: "bg-[--stress-low]/15 text-[--stress-low] border-[--stress-low]/30",
  Moderate: "bg-[--stress-moderate]/15 text-[--stress-moderate] border-[--stress-moderate]/30",
  High: "bg-[--stress-high]/15 text-[--stress-high] border-[--stress-high]/30",
  Critical: "bg-[--stress-critical]/15 text-[--stress-critical] border-[--stress-critical]/30",
};

export function RiskBadge({ level, className }: { level: RiskLevel; className?: string }) {
  return (
    <Badge variant="outline" className={cn("font-medium", levelBg[level], className)}>
      {level}
    </Badge>
  );
}

export function SimulatedNote({ children }: { children?: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
      <span className="mt-px size-1.5 shrink-0 rounded-full bg-primary/60" />
      {children ?? "All values on this screen are computed from the simulated demo dataset — not observed measurements."}
    </p>
  );
}

/** Horizontal colour ramp legend for map layers and charts. */
export function RampLegend({
  stops,
  domain,
  unit,
  label,
}: {
  stops: [number, string][];
  domain: [number, number];
  unit: string;
  label: string;
}) {
  const [lo, hi] = domain;
  return (
    <div className="space-y-1">
      <div className="h-2 w-full rounded-full" style={{ background: `linear-gradient(to right, ${stops.map(([t, c]) => `${c} ${t * 100}%`).join(", ")})` }} />
      <div className="flex justify-between text-[10px] text-muted-foreground">
        <span>{Math.round(lo * 10) / 10} {unit}</span>
        <span className="font-medium text-foreground/80">{label}</span>
        <span>{Math.round(hi * 10) / 10} {unit}</span>
      </div>
    </div>
  );
}

/** Discrete legend for the four project risk bands. */
export function RiskLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {(Object.keys(RISK_COLOR) as RiskLevel[]).map((lv) => (
        <span key={lv} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <span className="size-2.5 rounded-sm" style={{ background: RISK_COLOR[lv] }} />
          {lv}
        </span>
      ))}
    </div>
  );
}

/** Small disclosure that shows its children when expanded. */
export function Reveal({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        className="text-[11px] font-medium text-primary underline-offset-2 hover:underline"
      >
        {open ? "Hide" : label}
      </button>
      {open ? <div className="mt-2 rounded-lg border border-border/60 bg-muted/40 p-3">{children}</div> : null}
    </div>
  );
}
