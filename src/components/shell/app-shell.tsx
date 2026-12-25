import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  Beaker,
  Droplets,
  FlaskConical,
  Map as MapIcon,
  Menu,
  Radio,
  SlidersHorizontal,
  Waves,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const NAV = [
  { to: "/", label: "Command Centre", icon: Radio },
  { to: "/aquifer-intelligence", label: "Aquifer Intelligence", icon: MapIcon },
  { to: "/forecast-lab", label: "Forecast Lab", icon: Activity },
  { to: "/stress-intelligence", label: "Stress Intelligence", icon: Waves },
  { to: "/scenario-simulator", label: "Scenario Simulator", icon: SlidersHorizontal },
  { to: "/extraction-optimiser", label: "Extraction Optimiser", icon: Droplets },
  { to: "/research-observatory", label: "Research Observatory", icon: FlaskConical },
] as const;

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map((item) => {
        const active = pathname === item.to;
        const Icon = item.icon;
        return (
          <Link
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={cn(
              "group flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              active
                ? "bg-accent text-accent-foreground font-medium"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )}
          >
            <Icon
              className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground")}
            />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 px-1">
      <span className="flex size-9 items-center justify-center rounded-lg bg-primary/15 ring-1 ring-primary/30">
        <Beaker className="size-5 text-primary" />
      </span>
      <span className="leading-tight">
        <span className="block font-display text-[15px] font-bold tracking-wide text-foreground">
          AQUIFER PULSE
        </span>
        <span className="block text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
          Groundwater Intelligence
        </span>
      </span>
    </Link>
  );
}

function ThemeToggle() {
  const [light, setLight] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      className="w-full justify-start text-muted-foreground"
      onClick={() => {
        setLight((v) => {
          document.documentElement.classList.toggle("light", !v);
          return !v;
        });
      }}
    >
      {light ? "Dark ops theme" : "Day ops theme"}
    </Button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen bg-background">
      {/* desktop sidebar */}
      <aside className="topo-texture sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border/70 bg-sidebar/60 p-4 lg:flex">
        <Brand />
        <div className="mt-6 flex-1">
          <NavLinks />
        </div>
        <div className="space-y-3">
          <Badge variant="outline" className="w-full justify-center border-primary/30 text-[10px] uppercase tracking-wider text-primary">
            Simulated demo dataset
          </Badge>
          <ThemeToggle />
          <p className="px-1 text-[10px] leading-relaxed text-muted-foreground">
            28 synthetic monitoring stations on real Indian districts. Not observed CGWB data.
          </p>
        </div>
      </aside>

      {/* mobile top bar */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex items-center justify-between border-b border-border/70 bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
          <Brand />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" aria-label="Open navigation">
                {open ? <X className="size-4" /> : <Menu className="size-4" />}
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-4">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <div className="mb-4">
                <Brand />
              </div>
              <NavLinks onNavigate={() => setOpen(false)} />
              <div className="mt-6">
                <ThemeToggle />
              </div>
            </SheetContent>
          </Sheet>
        </header>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
