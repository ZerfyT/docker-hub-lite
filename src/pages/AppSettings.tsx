import { useState, useEffect } from "react";
import { useStore } from "@/store/useStore";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Kbd } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { StatusBadge } from "@/components/ui/status-badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  GearIcon,
  MoonIcon,
  SunIcon,
  ArrowsClockwiseIcon,
  BroomIcon,
  ShieldWarningIcon,
  CodeIcon,
  TerminalWindowIcon,
  QuestionIcon,
  InfoIcon,
  CopyIcon,
  CheckIcon,
  HardDrivesIcon,
  CpuIcon,
  PulseIcon,
  KeyboardIcon,
  SlidersHorizontalIcon,
  StackIcon,
  BookOpenIcon,
  CubeIcon,
  ShareNetworkIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { invoke } from "@tauri-apps/api/core";
import { enable, isEnabled, disable } from "@tauri-apps/plugin-autostart";
import {
  detectHostPlatform,
  formatShortcut,
  getDefaultDaemonJsonPlaceholder,
  getDefaultSocketPlaceholder,
  getPlatformTroubleshooting,
  PlatformEnvironmentInfo,
} from "@/lib/platform";
import { useNavigate } from "react-router-dom";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface PruneConfirmation {
  target: "image" | "container" | "volume" | "builder" | "network" | "system";
  all?: boolean;
  volumes?: boolean;
  title: string;
  description: string;
  command: string;
  warningNotice?: string;
}

export function AppSettings() {
  const navigate = useNavigate();
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const isPolling = useStore((s) => s.isPolling);
  const setIsPolling = useStore((s) => s.setIsPolling);
  const pollingInterval = useStore((s) => s.pollingInterval);
  const setPollingInterval = useStore((s) => s.setPollingInterval);
  const enableTelemetry = useStore((s) => s.enableTelemetry);
  const setEnableTelemetry = useStore((s) => s.setEnableTelemetry);
  const confirmDestructive = useStore((s) => s.confirmDestructive);
  const setConfirmDestructive = useStore((s) => s.setConfirmDestructive);
  const containerShell = useStore((s) => s.containerShell);
  const setContainerShell = useStore((s) => s.setContainerShell);
  const defaultLogTail = useStore((s) => s.defaultLogTail);
  const setDefaultLogTail = useStore((s) => s.setDefaultLogTail);
  const systemPrune = useStore((s) => s.systemPrune);
  const executeCustomPrune = useStore((s) => s.executeCustomPrune);
  const daemonJson = useStore((s) => s.daemonJson);
  const daemonJsonError = useStore((s) => s.daemonJsonError);
  const fetchDaemonJson = useStore((s) => s.fetchDaemonJson);
  const editDaemonJsonExternal = useStore((s) => s.editDaemonJsonExternal);
  const dockerState = useStore((s) => s.dockerState);
  const dockerStateError = useStore((s) => s.dockerStateError);
  const systemInfo = useStore((s) => s.systemInfo);
  const systemDf = useStore((s) => s.systemDf);
  const fetchFastData = useStore((s) => s.fetchFastData);
  const fetchSystemInfo = useStore((s) => s.fetchSystemInfo);
  const fetchSystemDf = useStore((s) => s.fetchSystemDf);

  const [activeTab, setActiveTab] = useState<"general" | "engine" | "storage" | "tools" | "help">("general");
  const [autoStart, setAutoStart] = useState(false);
  const [copiedDiag, setCopiedDiag] = useState(false);
  const [copiedDaemonJson, setCopiedDaemonJson] = useState(false);
  const [platformEnv, setPlatformEnv] = useState<PlatformEnvironmentInfo | null>(null);
  const hostOs = detectHostPlatform();

  // Unified Targeted Resource Prune Confirmation State
  const [activeConfirmation, setActiveConfirmation] = useState<PruneConfirmation | null>(null);
  const [isExecutingPrune, setIsExecutingPrune] = useState(false);
  const [pruneOutput, setPruneOutput] = useState<string | null>(null);
  const [copiedOutput, setCopiedOutput] = useState(false);

  useEffect(() => {
    fetchDaemonJson();
    const checkAutostart = async () => {
      try {
        setAutoStart(await isEnabled());
      } catch (e) {
        console.error("Failed to check autostart", e);
      }
    };
    const fetchPlatformEnv = async () => {
      try {
        const env = await invoke<PlatformEnvironmentInfo>("get_platform_environment");
        setPlatformEnv(env);
      } catch {
        // Ignore on browser-only preview
      }
    };
    checkAutostart();
    fetchPlatformEnv();
  }, [fetchDaemonJson]);

  const toggleAutoStart = async (checked: boolean) => {
    try {
      if (checked) {
        await enable();
      } else {
        await disable();
      }
      setAutoStart(checked);
      toast.success(checked ? "Launch on startup enabled" : "Launch on startup disabled");
    } catch (e) {
      toast.error(`Failed to change auto-start setting: ${e}`);
    }
  };

  const handleConfirmPrune = async () => {
    if (!activeConfirmation) return;
    setIsExecutingPrune(true);
    setPruneOutput(null);

    try {
      let output: string;
      if (activeConfirmation.target === "system") {
        output = await systemPrune();
      } else {
        output = await executeCustomPrune({
          target: activeConfirmation.target,
          all: !!activeConfirmation.all,
          volumes: !!activeConfirmation.volumes,
        });
      }
      setPruneOutput(output);
      toast.success(`${activeConfirmation.title} completed`);
      await Promise.allSettled([fetchFastData(), fetchSystemInfo(), fetchSystemDf()]);
    } catch (e: any) {
      setPruneOutput(`Error executing prune:\n${e}`);
      toast.error(`Prune failed: ${e}`);
    } finally {
      setIsExecutingPrune(false);
      setActiveConfirmation(null);
    }
  };

  const formatBytes = (bytes?: number) => {
    if (!bytes || bytes <= 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const totalImageSize = systemDf?.LayersSize || 0;
  const totalVolumeSize = systemDf?.Volumes?.reduce((acc: number, v: any) => acc + (v.UsageData?.Size || 0), 0) || 0;
  const buildCacheSize = systemDf?.BuildCache?.reduce((acc: number, b: any) => acc + (b.Size || 0), 0) || 0;
  const totalReclaimable =
    (systemDf?.Images?.filter((img: any) => (img.Containers || 0) === 0)?.reduce((acc: number, img: any) => acc + (img.Size || 0), 0) || 0) +
    (systemDf?.Volumes?.filter((v: any) => v.UsageData?.RefCount === 0)?.reduce((acc: number, v: any) => acc + (v.UsageData?.Size || 0), 0) || 0) +
    (systemDf?.BuildCache?.filter((b: any) => !b.InUse)?.reduce((acc: number, b: any) => acc + (b.Size || 0), 0) || 0);

  const generateDiagnosticReport = () => {
    return [
      `# Docker Lite Diagnostic Report`,
      `Generated: ${new Date().toISOString()}`,
      ``,
      `## Engine Status`,
      `- State: ${dockerState || "Unknown"}`,
      `- Error Notice: ${dockerStateError || "None"}`,
      `- Engine Socket: ${platformEnv?.docker_endpoint || getDefaultSocketPlaceholder(hostOs)}`,
      `- Docker Server Version: ${systemInfo?.server_version || "N/A"}`,
      `- Docker Root Dir: ${systemInfo?.docker_root_dir || "N/A"}`,
      `- Storage Driver: ${systemInfo?.driver || "N/A"}`,
      ``,
      `## Host Environment`,
      `- Desktop Host: ${platformEnv ? `${platformEnv.os} (${platformEnv.arch})` : hostOs}`,
      `- Engine OS: ${systemInfo?.operating_system || hostOs}`,
      `- Kernel Version: ${systemInfo?.kernel_version || "N/A"}`,
      `- CPU Cores: ${systemInfo?.ncpu || "N/A"}`,
      `- Total Memory: ${systemInfo?.mem_total ? (systemInfo.mem_total / (1024 * 1024 * 1024)).toFixed(2) + " GB" : "N/A"}`,
      ``,
      `## Application Settings`,
      `- Color Scheme: ${mode}`,
      `- Background Polling: ${isPolling ? `Active (${pollingInterval / 1000}s)` : "Disabled"}`,
      `- Host Telemetry: ${enableTelemetry ? "Active (1s interval)" : "Paused"}`,
      `- Destructive Confirmation: ${confirmDestructive ? "Enabled" : "Disabled"}`,
      `- Default Container Shell: ${containerShell}`,
      `- Default Log Tail: ${defaultLogTail} lines`,
      `- Auto-Start on Boot: ${autoStart ? "Enabled" : "Disabled"}`,
    ].join("\n");
  };

  const copyDiagnostics = () => {
    navigator.clipboard.writeText(generateDiagnosticReport());
    setCopiedDiag(true);
    toast.success("Diagnostic report copied to clipboard!");
    setTimeout(() => setCopiedDiag(false), 2000);
  };

  const copyDaemonJson = () => {
    if (!daemonJson) return;
    navigator.clipboard.writeText(daemonJson);
    setCopiedDaemonJson(true);
    toast.success("daemon.json copied to clipboard!");
    setTimeout(() => setCopiedDaemonJson(false), 2000);
  };

  const tabs = [
    { id: "general", label: "General & Appearance", icon: GearIcon },
    { id: "engine", label: "Docker Daemon", icon: CodeIcon },
    { id: "storage", label: "Storage & Cleanup", icon: HardDrivesIcon },
    { id: "tools", label: "Developer Tools", icon: TerminalWindowIcon },
    { id: "help", label: "Help & Diagnostics", icon: QuestionIcon },
  ] as const;

  return (
    <div className="flex flex-col gap-5 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground flex items-center gap-2">
            <SlidersHorizontalIcon className="size-5 text-muted-foreground" weight="duotone" />
            Application & System Settings
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Configure your Docker Lite workspace preferences, daemon integrations, resource management, and diagnostics.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <StatusBadge status={dockerState === "Running" ? "Running" : "Disconnected"} />
          <Badge variant="outline" className="font-mono text-xs tabular-nums">
            v0.2.2
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-3.5 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              Engine Health
            </span>
            <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <span
                className={`size-2 rounded-full ${
                  dockerState === "Running" ? "bg-success" : "bg-destructive"
                }`}
              />
              <span>{dockerState === "Running" ? "Active & Healthy" : "Disconnected"}</span>
            </div>
            <p className="text-[11px] font-mono text-muted-foreground truncate">
              {systemInfo?.server_version ? `v${systemInfo.server_version}` : "Daemon unreachable"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              Polling Frequency
            </span>
            <div className="text-sm font-semibold font-mono tabular-nums text-foreground">
              {isPolling ? `${pollingInterval / 1000}s interval` : "Paused"}
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              {isPolling ? "Dynamic telemetry enabled" : "Manual refresh only"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              Reclaimable Cache
            </span>
            <div className="text-sm font-semibold font-mono tabular-nums text-foreground truncate">
              {formatBytes(totalReclaimable)}
            </div>
            <p className="text-[11px] text-muted-foreground truncate">Dangling images & volumes</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              Active Theme
            </span>
            <div className="text-sm font-semibold text-foreground capitalize flex items-center gap-1.5">
              {mode === "dark" ? (
                <MoonIcon className="size-4 text-info" weight="duotone" />
              ) : (
                <SunIcon className="size-4 text-warning" weight="duotone" />
              )}
              <span>{mode} Mode</span>
            </div>
            <p className="text-[11px] text-muted-foreground truncate">Minimal OKLCH palette</p>
          </CardContent>
        </Card>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as typeof activeTab)}
        className="w-full"
      >
        <TabsList className="w-full justify-start overflow-x-auto max-w-full">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <TabsTrigger key={tab.id} value={tab.id} className="gap-1.5 text-xs">
                <Icon className="size-3.5" weight={activeTab === tab.id ? "fill" : "regular"} />
                <span>{tab.label}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>

      {/* TAB 1: GENERAL & APPEARANCE */}
      <div
        role="tabpanel"
        id="panel-general"
        aria-labelledby="tab-general"
        tabIndex={0}
        hidden={activeTab !== "general"}
        className="flex flex-col gap-5 focus-visible:outline-none"
      >
        <Card>
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <SunIcon className="size-4 text-muted-foreground" weight="duotone" />
              Theme & Presentation
            </CardTitle>
            <CardDescription className="text-xs">
              Customize the visual ergonomics of Docker Lite. Designed to reduce eye strain during extended development sessions.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5">
            <FieldGroup className="gap-4">
              <Field orientation="horizontal" className="justify-between gap-4">
                <FieldContent>
                  <FieldLabel>Appearance Theme</FieldLabel>
                  <FieldDescription>
                    Toggle between high-contrast Dark theme and gentle, glare-free Light theme.
                  </FieldDescription>
                </FieldContent>
                <ToggleGroup
                  type="single"
                  value={mode}
                  onValueChange={(v) => {
                    if (v === "light" || v === "dark") setMode(v);
                  }}
                  variant="outline"
                  size="sm"
                >
                  <ToggleGroupItem value="light" className="gap-1.5 text-xs px-2.5">
                    <SunIcon className="size-3.5" />
                    Light
                  </ToggleGroupItem>
                  <ToggleGroupItem value="dark" className="gap-1.5 text-xs px-2.5">
                    <MoonIcon className="size-3.5" />
                    Dark
                  </ToggleGroupItem>
                </ToggleGroup>
              </Field>

              <Separator />

              <Field orientation="horizontal" className="justify-between gap-4">
                <FieldContent>
                  <FieldLabel>Launch on System Startup</FieldLabel>
                  <FieldDescription>
                    Automatically start Docker Lite in the background when logging into your desktop session.
                  </FieldDescription>
                </FieldContent>
                <Switch checked={autoStart} onCheckedChange={toggleAutoStart} />
              </Field>

              <Separator />

              <Field orientation="horizontal" className="justify-between gap-4">
                <FieldContent>
                  <FieldLabel>Continuous Host Resource Telemetry</FieldLabel>
                  <FieldDescription>
                    Sample host hardware CPU and memory every 1s for uninterrupted resource telemetry across page navigation.
                  </FieldDescription>
                </FieldContent>
                <Switch checked={enableTelemetry} onCheckedChange={setEnableTelemetry} />
              </Field>

              <Separator />

              <Field orientation="horizontal" className="justify-between gap-4">
                <FieldContent>
                  <FieldLabel>Safety Confirmation on Destructive Actions</FieldLabel>
                  <FieldDescription>
                    Require explicit confirmation before permanently removing containers, images, volumes, or networks.
                  </FieldDescription>
                </FieldContent>
                <Switch checked={confirmDestructive} onCheckedChange={setConfirmDestructive} />
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
      </div>

      {/* TAB 2: DOCKER ENGINE & DAEMON */}
      <div
        role="tabpanel"
        id="panel-engine"
        aria-labelledby="tab-engine"
        tabIndex={0}
        hidden={activeTab !== "engine"}
        className="flex flex-col gap-5 focus-visible:outline-none"
      >
        <Card>
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <ArrowsClockwiseIcon className="size-4 text-muted-foreground" weight="duotone" />
              Engine Synchronization & Polling
            </CardTitle>
            <CardDescription className="text-xs">
              Control background polling rates and real-time state synchronization with the Docker daemon.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5">
            <FieldGroup className="gap-4">
              <Field orientation="horizontal" className="justify-between gap-4">
                <FieldContent>
                  <FieldLabel>Background Auto-Refresh</FieldLabel>
                  <FieldDescription>
                    Periodically poll the local Docker daemon for container lifecycle changes, status shifts, and resource statistics.
                  </FieldDescription>
                </FieldContent>
                <Switch checked={isPolling} onCheckedChange={setIsPolling} />
              </Field>

              <Separator />

              <Field orientation="horizontal" className="justify-between gap-4">
                <FieldContent>
                  <FieldLabel>Polling Frequency</FieldLabel>
                  <FieldDescription>
                    Adjust how frequently state is polled. Faster rates give instant updates, while slower rates save battery.
                  </FieldDescription>
                </FieldContent>
                <Select
                  value={pollingInterval.toString()}
                  onValueChange={(val) => setPollingInterval(parseInt(val, 10))}
                  disabled={!isPolling}
                >
                  <SelectTrigger className="w-52 h-8 text-xs">
                    <SelectValue placeholder="Select interval" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="2000" className="text-xs">2 seconds (High Precision)</SelectItem>
                      <SelectItem value="4000" className="text-xs">4 seconds (Balanced - Default)</SelectItem>
                      <SelectItem value="10000" className="text-xs">10 seconds (Battery Saver)</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle className="flex items-center gap-2 text-sm">
                <CodeIcon className="size-4 text-muted-foreground" weight="duotone" />
                Daemon Configuration File (daemon.json)
              </CardTitle>
              <CardDescription className="text-xs">
                Engine configuration located at{" "}
                <code>{platformEnv?.daemon_json_path || getDefaultDaemonJsonPlaceholder(hostOs)}</code>.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={copyDaemonJson}
                disabled={!daemonJson}
              >
                {copiedDaemonJson ? (
                  <CheckIcon data-icon="inline-start" className="text-success" />
                ) : (
                  <CopyIcon data-icon="inline-start" />
                )}
                Copy JSON
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  try {
                    await editDaemonJsonExternal();
                    toast.info("Opened external terminal to edit daemon.json");
                  } catch (e) {
                    toast.error(`Failed to open terminal: ${e}`);
                  }
                }}
              >
                <TerminalWindowIcon data-icon="inline-start" />
                Edit Externally
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-5">
            {daemonJsonError ? (
              <Alert variant="destructive">
                <ShieldWarningIcon />
                <AlertTitle>Notice: Access Restriction or Missing Config</AlertTitle>
                <AlertDescription className="text-xs">
                  <p>{daemonJsonError}</p>
                  <p className="mt-1.5 text-muted-foreground">
                    Accessing{" "}
                    <code>{platformEnv?.daemon_json_path || getDefaultDaemonJsonPlaceholder(hostOs)}</code>{" "}
                    {hostOs === "Linux"
                      ? "typically requires elevated root privileges. Click Edit Externally to open a sudo prompt in your terminal."
                      : "opens in your host editor when clicking Edit Externally (a default config will be created if missing)."}
                  </p>
                </AlertDescription>
              </Alert>
            ) : (
              <div className="bg-terminal text-terminal-foreground border border-terminal-border rounded-lg overflow-hidden">
                <pre className="p-3.5 text-xs font-mono overflow-auto max-h-[260px] leading-relaxed">
                  {daemonJson || "Loading daemon configuration..."}
                </pre>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <CpuIcon className="size-4 text-muted-foreground" weight="duotone" />
              Engine Resource Allocations
            </CardTitle>
            <CardDescription className="text-xs">
              CPU cores, memory ceiling, swap partitions, and virtual disk size.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5">
            <Alert>
              <CpuIcon />
              <AlertTitle className="text-xs font-semibold">Virtualization Host Governance</AlertTitle>
              <AlertDescription className="text-xs">
                Global hardware limits for the Docker daemon (maximum CPU cores, memory limits, and swap) are governed by your host operating system and virtualization provider (systemd limits, WSL2 <code>.wslconfig</code>, Colima, or Docker Desktop). View allocated hardware limits in the{" "}
                <button
                  type="button"
                  onClick={() => navigate("/system-info")}
                  className="text-info hover:underline font-medium inline"
                >
                  System Info Inspector
                </button>.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </div>

      {/* TAB 3: STORAGE & CLEANUP */}
      <div
        role="tabpanel"
        id="panel-storage"
        aria-labelledby="tab-storage"
        tabIndex={0}
        hidden={activeTab !== "storage"}
        className="flex flex-col gap-5 focus-visible:outline-none"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Card>
            <CardContent className="p-3.5 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Image Layers</span>
                <StackIcon className="size-4 text-muted-foreground" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-foreground">
                {formatBytes(totalImageSize)}
              </div>
              <p className="text-[11px] text-muted-foreground tabular-nums">{systemDf?.Images?.length || 0} cached images</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3.5 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Local Volumes</span>
                <HardDrivesIcon className="size-4 text-muted-foreground" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-foreground">
                {formatBytes(totalVolumeSize)}
              </div>
              <p className="text-[11px] text-muted-foreground tabular-nums">{systemDf?.Volumes?.length || 0} active/detached volumes</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3.5 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Build Cache</span>
                <BroomIcon className="size-4 text-muted-foreground" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-foreground">
                {formatBytes(buildCacheSize)}
              </div>
              <p className="text-[11px] text-muted-foreground tabular-nums">{systemDf?.BuildCache?.length || 0} build stages</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-3.5 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Reclaimable Cache</span>
                <TrashIcon className="size-4 text-success" />
              </div>
              <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-success">
                {formatBytes(totalReclaimable)}
              </div>
              <p className="text-[11px] text-muted-foreground">Unreferenced space</p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <BroomIcon className="size-4 text-muted-foreground" weight="duotone" />
              Targeted Resource Cleanups
            </CardTitle>
            <CardDescription className="text-xs">
              Execute safe, isolated cleanup operations targeted specifically at individual resource types. Every action requires deliberate confirmation.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {/* Clean Images */}
            <div className="p-3.5 rounded-lg border border-border bg-muted/20 flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="size-8 rounded-md bg-secondary text-foreground flex items-center justify-center shrink-0">
                    <StackIcon className="size-4" weight="duotone" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-xs text-foreground">Clean Only Images</h4>
                    <p className="text-[11px] text-muted-foreground font-mono">docker image prune</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Remove dangling untagged layers or all unreferenced images not associated with running containers.
                </p>
              </div>
              <div className="flex gap-2 pt-2 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isExecutingPrune}
                  onClick={() => setActiveConfirmation({
                    target: "image",
                    all: false,
                    title: "Prune Dangling Images?",
                    description: "This will remove all untagged, dangling intermediate image layers from local cache.",
                    warningNotice: "Tagged images and images used by existing containers will not be affected.",
                    command: "docker image prune -f",
                  })}
                  className="flex-1"
                  title="Prune dangling untagged images only"
                >
                  Dangling Only
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={isExecutingPrune}
                  onClick={() => setActiveConfirmation({
                    target: "image",
                    all: true,
                    title: "Prune All Unused Images?",
                    description: "This will remove all images that are not actively associated with at least one existing container.",
                    warningNotice: "Any unreferenced tagged images will be erased from local cache and must be re-pulled.",
                    command: "docker image prune -a -f",
                  })}
                  className="flex-1"
                  title="Prune all unreferenced images (-a)"
                >
                  All Unused (-a)
                </Button>
              </div>
            </div>

            {/* Clean Volumes */}
            <div className="p-3.5 rounded-lg border border-border bg-muted/20 flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="size-8 rounded-md bg-secondary text-foreground flex items-center justify-center shrink-0">
                    <HardDrivesIcon className="size-4" weight="duotone" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-xs text-foreground">Clean Only Volumes</h4>
                    <p className="text-[11px] text-muted-foreground font-mono">docker volume prune</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Reclaim storage by removing detached anonymous or named storage volumes not mounted to containers.
                </p>
              </div>
              <div className="flex gap-2 pt-2 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isExecutingPrune}
                  onClick={() => setActiveConfirmation({
                    target: "volume",
                    all: false,
                    title: "Prune Anonymous Volumes?",
                    description: "This will remove all anonymous local volumes not mounted to at least one container.",
                    warningNotice: "Named volumes will remain untouched.",
                    command: "docker volume prune -f",
                  })}
                  className="flex-1"
                  title="Prune anonymous unused volumes"
                >
                  Anonymous
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={isExecutingPrune}
                  onClick={() => setActiveConfirmation({
                    target: "volume",
                    all: true,
                    title: "Prune All Unused Volumes?",
                    description: "This will permanently remove all detached anonymous and named storage volumes.",
                    warningNotice: "Data stored in detached volumes will be permanently erased and cannot be recovered.",
                    command: "docker volume prune -a -f",
                  })}
                  className="flex-1"
                  title="Prune all unused named & anonymous volumes (-a)"
                >
                  All Unused (-a)
                </Button>
              </div>
            </div>

            {/* Clean Build Cache */}
            <div className="p-3.5 rounded-lg border border-border bg-muted/20 flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="size-8 rounded-md bg-secondary text-foreground flex items-center justify-center shrink-0">
                    <CodeIcon className="size-4" weight="duotone" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-xs text-foreground">Clean Build Cache</h4>
                    <p className="text-[11px] text-muted-foreground font-mono">docker builder prune</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Clear BuildKit build cache stages and temporary intermediate compilation artifacts.
                </p>
              </div>
              <div className="pt-2 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isExecutingPrune}
                  onClick={() => setActiveConfirmation({
                    target: "builder",
                    all: true,
                    title: "Prune All Build Cache?",
                    description: "This will clear all BuildKit cached compilation stages and temporary build layers.",
                    warningNotice: "Subsequent Dockerfile builds may take longer as cache layers are rebuilt.",
                    command: "docker builder prune -a -f",
                  })}
                  className="w-full"
                >
                  <BroomIcon data-icon="inline-start" />
                  Prune All Build Cache (-a)
                </Button>
              </div>
            </div>

            {/* Clean Containers */}
            <div className="p-3.5 rounded-lg border border-border bg-muted/20 flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="size-8 rounded-md bg-secondary text-foreground flex items-center justify-center shrink-0">
                    <CubeIcon className="size-4" weight="duotone" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-xs text-foreground">Clean Containers</h4>
                    <p className="text-[11px] text-muted-foreground font-mono">docker container prune</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Remove all stopped containers in <code>exited</code>, <code>dead</code>, or <code>created</code> states.
                </p>
              </div>
              <div className="pt-2 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isExecutingPrune}
                  onClick={() => setActiveConfirmation({
                    target: "container",
                    all: false,
                    title: "Prune Stopped Containers?",
                    description: "This will delete all containers currently in exited, dead, or created states.",
                    warningNotice: "Running containers will NOT be stopped or removed.",
                    command: "docker container prune -f",
                  })}
                  className="w-full"
                >
                  <TrashIcon data-icon="inline-start" />
                  Prune Stopped Containers
                </Button>
              </div>
            </div>

            {/* Clean Networks */}
            <div className="p-3.5 rounded-lg border border-border bg-muted/20 flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="size-8 rounded-md bg-secondary text-foreground flex items-center justify-center shrink-0">
                    <ShareNetworkIcon className="size-4" weight="duotone" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-xs text-foreground">Clean Networks</h4>
                    <p className="text-[11px] text-muted-foreground font-mono">docker network prune</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Remove all custom user-defined network bridges not attached to at least one container.
                </p>
              </div>
              <div className="pt-2 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isExecutingPrune}
                  onClick={() => setActiveConfirmation({
                    target: "network",
                    all: false,
                    title: "Prune Unused Networks?",
                    description: "This will remove all user-defined bridge networks not connected to any active container.",
                    warningNotice: "Default Docker networks (bridge, host, none) are preserved.",
                    command: "docker network prune -f",
                  })}
                  className="w-full"
                >
                  <ShareNetworkIcon data-icon="inline-start" />
                  Prune Unused Networks
                </Button>
              </div>
            </div>

            {/* Full System Prune Card */}
            <div className="p-3.5 rounded-lg border border-destructive/30 bg-destructive/5 flex flex-col justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="size-8 rounded-md bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
                    <ShieldWarningIcon className="size-4" weight="duotone" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-xs text-foreground">Full System Prune</h4>
                    <p className="text-[11px] text-muted-foreground font-mono">docker system prune -a --volumes</p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Comprehensive engine purge: cleans stopped containers, dangling images, unused volumes, and build layers.
                </p>
              </div>
              <div className="pt-2 border-t border-destructive/20">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={isExecutingPrune}
                  onClick={() => setActiveConfirmation({
                    target: "system",
                    all: true,
                    volumes: true,
                    title: "Execute Full System Prune?",
                    description: "This performs a complete purge of stopped containers, unused networks, dangling & unused images, and detached volumes.",
                    warningNotice: "Active running containers will remain safe, but all unreferenced resources will be permanently removed.",
                    command: "docker system prune -a --volumes -f",
                  })}
                  className="w-full"
                >
                  <BroomIcon data-icon="inline-start" />
                  Execute Full Prune
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {pruneOutput && (
          <Card>
            <CardHeader className="px-3.5 py-2.5 bg-muted/40 border-b border-border flex-row items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TerminalWindowIcon className="size-4 text-muted-foreground" />
                <span className="font-semibold text-xs text-foreground">Docker Engine Execution Output</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard.writeText(pruneOutput);
                    setCopiedOutput(true);
                    toast.success("Output copied!");
                    setTimeout(() => setCopiedOutput(false), 2000);
                  }}
                  className="h-6 text-[11px] px-2"
                >
                  {copiedOutput ? <CheckIcon data-icon="inline-start" className="text-success" /> : <CopyIcon data-icon="inline-start" />}
                  Copy
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPruneOutput(null)}
                  className="h-6 text-[11px] px-2 text-muted-foreground hover:text-foreground"
                >
                  Dismiss
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0 bg-terminal text-terminal-foreground">
              <pre className="p-3.5 text-xs font-mono overflow-auto max-h-[240px] whitespace-pre-wrap leading-relaxed">
                {pruneOutput}
              </pre>
            </CardContent>
          </Card>
        )}
      </div>

      {/* TAB 4: DEVELOPER TOOLS */}
      <div
        role="tabpanel"
        id="panel-tools"
        aria-labelledby="tab-tools"
        tabIndex={0}
        hidden={activeTab !== "tools"}
        className="flex flex-col gap-5 focus-visible:outline-none"
      >
        <Card>
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <TerminalWindowIcon className="size-4 text-muted-foreground" weight="duotone" />
              Terminal & CLI Integration
            </CardTitle>
            <CardDescription className="text-xs">
              Fine-tune default execution environments, container shell spawning, and log inspection parameters.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5">
            <FieldGroup className="gap-4">
              <Field orientation="horizontal" className="justify-between gap-4">
                <FieldContent>
                  <FieldLabel>Default Container Interactive Shell</FieldLabel>
                  <FieldDescription>
                    The primary shell executable invoked when launching external terminals or running container exec commands.
                  </FieldDescription>
                </FieldContent>
                <Select value={containerShell} onValueChange={setContainerShell}>
                  <SelectTrigger className="w-56 h-8 text-xs">
                    <SelectValue placeholder="Select shell" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="default" className="text-xs">Smart Fallback (bash || sh)</SelectItem>
                      <SelectItem value="bash" className="text-xs">GNU Bash (/bin/bash)</SelectItem>
                      <SelectItem value="sh" className="text-xs">POSIX Shell (/bin/sh)</SelectItem>
                      <SelectItem value="zsh" className="text-xs">Zsh (/bin/zsh)</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <Separator />

              <Field orientation="horizontal" className="justify-between gap-4">
                <FieldContent>
                  <FieldLabel>Default Log Tail Buffer</FieldLabel>
                  <FieldDescription>
                    Initial line count retrieved when opening container logs or daemon log inspectors.
                  </FieldDescription>
                </FieldContent>
                <Select
                  value={defaultLogTail.toString()}
                  onValueChange={(val) => setDefaultLogTail(parseInt(val, 10))}
                >
                  <SelectTrigger className="w-56 h-8 text-xs">
                    <SelectValue placeholder="Select line count" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="50" className="text-xs">50 lines</SelectItem>
                      <SelectItem value="150" className="text-xs">150 lines (Default)</SelectItem>
                      <SelectItem value="300" className="text-xs">300 lines</SelectItem>
                      <SelectItem value="500" className="text-xs">500 lines</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              <Separator />

              <Field orientation="horizontal" className="justify-between gap-4">
                <FieldContent>
                  <FieldLabel>Auto-Detected External Terminals</FieldLabel>
                  <FieldDescription>
                    Supported host terminals across Windows (Windows Terminal, cmd), macOS (Terminal.app), and Linux (GNOME Terminal, Konsole, xterm).
                  </FieldDescription>
                </FieldContent>
                <Badge variant="outline" className="font-mono text-xs px-2.5 py-1">
                  Auto-Resolving
                </Badge>
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>
      </div>

      {/* TAB 5: HELP & INFO & DIAGNOSTICS */}
      <div
        role="tabpanel"
        id="panel-help"
        aria-labelledby="tab-help"
        tabIndex={0}
        hidden={activeTab !== "help"}
        className="flex flex-col gap-5 focus-visible:outline-none"
      >
        <Card>
          <CardHeader className="border-b border-border pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <CardTitle className="flex items-center gap-2 text-sm">
                <InfoIcon className="size-4 text-muted-foreground" weight="duotone" />
                About Docker Lite
              </CardTitle>
              <CardDescription className="text-xs">
                Next-generation native desktop container studio built on Tauri v2 and Rust.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={copyDiagnostics}
              className="shrink-0"
            >
              {copiedDiag ? (
                <CheckIcon data-icon="inline-start" className="text-success" />
              ) : (
                <CopyIcon data-icon="inline-start" />
              )}
              {copiedDiag ? "Copied Report" : "Copy Diagnostic Report"}
            </Button>
          </CardHeader>
          <CardContent className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-border bg-muted/20 flex flex-col gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-semibold">Engine Stack</span>
              <p className="font-medium text-foreground">Tauri 2.0 • Rust Bollard • Tokio</p>
            </div>
            <div className="p-3 rounded-lg border border-border bg-muted/20 flex flex-col gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-semibold">Frontend Architecture</span>
              <p className="font-medium text-foreground">React 19 • TypeScript • Tailwind v4</p>
            </div>
            <div className="p-3 rounded-lg border border-border bg-muted/20 flex flex-col gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-semibold">Engine Socket / Pipe</span>
              <p
                className="font-mono text-foreground truncate"
                title={platformEnv?.docker_endpoint || getDefaultSocketPlaceholder(hostOs)}
              >
                {platformEnv?.docker_endpoint || getDefaultSocketPlaceholder(hostOs)}
              </p>
            </div>
            <div className="p-3 rounded-lg border border-border bg-muted/20 flex flex-col gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-semibold">Server Version</span>
              <p className="font-mono text-foreground">{systemInfo?.server_version || "Unavailable"}</p>
            </div>
            <div className="p-3 rounded-lg border border-border bg-muted/20 flex flex-col gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-semibold">Operating System</span>
              <p className="font-mono text-foreground">
                {systemInfo?.operating_system || (platformEnv ? `${platformEnv.os} (${platformEnv.arch})` : hostOs)}
              </p>
            </div>
            <div className="p-3 rounded-lg border border-border bg-muted/20 flex flex-col gap-1">
              <span className="text-[10px] text-muted-foreground uppercase font-semibold">Kernel Release</span>
              <p className="font-mono text-foreground truncate">{systemInfo?.kernel_version || "Linux Kernel"}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <KeyboardIcon className="size-4 text-muted-foreground" weight="duotone" />
              Keyboard Navigation & Shortcuts
            </CardTitle>
            <CardDescription className="text-xs">
              Essential keyboard shortcuts and navigation patterns for high productivity.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/20">
              <span className="text-muted-foreground">Open Quick Command Palette</span>
              <Kbd>{formatShortcut("K")}</Kbd>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/20">
              <span className="text-muted-foreground">Collapse / Expand Sidebar</span>
              <Kbd>{formatShortcut("B")}</Kbd>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/20">
              <span className="text-muted-foreground">Focus Filter / Search Input</span>
              <Kbd>Tab</Kbd>
            </div>
            <div className="flex items-center justify-between p-2.5 rounded-lg border border-border bg-muted/20">
              <span className="text-muted-foreground">Close Active Modal or Sheet</span>
              <Kbd>Esc</Kbd>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className="flex items-center gap-2 text-sm">
              <QuestionIcon className="size-4 text-muted-foreground" weight="duotone" />
              Troubleshooting Common Docker Issues
            </CardTitle>
            <CardDescription className="text-xs">
              Quick fixes and diagnostic commands for common daemon and networking problems.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 flex flex-col gap-3">
            {getPlatformTroubleshooting(hostOs).map((item) => (
              <div key={item.title} className="p-3.5 rounded-lg border border-border bg-muted/20 flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <span className="size-1.5 rounded-full bg-info shrink-0" />
                  {item.title}
                </div>
                <p className="text-xs text-muted-foreground">{item.desc}</p>
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-md bg-terminal text-terminal-foreground font-mono text-[11px] border border-terminal-border">
                  <code>{item.cmd}</code>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => {
                      navigator.clipboard.writeText(item.copyCmd);
                      toast.success("Command copied!");
                    }}
                    title="Copy command"
                  >
                    <CopyIcon />
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Button
            variant="outline"
            onClick={() => navigate("/logs")}
            className="h-12 justify-start gap-2.5 px-3 text-xs"
          >
            <TerminalWindowIcon className="size-4 text-muted-foreground shrink-0" />
            <div className="text-left">
              <p className="font-semibold text-foreground">Daemon Logs</p>
              <p className="text-[10px] text-muted-foreground">Stream real-time log output</p>
            </div>
          </Button>

          <Button
            variant="outline"
            onClick={() => navigate("/events")}
            className="h-12 justify-start gap-2.5 px-3 text-xs"
          >
            <PulseIcon className="size-4 text-muted-foreground shrink-0" />
            <div className="text-left">
              <p className="font-semibold text-foreground">Docker Events</p>
              <p className="text-[10px] text-muted-foreground">Audit event stream buffer</p>
            </div>
          </Button>

          <Button
            variant="outline"
            onClick={() => navigate("/system-info")}
            className="h-12 justify-start gap-2.5 px-3 text-xs"
          >
            <InfoIcon className="size-4 text-muted-foreground shrink-0" />
            <div className="text-left">
              <p className="font-semibold text-foreground">System Info</p>
              <p className="text-[10px] text-muted-foreground">Inspect engine parameters</p>
            </div>
          </Button>

          <Button
            variant="outline"
            onClick={() => window.open("https://docs.docker.com", "_blank")}
            className="h-12 justify-start gap-2.5 px-3 text-xs"
          >
            <BookOpenIcon className="size-4 text-muted-foreground shrink-0" />
            <div className="text-left">
              <p className="font-semibold text-foreground">Official Docs</p>
              <p className="text-[10px] text-muted-foreground">Docker engine reference</p>
            </div>
          </Button>
        </div>
      </div>

      <AlertDialog open={!!activeConfirmation} onOpenChange={(open) => !open && setActiveConfirmation(null)}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <ShieldWarningIcon className="size-5" />
              {activeConfirmation?.title}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="flex flex-col gap-3 text-xs leading-relaxed text-muted-foreground pt-1">
                <p>{activeConfirmation?.description}</p>
                {activeConfirmation?.warningNotice && (
                  <Alert>
                    <AlertDescription className="text-xs font-medium text-foreground">
                      {activeConfirmation.warningNotice}
                    </AlertDescription>
                  </Alert>
                )}
                <div className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-terminal font-mono text-[11px] border border-terminal-border text-terminal-foreground">
                  <span className="text-info font-bold select-none">$</span>
                  <code className="truncate">{activeConfirmation?.command}</code>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel disabled={isExecutingPrune} className="text-xs">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleConfirmPrune();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 text-xs"
              disabled={isExecutingPrune}
            >
              {isExecutingPrune ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Pruning...
                </>
              ) : (
                <>
                  <TrashIcon data-icon="inline-start" />
                  Confirm & Prune
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
