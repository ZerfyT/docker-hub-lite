import { useMemo, useState } from "react";
import { useStore } from "@/store/useStore";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ActivityIcon, CpuIcon, HardDriveIcon } from "@phosphor-icons/react";
import { LightAreaChart, ChartSeries } from "./LightAreaChart";

export function ResourceChart() {
  const hostStatsHistory = useStore((s) => s.hostStatsHistory);
  const latestCpu = useStore((s) => s.latestCpu);
  const latestMemory = useStore((s) => s.latestMemory);
  const [activeFilter, setActiveFilter] = useState<"both" | "cpu" | "memory">("both");

  const visibleSeries = useMemo<ChartSeries[]>(() => {
    const list: ChartSeries[] = [];
    if (activeFilter === "both" || activeFilter === "cpu") {
      list.push({ key: "cpu", name: "CPU", color: "#3b82f6" });
    }
    if (activeFilter === "both" || activeFilter === "memory") {
      list.push({ key: "memory", name: "Memory", color: "#10b981" });
    }
    return list;
  }, [activeFilter]);

  return (
    <Card className="rounded-xl border border-border/80 bg-card shadow-xs">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 gap-4">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-lg bg-primary/10 text-primary border border-primary/20">
            <ActivityIcon className="w-4 h-4" />
          </div>
          <div>
            <CardTitle className="text-sm font-semibold tracking-tight text-foreground">
              Host Resource Telemetry
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Real-time hardware utilization sampled every 1s
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Live CPU Badge */}
          <button
            type="button"
            onClick={() => setActiveFilter((prev) => (prev === "cpu" ? "both" : "cpu"))}
            className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs font-mono border transition-colors ${
              activeFilter === "cpu" || activeFilter === "both"
                ? "bg-blue-500/10 text-blue-500 border-blue-500/30 shadow-xs"
                : "bg-muted/40 text-muted-foreground border-transparent opacity-60"
            }`}
          >
            <CpuIcon className="w-3.5 h-3.5" weight="fill" />
            <span>CPU</span>
            <span className="font-bold">{latestCpu}%</span>
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
          </button>

          {/* Live Memory Badge */}
          <button
            type="button"
            onClick={() => setActiveFilter((prev) => (prev === "memory" ? "both" : "memory"))}
            className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs font-mono border transition-colors ${
              activeFilter === "memory" || activeFilter === "both"
                ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30 shadow-xs"
                : "bg-muted/40 text-muted-foreground border-transparent opacity-60"
            }`}
          >
            <HardDriveIcon className="w-3.5 h-3.5" weight="fill" />
            <span>RAM</span>
            <span className="font-bold">{latestMemory}%</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          </button>
        </div>
      </CardHeader>

      <CardContent className="pt-2">
        <LightAreaChart
          data={hostStatsHistory}
          series={visibleSeries}
          height={220}
          domain={[0, 100]}
          yAxisWidth={38}
          tickFormatter={(val) => `${Math.round(val)}%`}
        />
      </CardContent>
    </Card>
  );
}
