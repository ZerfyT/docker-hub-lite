import { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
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
  CaretLeftIcon,
  CubeIcon,
  FileTextIcon,
  MagnifyingGlassIcon,
  HardDrivesIcon,
  TerminalWindowIcon,
  FolderOpenIcon,
  ChartLineUpIcon,
  SquareIcon,
  PlayIcon,
  PauseIcon,
  ArrowClockwiseIcon,
  TrashIcon,
  KeyIcon,
  CopyIcon,
} from "@phosphor-icons/react";

import { LogsTab } from "./details-tabs/LogsTab";
import { InspectTab } from "./details-tabs/InspectTab";
import { BindMountsTab } from "./details-tabs/BindMountsTab";
import { StatsTab } from "./details-tabs/StatsTab";
import { ExecTab } from "./details-tabs/ExecTab";
import { FilesTab } from "./details-tabs/FilesTab";
import { EnvTab } from "./details-tabs/EnvTab";

export function ContainerDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const defaultTab = searchParams.get("tab") || "logs";

  const [inspectData, setInspectData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  const fetchDetails = async () => {
    if (!id) return;
    try {
      const rawInspect = await invoke<string>("inspect_container", { id });
      setInspectData(JSON.parse(rawInspect));
    } catch (error) {
      console.error("Failed to inspect container", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDetails();
    const interval = setInterval(fetchDetails, 5000);
    return () => clearInterval(interval);
  }, [id]);

  if (loading || !inspectData) {
    return (
      <div className="p-12 flex flex-col items-center justify-center gap-3 text-muted-foreground animate-pulse">
        <CubeIcon className="w-8 h-8 text-primary animate-spin" />
        <span className="text-sm font-medium">Loading container inspector...</span>
      </div>
    );
  }

  const isRunning = inspectData.State?.Running;
  const isPaused = inspectData.State?.Paused;
  const shortId = id?.substring(0, 12);
  const name = inspectData.Name?.replace("/", "") || "Unnamed";
  const image = inspectData.Config?.Image;

  const runAction = async (action: string) => {
    if (!id) return;
    try {
      await invoke(action, { id });
      if (action === "remove_container") {
        toast.success(`Success: ${action}`);
        navigate("/containers");
      } else {
        toast.success(`Success: ${action}`);
        await fetchDetails();
      }
    } catch (error) {
      const msg = `Error: Failed to ${action}, ${error}`;
      console.error(msg);
      toast.error(msg);
    }
  };

  const tabs = [
    { id: "logs", label: "Live Logs", icon: FileTextIcon },
    { id: "env", label: "Environment", icon: KeyIcon },
    { id: "stats", label: "Telemetry & Stats", icon: ChartLineUpIcon },
    { id: "files", label: "Filesystem", icon: FolderOpenIcon },
    { id: "exec", label: "Terminal Exec", icon: TerminalWindowIcon },
    { id: "binds", label: "Mounts & Volumes", icon: HardDrivesIcon },
    { id: "inspect", label: "Raw JSON", icon: MagnifyingGlassIcon },
  ];

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[460px] gap-4">
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg border border-border bg-card">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => navigate("/containers")}
            title="Back to containers"
          >
            <CaretLeftIcon />
          </Button>

          <div className="size-9 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
            <CubeIcon className="size-5" weight="duotone" />
          </div>

          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                {name}
              </h2>
              <StatusBadge status={isRunning ? "running" : isPaused ? "paused" : "exited"} />
            </div>

            <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground tabular-nums">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(shortId || "");
                  toast.success("Container ID copied");
                }}
                className="hover:text-foreground hover:underline flex items-center gap-1"
                title="Copy container ID"
              >
                <span>{shortId}</span>
                <CopyIcon className="size-3 opacity-60" />
              </button>
              <span>•</span>
              <span className="bg-muted px-1.5 py-0.5 rounded border border-border text-[11px] truncate max-w-[200px]">
                {image}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-lg border border-border self-start sm:self-auto">
          {isRunning ? (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10"
              onClick={() => runAction("stop_container")}
              title="Stop container"
            >
              <SquareIcon data-icon="inline-start" weight="fill" />
              <span className="hidden sm:inline">Stop</span>
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-success hover:text-success hover:bg-success/10"
              onClick={() => runAction("start_container")}
              title="Start container"
            >
              <PlayIcon data-icon="inline-start" weight="fill" />
              <span className="hidden sm:inline">Start</span>
            </Button>
          )}

          {isRunning && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => runAction("pause_container")}
              title="Pause container"
            >
              <PauseIcon data-icon="inline-start" weight="fill" />
              <span className="hidden sm:inline">Pause</span>
            </Button>
          )}

          {isPaused && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => runAction("unpause_container")}
              title="Unpause container"
            >
              <PlayIcon data-icon="inline-start" weight="fill" />
              <span className="hidden sm:inline">Resume</span>
            </Button>
          )}

          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => runAction("restart_container")}
            title="Restart container"
          >
            <ArrowClockwiseIcon data-icon="inline-start" />
            <span className="hidden sm:inline">Restart</span>
          </Button>

          {isRunning && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={async () => {
                try {
                  await invoke("open_container_terminal", { id });
                  toast.info("Opening terminal session...");
                } catch (e) {
                  toast.error(`Failed to open terminal: ${e}`);
                }
              }}
              title="Open host shell connected to container"
            >
              <TerminalWindowIcon data-icon="inline-start" />
              <span className="hidden sm:inline">Terminal</span>
            </Button>
          )}

          <Button
            size="icon-sm"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            onClick={() => setShowDeleteDialog(true)}
            title="Delete container"
          >
            <TrashIcon />
          </Button>
        </div>
      </div>

      <Tabs
        value={defaultTab}
        onValueChange={(value) => setSearchParams({ tab: value })}
        className="flex-1 min-h-0 flex flex-col gap-3"
      >
        <TabsList className="shrink-0 w-full justify-start overflow-x-auto">
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id} className="gap-1.5 text-xs">
              <tab.icon className="size-3.5" weight={defaultTab === tab.id ? "fill" : "regular"} />
              <span>{tab.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="flex-1 min-h-0 overflow-hidden rounded-lg border border-border bg-card">
          {defaultTab === "logs" && <LogsTab containerId={id!} containerName={name} />}
          {defaultTab === "env" && <EnvTab envList={inspectData?.Config?.Env || []} />}
          {defaultTab === "stats" && <StatsTab containerId={id!} isRunning={isRunning} />}
          {defaultTab === "files" && <FilesTab containerId={id!} isRunning={isRunning} />}
          {defaultTab === "exec" && <ExecTab containerId={id!} isRunning={isRunning} />}
          {defaultTab === "binds" && <BindMountsTab mounts={inspectData?.Mounts || []} />}
          {defaultTab === "inspect" && <InspectTab inspectData={inspectData} containerName={name} />}
        </div>
      </Tabs>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Container {name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the container. Any container-internal data not mounted to a persistent volume will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              onClick={() => runAction("remove_container")}
            >
              Delete Container
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
