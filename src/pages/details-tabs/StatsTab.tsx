import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Card, CardContent } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import { ArrowsClockwiseIcon, ChartLineUpIcon, CpuIcon, HardDriveIcon, HardDrivesIcon, GlobeIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { ContainerStatsChart } from "../../components/dashboard/ContainerStatsChart";

export function StatsTab({ containerId, isRunning }: { containerId: string; isRunning: boolean }) {
  const [stats, setStats] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchStats = async () => {
    if (!isRunning) return;
    setLoading(true);
    try {
      const raw = await invoke<string>("get_container_stats_once", { id: containerId });
      const parsed = JSON.parse(raw);
      setStats(parsed);

      let cpuPerc = 0.0;
      let netRx = 0, netTx = 0;
      let blockRead = 0, blockWrite = 0;

      const usage = parsed.memory_stats?.usage || 0;
      const cache = parsed.memory_stats?.stats?.cache || 0;
      const memUsage = Math.max(0, usage - cache);

      const cpuDelta = parsed.cpu_stats?.cpu_usage?.total_usage - (parsed.precpu_stats?.cpu_usage?.total_usage || 0);
      const systemDelta = parsed.cpu_stats?.system_cpu_usage - (parsed.precpu_stats?.system_cpu_usage || 0);
      const onlineCpus = parsed.cpu_stats?.online_cpus || parsed.cpu_stats?.cpu_usage?.percpu_usage?.length || 1;
      if (systemDelta > 0 && cpuDelta > 0) {
        cpuPerc = (cpuDelta / systemDelta) * onlineCpus * 100;
      }

      if (parsed.networks) {
        for (const key of Object.keys(parsed.networks)) {
          netRx += parsed.networks[key].rx_bytes;
          netTx += parsed.networks[key].tx_bytes;
        }
      }
      if (parsed.blkio_stats?.io_service_bytes_recursive) {
        for (const entry of parsed.blkio_stats.io_service_bytes_recursive) {
          if (entry.op?.toLowerCase() === "read") blockRead += entry.value;
          if (entry.op?.toLowerCase() === "write") blockWrite += entry.value;
        }
      }

      setHistory((prev) => {
        const newData = [
          ...prev,
          {
            time: new Date().toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }),
            cpu: Number(cpuPerc.toFixed(2)),
            mem: memUsage,
            netRx,
            netTx,
            blockRead,
            blockWrite,
          },
        ];
        return newData.slice(-30);
      });
    } catch (error) {
      console.error("Failed to fetch stats", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isRunning) {
      fetchStats();
      interval = setInterval(() => {
        if (!document.hidden) fetchStats();
      }, 4000);
    }
    return () => clearInterval(interval);
  }, [containerId, isRunning]);

  if (!isRunning) {
    return (
      <div className="flex h-full items-center justify-center bg-card p-6">
        <Empty className="border-0">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ChartLineUpIcon />
            </EmptyMedia>
            <EmptyTitle>Telemetry Unavailable</EmptyTitle>
            <EmptyDescription>
              Start the container to stream real-time CPU, memory, and I/O metrics.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  const formatBytes = (bytes: number) => {
    if (!bytes) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  let currentCpuPerc = 0;
  let currentMemUsage = "0 B";
  let currentMemLimit = "0 B";
  let currentMemPerc = 0;
  let currentNetRx = 0;
  let currentNetTx = 0;
  let currentBlockRead = 0;
  let currentBlockWrite = 0;
  let onlineCpus = 1;

  if (stats) {
    const usage = stats.memory_stats?.usage || 0;
    const cache = stats.memory_stats?.stats?.cache || 0;
    const actualUsage = Math.max(0, usage - cache);
    const limit = stats.memory_stats?.limit || 0;
    currentMemUsage = formatBytes(actualUsage);
    currentMemLimit = formatBytes(limit);
    if (limit > 0) currentMemPerc = (actualUsage / limit) * 100;

    const cpuDelta = stats.cpu_stats?.cpu_usage?.total_usage - (stats.precpu_stats?.cpu_usage?.total_usage || 0);
    const systemDelta = stats.cpu_stats?.system_cpu_usage - (stats.precpu_stats?.system_cpu_usage || 0);
    onlineCpus = stats.cpu_stats?.online_cpus || stats.cpu_stats?.cpu_usage?.percpu_usage?.length || 1;
    if (systemDelta > 0 && cpuDelta > 0) {
      currentCpuPerc = (cpuDelta / systemDelta) * onlineCpus * 100;
    }

    if (stats.networks) {
      for (const key of Object.keys(stats.networks)) {
        currentNetRx += stats.networks[key].rx_bytes;
        currentNetTx += stats.networks[key].tx_bytes;
      }
    }

    if (stats.blkio_stats?.io_service_bytes_recursive) {
      for (const entry of stats.blkio_stats.io_service_bytes_recursive) {
        if (entry.op?.toLowerCase() === "read") currentBlockRead += entry.value;
        if (entry.op?.toLowerCase() === "write") currentBlockWrite += entry.value;
      }
    }
  }

  return (
    <div className="flex flex-col h-full w-full min-h-0 overflow-hidden bg-card">
      <div className="shrink-0 flex items-center justify-between px-3.5 py-2.5 border-b border-border">
        <div className="flex items-center gap-2.5">
          <span className="size-2 rounded-full bg-success shrink-0" />
          <div className="flex flex-col">
            <h3 className="font-semibold text-xs text-foreground">
              Container Telemetry & Hardware Gauges
            </h3>
            <p className="text-[11px] text-muted-foreground">Streaming sampled every 4 seconds</p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={fetchStats}
          disabled={loading}
        >
          <ArrowsClockwiseIcon data-icon="inline-start" className={cn(loading && "animate-spin text-info")} />
          <span>Refresh</span>
        </Button>
      </div>

      <ScrollArea className="flex-1 w-full p-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <Card>
            <CardContent className="p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  CPU
                </span>
                <div className="size-6 rounded-md bg-info/10 text-info flex items-center justify-center">
                  <CpuIcon className="size-3.5" weight="duotone" />
                </div>
              </div>
              <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-foreground">
                {currentCpuPerc.toFixed(1)}%
              </div>
              <p className="text-[11px] text-muted-foreground tabular-nums">{onlineCpus} core(s) allocated</p>
              <Progress value={Math.min(100, currentCpuPerc)} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Memory
                </span>
                <div className="size-6 rounded-md bg-success/10 text-success flex items-center justify-center">
                  <HardDriveIcon className="size-3.5" weight="duotone" />
                </div>
              </div>
              <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-foreground truncate">
                {currentMemUsage}
              </div>
              <p className="text-[11px] text-muted-foreground tabular-nums truncate">
                {currentMemPerc.toFixed(1)}% of {currentMemLimit}
              </p>
              <Progress value={Math.min(100, currentMemPerc)} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Network (RX/TX)
                </span>
                <div className="size-6 rounded-md bg-secondary text-foreground flex items-center justify-center">
                  <GlobeIcon className="size-3.5" weight="duotone" />
                </div>
              </div>
              <div className="text-lg font-bold font-mono tabular-nums tracking-tight text-foreground truncate">
                {formatBytes(currentNetRx)}
              </div>
              <p className="text-[11px] font-mono tabular-nums text-muted-foreground truncate">
                TX: {formatBytes(currentNetTx)}
              </p>
              <Progress value={currentNetRx > 0 ? 66 : 0} />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Block Storage
                </span>
                <div className="size-6 rounded-md bg-warning/10 text-warning flex items-center justify-center">
                  <HardDrivesIcon className="size-3.5" weight="duotone" />
                </div>
              </div>
              <div className="text-lg font-bold font-mono tabular-nums tracking-tight text-foreground truncate">
                {formatBytes(currentBlockRead)}
              </div>
              <p className="text-[11px] font-mono tabular-nums text-muted-foreground truncate">
                Write: {formatBytes(currentBlockWrite)}
              </p>
              <Progress value={currentBlockRead > 0 ? 50 : 0} />
            </CardContent>
          </Card>
        </div>

        <ContainerStatsChart data={history} />
      </ScrollArea>
    </div>
  );
}
