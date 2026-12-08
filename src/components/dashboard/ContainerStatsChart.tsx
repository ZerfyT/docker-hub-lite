import { useMemo } from "react";
import { LightAreaChart } from "./LightAreaChart";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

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
      <div className="h-[200px] w-full flex items-center justify-center text-muted-foreground text-xs border border-dashed border-border rounded-lg bg-muted/20 font-mono">
        Connecting to container telemetry stream...
      </div>
    );
  }

  const latest = data[data.length - 1] || {};

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <Card>
        <CardContent className="p-3.5 flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wider">
              CPU Utilization
            </span>
            <Badge variant="info" className="font-mono tabular-nums">
              {latest.cpu !== undefined ? `${latest.cpu}%` : "0%"}
            </Badge>
          </div>
          <MetricChart
            data={data}
            dataKey="cpu"
            name="CPU"
            color="#3b82f6"
            unit="%"
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-3.5 flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wider">
              Memory Allocated
            </span>
            <Badge variant="success" className="font-mono tabular-nums">
              {formatBytes(latest.mem)}
            </Badge>
          </div>
          <MetricChart
            data={data}
            dataKey="mem"
            name="Memory"
            color="#10b981"
            tickFormatter={formatBytes}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-3.5 flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wider">
              Network Inbound (RX)
            </span>
            <Badge variant="secondary" className="font-mono tabular-nums">
              {formatBytes(latest.netRx)}
            </Badge>
          </div>
          <MetricChart
            data={data}
            dataKey="netRx"
            name="Network RX"
            color="#8b5cf6"
            tickFormatter={formatBytes}
          />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-3.5 flex flex-col gap-1">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[11px] text-muted-foreground uppercase tracking-wider">
              Block Storage I/O
            </span>
            <Badge variant="warning" className="font-mono tabular-nums">
              {formatBytes(latest.blockRead)}
            </Badge>
          </div>
          <MetricChart
            data={data}
            dataKey="blockRead"
            name="Block Read"
            color="#f59e0b"
            tickFormatter={formatBytes}
          />
        </CardContent>
      </Card>
    </div>
  );
}
