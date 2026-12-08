import { useMemo } from "react";
import { LightAreaChart } from "./LightAreaChart";

interface MetricChartProps {
  data: any[];
  dataKey: string;
  name: string;
  color: string;
  unit?: string;
  tickFormatter?: (val: number) => string;
}

export function MetricChart({
  data,
  dataKey,
  name,
  color,
  unit = "",
  tickFormatter,
}: MetricChartProps) {
  const series = useMemo(() => [{ key: dataKey, name, color }], [dataKey, name, color]);
  const formatter = useMemo(
    () => tickFormatter || ((val: number) => `${val}${unit}`),
    [tickFormatter, unit]
  );

  return (
    <div className="mt-2">
      <LightAreaChart
        data={data}
        series={series}
        height={180}
        yAxisWidth={54}
        tickFormatter={formatter}
        showXLabels
      />
    </div>
  );
}

const formatBytes = (bytes: number) => {
  if (bytes === 0 || !bytes) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
};

export function ContainerStatsChart({ data }: { data: any[] }) {
  if (data.length === 0) {
    return (
      <div className="h-[200px] w-full flex items-center justify-center text-muted-foreground text-sm border border-dashed border-border/60 rounded-xl bg-muted/20 font-mono">
        Connecting to container telemetry stream...
      </div>
    );
  }

  const latest = data[data.length - 1] || {};

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* CPU Card */}
      <div className="p-4 rounded-xl border border-border/80 bg-card shadow-xs space-y-1">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-xs text-muted-foreground uppercase tracking-wider">
            CPU Utilization
          </span>
          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
            {latest.cpu !== undefined ? `${latest.cpu}%` : "0%"}
          </span>
        </div>
        <MetricChart
          data={data}
          dataKey="cpu"
          name="CPU"
          color="#3b82f6"
          unit="%"
        />
      </div>

      {/* Memory Card */}
      <div className="p-4 rounded-xl border border-border/80 bg-card shadow-xs space-y-1">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-xs text-muted-foreground uppercase tracking-wider">
            Memory Allocated
          </span>
          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
            {formatBytes(latest.mem)}
          </span>
        </div>
        <MetricChart
          data={data}
          dataKey="mem"
          name="Memory"
          color="#10b981"
          tickFormatter={formatBytes}
        />
      </div>

      {/* Network I/O (RX) */}
      <div className="p-4 rounded-xl border border-border/80 bg-card shadow-xs space-y-1">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-xs text-muted-foreground uppercase tracking-wider">
            Network Inbound (RX)
          </span>
          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20">
            {formatBytes(latest.netRx)}
          </span>
        </div>
        <MetricChart
          data={data}
          dataKey="netRx"
          name="Network RX"
          color="#8b5cf6"
          tickFormatter={formatBytes}
        />
      </div>

      {/* Block I/O (Read) */}
      <div className="p-4 rounded-xl border border-border/80 bg-card shadow-xs space-y-1">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-xs text-muted-foreground uppercase tracking-wider">
            Block Storage I/O
          </span>
          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
            {formatBytes(latest.blockRead)}
          </span>
        </div>
        <MetricChart
          data={data}
          dataKey="blockRead"
          name="Block Read"
          color="#f59e0b"
          tickFormatter={formatBytes}
        />
      </div>
    </div>
  );
}
