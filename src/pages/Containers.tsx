import { useState, useEffect, useMemo } from "react";
import { ContainerTable } from "@/components/dashboard/ContainerTable";
import { PlayIcon, SquareIcon, PauseIcon } from "@phosphor-icons/react";
import { TableActionsBar } from "@/components/dashboard/TableActionsBar";
import { useStore } from "@/store/useStore";
import { Switch } from "@/components/ui/switch";
import { invoke } from "@tauri-apps/api/core";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { RunContainerModal } from "@/components/modals/RunContainerModal";

interface AggregateStats {
  total_cpu: number;
  total_mem: number;
  mem_limit: number;
  cpu_cores: number;
}

export function Containers() {
  const containers = useStore((s) => s.containers);
  const fetchContainers = useStore((s) => s.fetchContainers);
  const [searchQuery, setSearchQuery] = useState("");
  const [showOnlyRunning, setShowOnlyRunning] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [runModalOpen, setRunModalOpen] = useState(false);

  const [totalCPU, setTotalCPU] = useState(0);
  const [totalMem, setTotalMem] = useState(0);
  const [memLimit, setMemLimit] = useState(0);
  const [cpuCores, setCpuCores] = useState(0);

  const formatBytes = (bytes: number) => {
    if (!bytes) return "0.00 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + sizes[i];
  };

  const runningIdsKey = useMemo(
    () =>
      containers
        .filter((c) => c.State === "running")
        .map((c) => c.Id)
        .join(","),
    [containers]
  );

  useEffect(() => {
    const ids = runningIdsKey ? runningIdsKey.split(",") : [];
    if (ids.length === 0) {
      setTotalCPU(0);
      setTotalMem(0);
      return;
    }

    let cancelled = false;

    const fetchAggregateStats = async () => {
      if (document.hidden) return;
      try {
        const res = await invoke<AggregateStats>("get_containers_aggregate_stats", { ids });
        if (cancelled) return;
        setTotalCPU(res.total_cpu);
        setTotalMem(res.total_mem);
        if (res.mem_limit > 0) setMemLimit(res.mem_limit);
        if (res.cpu_cores > 0) setCpuCores(res.cpu_cores);
      } catch (e) {
        console.error("Error fetching aggregate stats:", e);
      }
    };

    fetchAggregateStats();
    const interval = setInterval(fetchAggregateStats, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [runningIdsKey]);

  const handleBulkAction = async (action: string) => {
    if (selected.length === 0) return;
    try {
      const promises = selected.map(id => invoke(action, { id }));
      await Promise.allSettled(promises);
      fetchContainers();
      if (action === "remove_container") {
        setSelected([]);
      }
    } catch (error) {
      console.error(`Failed bulk ${action}`, error);
    }
  };

  const filteredContainers = useMemo(
    () =>
      containers.filter((c) => {
        const matchesSearch =
          c.Names?.[0]?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          c.Image?.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesStatus = showOnlyRunning ? c.State === "running" : true;
        return matchesSearch && matchesStatus;
      }),
    [containers, searchQuery, showOnlyRunning]
  );

  const runningCount = useMemo(
    () => containers.filter((c) => c.State === "running").length,
    [containers]
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Containers</h2>
          <p className="text-muted-foreground text-sm">Monitor, inspect, and run container instances.</p>
        </div>
        <Button className="gap-2" onClick={() => setRunModalOpen(true)}>
          <PlayIcon className="h-4 w-4 fill-current" />
          New Container
        </Button>
      </div>

      {/* Modern Telemetry Banner */}
      <div className="grid gap-3 sm:grid-cols-3">
        {/* Container Status Card */}
        <div className="rounded-xl border border-border/70 bg-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Container Fleet</span>
            <span className="font-mono text-foreground font-bold">{containers.length} Total</span>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="inline-flex items-center gap-1.5 text-emerald-500 font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {runningCount} Running
            </span>
            <span className="text-muted-foreground/40">•</span>
            <span className="text-muted-foreground">
              {containers.length - runningCount} Stopped
            </span>
          </div>
          <div className="w-full bg-muted/60 h-1.5 rounded-full overflow-hidden flex">
            <div
              className="bg-emerald-500 h-full transition-all duration-300"
              style={{
                width: containers.length > 0
                  ? `${(runningCount / containers.length) * 100}%`
                  : "0%"
              }}
            />
            <div className="bg-muted-foreground/30 h-full flex-1" />
          </div>
        </div>

        {/* CPU Usage Card */}
        <div className="rounded-xl border border-border/70 bg-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Aggregated CPU Load</span>
            <span className="font-mono text-primary font-bold">{totalCPU.toFixed(1)}%</span>
          </div>
          <div className="text-xs text-muted-foreground font-mono truncate">
            {cpuCores > 0 ? `${cpuCores} CPU Core(s) Available` : "Detecting CPUs..."}
          </div>
          <div className="w-full bg-muted/60 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-primary h-full transition-all duration-300"
              style={{
                width: `${Math.min(100, (totalCPU / Math.max(1, cpuCores * 100)) * 100)}%`
              }}
            />
          </div>
        </div>

        {/* Memory Usage Card */}
        <div className="rounded-xl border border-border/70 bg-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Container Memory</span>
            <span className="font-mono text-foreground font-bold">{formatBytes(totalMem)}</span>
          </div>
          <div className="text-xs text-muted-foreground font-mono truncate">
            Limit: {formatBytes(memLimit)}
          </div>
          <div className="w-full bg-muted/60 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-emerald-500 h-full transition-all duration-300"
              style={{
                width: memLimit > 0 ? `${Math.min(100, (totalMem / memLimit) * 100)}%` : "0%"
              }}
            />
          </div>
        </div>
      </div>

      <TableActionsBar
        itemName="containers"
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        selectedCount={selected.length}
        onDelete={() => handleBulkAction("remove_container")}
        filteredCount={filteredContainers.length}
        totalCount={containers.length}
        extraFilters={
          <div className="flex items-center space-x-2">
            <Switch
              id="running-filter"
              checked={showOnlyRunning}
              onCheckedChange={setShowOnlyRunning}
            />
            <Label htmlFor="running-filter" className="font-semibold text-sm cursor-pointer whitespace-nowrap">
              Only show running containers
            </Label>
          </div>
        }
        extraBulkActions={
          <div className="flex items-center border border-border rounded-md overflow-hidden bg-background ml-2">
            <Button size="icon" variant="ghost" className="h-9 w-9 rounded-none text-primary hover:text-primary/80 hover:bg-muted" onClick={() => handleBulkAction("start_container")} title="Start">
              <PlayIcon className="h-4 w-4 fill-current" />
            </Button>
            <div className="w-px h-9 bg-border" />
            <Button size="icon" variant="ghost" className="h-9 w-9 rounded-none text-muted-foreground hover:bg-muted" onClick={() => handleBulkAction("pause_container")} title="Pause">
              <PauseIcon className="h-4 w-4 fill-current" />
            </Button>
            <div className="w-px h-9 bg-border" />
            <Button size="icon" variant="ghost" className="h-9 w-9 rounded-none text-muted-foreground hover:bg-muted" onClick={() => handleBulkAction("stop_container")} title="Stop">
              <SquareIcon className="h-4 w-4 fill-current" />
            </Button>
          </div>
        }
      />


      <div className="rounded-md border bg-background overflow-hidden relative">
        <ContainerTable
          containers={filteredContainers}
          onRefresh={fetchContainers}
          selected={selected}
          onSelectedChange={setSelected}
        />
      </div>

      <RunContainerModal
        open={runModalOpen}
        onOpenChange={setRunModalOpen}
      />
    </div>
  );
}
