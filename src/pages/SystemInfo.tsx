import { useStore } from "@/store/useStore";
import { CubeIcon, StackIcon, HardDrivesIcon, PulseIcon, CopyIcon, CpuIcon } from "@phosphor-icons/react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { MetricCard } from "@/components/dashboard/MetricCard";
import { StatusBadge } from "@/components/ui/status-badge";
import { toast } from "sonner";

export function SystemInfo() {
  const systemInfo = useStore((s) => s.systemInfo);
  const dockerState = useStore((s) => s.dockerState);
  const dockerStateError = useStore((s) => s.dockerStateError);
  const containers = useStore((s) => s.containers);
  const images = useStore((s) => s.images);
  const volumes = useStore((s) => s.volumes);

  const isOnline = dockerState === "Running";
  const runningContainers = containers.filter((c) => c.State === "running").length;

  const copyText = (val: string, label: string) => {
    navigator.clipboard.writeText(val);
    toast.success(`${label} copied to clipboard!`);
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          System & Engine Information
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Low-level Docker engine architecture, daemon status, and allocated hardware limits.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Daemon Status"
          value={isOnline ? "Online" : "Offline"}
          description={dockerStateError || (isOnline ? "Daemon responding normally" : "Daemon unreachable")}
          icon={PulseIcon}
          variant={isOnline ? "emerald" : "default"}
        />

        <MetricCard
          title="Fleet Containers"
          value={`${runningContainers} / ${containers.length}`}
          description={`${runningContainers} active, ${containers.length - runningContainers} idle`}
          icon={CubeIcon}
          variant="emerald"
        />

        <MetricCard
          title="Local Images"
          value={images.length}
          description={`${systemInfo?.total_images || images.length} cached layers in engine`}
          icon={StackIcon}
          variant="blue"
        />

        <MetricCard
          title="Storage Volumes"
          value={volumes.length}
          description={systemInfo?.volume_storage || `${volumes.length} named volumes`}
          icon={HardDrivesIcon}
          variant="amber"
        />
      </div>

      <Card>
        <CardHeader className="border-b border-border pb-3.5">
          <div className="flex items-center gap-2">
            <CpuIcon className="size-4 text-primary" weight="duotone" />
            <CardTitle className="text-sm font-semibold text-foreground">
              Docker Engine Runtime Specifications
            </CardTitle>
          </div>
          <CardDescription className="text-xs text-muted-foreground">
            Configuration parameters extracted directly from the local Docker daemon socket
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-lg border border-border bg-muted/20 flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                API Health Status
              </span>
              <div>
                <StatusBadge
                  status={systemInfo?.system_health === "Healthy" ? "healthy" : "unhealthy"}
                  label={systemInfo?.system_health === "Healthy" ? "Verified Passing" : "Degraded"}
                />
              </div>
            </div>

            <div className="p-3.5 rounded-lg border border-border bg-muted/20 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                Hardware Limits Assigned
              </span>
              <div className="text-sm font-mono tabular-nums font-semibold text-foreground">
                {systemInfo?.ncpu || "-"} CPU Cores •{" "}
                {systemInfo?.mem_total ? (systemInfo.mem_total / (1024 * 1024 * 1024)).toFixed(1) : "-"} GB RAM
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-muted/20 overflow-hidden font-mono text-xs">
            <div className="px-3 py-2 bg-muted/50 border-b border-border text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              Engine Key-Value Parameters
            </div>
            <div className="divide-y divide-border/60">
              {[
                { label: "Server Version", value: systemInfo?.server_version || "-" },
                { label: "Operating System", value: systemInfo?.operating_system || "-" },
                { label: "Kernel Version", value: systemInfo?.kernel_version || "-" },
                { label: "Storage Driver", value: systemInfo?.driver || "-" },
                { label: "Docker Root Dir", value: systemInfo?.docker_root_dir || "-" },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between px-3 py-2.5 hover:bg-muted/40 transition-colors"
                >
                  <span className="text-muted-foreground font-sans font-medium">{item.label}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-foreground font-semibold">{item.value}</span>
                    {item.value !== "-" && (
                      <button
                        type="button"
                        onClick={() => copyText(item.value, item.label)}
                        className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-muted"
                        title="Copy value"
                      >
                        <CopyIcon className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
