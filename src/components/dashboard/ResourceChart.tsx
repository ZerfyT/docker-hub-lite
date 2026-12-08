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
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 gap-3">
        <div className="flex items-center gap-2.5">
          <div className="size-8 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
            <ActivityIcon className="size-4" />
          </div>
          <div className="flex flex-col gap-0.5">
            <CardTitle className="text-sm font-semibold tracking-tight text-foreground">
              Host Resource Telemetry
            </CardTitle>
            <p className="text-[11px] text-muted-foreground">
              Real-time hardware utilization sampled every 1s
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveFilter((prev) => (prev === "cpu" ? "both" : "cpu"))}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono tabular-nums border transition-colors ${
              activeFilter === "cpu" || activeFilter === "both"
                ? "bg-info/10 text-info border-info/30"
                : "bg-muted/40 text-muted-foreground border-transparent opacity-60"
            }`}
          >
            <CpuIcon className="size-3.5" weight="fill" />
            <span>CPU</span>
            <span className="font-semibold">{latestCpu}%</span>
            <span className="size-1.5 rounded-full bg-info" />
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter((prev) => (prev === "memory" ? "both" : "memory"))}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono tabular-nums border transition-colors ${
              activeFilter === "memory" || activeFilter === "both"
                ? "bg-success/10 text-success border-success/30"
                : "bg-muted/40 text-muted-foreground border-transparent opacity-60"
            }`}
          >
            <HardDriveIcon className="size-3.5" weight="fill" />
            <span>RAM</span>
            <span className="font-semibold">{latestMemory}%</span>
            <span className="size-1.5 rounded-full bg-success" />
          </button>
        </div>
      </CardHeader>

      <CardContent className="pt-1">
        <LightAreaChart
          data={hostStatsHistory}
          series={visibleSeries}
          height={200}
          domain={[0, 100]}
          yAxisWidth={38}
          tickFormatter={(val) => `${Math.round(val)}%`}
        />
      </CardContent>
    </Card>
  );
}
