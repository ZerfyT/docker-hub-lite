import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowsClockwiseIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  SunIcon,
} from "@phosphor-icons/react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatShortcut } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useStore } from "@/store/useStore";
import { toast } from "sonner";

interface HeaderProps {
  onOpenCommandPalette: () => void;
}

const ROUTE_TITLES: Record<string, string> = {
  dashboard: "Dashboard",
  containers: "Containers",
  images: "Images",
  volumes: "Volumes",
  networks: "Networks",
  builds: "Builds",
  stacks: "Compose Stacks",
  starters: "Dev Starters",
  ports: "Port Forwarding",
  topology: "Network Map",
  registries: "Registries",
  events: "Event Log",
  logs: "Logs",
  "system-info": "System Info",
  settings: "App Settings",
};

export function Header({ onOpenCommandPalette }: HeaderProps) {
  const dockerState = useStore((s) => s.dockerState);
  const dockerStateError = useStore((s) => s.dockerStateError);
  const containers = useStore((s) => s.containers);
  const buildHistory = useStore((s) => s.buildHistory);
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const fetchFastData = useStore((s) => s.fetchFastData);
  const fetchSystemInfo = useStore((s) => s.fetchSystemInfo);
  const fetchSystemDf = useStore((s) => s.fetchSystemDf);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const location = useLocation();
  const segments = location.pathname.split("/").filter(Boolean);
  const firstSeg = segments[0] || "dashboard";
  const secondSeg = segments[1];

  const isContainerDetail = firstSeg === "containers" && Boolean(secondSeg);
  const matchedContainer = isContainerDetail
    ? containers.find((c) => c.Id === secondSeg)
    : undefined;
  const containerLabel =
    matchedContainer?.Names?.[0]?.replace(/^\//, "") ||
    (secondSeg ? secondSeg.slice(0, 12) : "");

  const isBuildDetail = firstSeg === "builds" && Boolean(secondSeg);
  const matchedBuild = isBuildDetail
    ? buildHistory.find((b) => {
        const parts = (b.ref || "").split("/").filter(Boolean);
        const tail = parts[parts.length - 1] || b.ref;
        return tail === secondSeg || b.ref === secondSeg;
      })
    : undefined;
  const buildLabel =
    matchedBuild?.name ||
    (secondSeg ? secondSeg.slice(0, 12) : "");

  const currentTitle = ROUTE_TITLES[firstSeg] || firstSeg;
  const isRunning = dockerState === "Running";

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.allSettled([fetchFastData(), fetchSystemInfo(), fetchSystemDf()]);
      toast.success("Engine state refreshed");
    } catch {
      toast.error("Failed to refresh state");
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  return (
    <header className="h-12 flex items-center justify-between px-4 border-b border-border bg-background sticky top-0 z-30 select-none shrink-0 gap-3">
      <div className="flex items-center gap-2.5 flex-1 min-w-0">
        <Tooltip>
          <TooltipTrigger asChild>
            <SidebarTrigger className="size-7 text-muted-foreground hover:text-foreground" />
          </TooltipTrigger>
          <TooltipContent>Toggle Sidebar ({formatShortcut("B", true)})</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="h-4" />

        <Breadcrumb className="min-w-0">
          <BreadcrumbList className="flex-nowrap">
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link
                  to="/dashboard"
                  className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  Docker Lite
                </Link>
              </BreadcrumbLink>
            </BreadcrumbItem>

            <BreadcrumbSeparator className="text-muted-foreground/40" />

            {isContainerDetail ? (
              <>
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link
                      to="/containers"
                      className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Containers
                    </Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="text-muted-foreground/40" />
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage className="text-xs font-semibold text-foreground truncate max-w-[220px]">
                    {containerLabel}
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </>
            ) : isBuildDetail ? (
              <>
                <BreadcrumbItem>
                  <BreadcrumbLink asChild>
                    <Link
                      to="/builds"
                      className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Builds
                    </Link>
                  </BreadcrumbLink>
                </BreadcrumbItem>
                <BreadcrumbSeparator className="text-muted-foreground/40" />
                <BreadcrumbItem className="min-w-0">
                  <BreadcrumbPage className="text-xs font-semibold text-foreground truncate max-w-[260px]">
                    {buildLabel}
                  </BreadcrumbPage>
                </BreadcrumbItem>
              </>
            ) : (
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbPage className="text-xs font-semibold text-foreground truncate">
                  {currentTitle}
                </BreadcrumbPage>
              </BreadcrumbItem>
            )}
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      <div className="flex items-center justify-end gap-1.5 shrink-0">
        <Button
          variant="outline"
          size="sm"
          onClick={onOpenCommandPalette}
          className="h-7 gap-2 px-2.5 text-xs text-muted-foreground font-normal hidden sm:inline-flex"
          aria-label="Open quick command palette"
        >
          <MagnifyingGlassIcon data-icon="inline-start" />
          <span>Quick jump...</span>
          <Kbd className="text-[10px]">{formatShortcut("K", true)}</Kbd>
        </Button>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Refresh Engine State"
            >
              <ArrowsClockwiseIcon className={cn(isRefreshing && "animate-spin text-info")} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Refresh Engine State</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setMode(mode === "dark" ? "light" : "dark")}
              className="text-muted-foreground hover:text-foreground"
              aria-label={`Switch to ${mode === "dark" ? "Light" : "Dark"} mode`}
            >
              {mode === "dark" ? (
                <SunIcon className="text-warning" weight="fill" />
              ) : (
                <MoonIcon weight="fill" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {mode === "dark" ? "Switch to Light mode" : "Switch to Dark mode"}
          </TooltipContent>
        </Tooltip>

        <StatusBadge
          status={isRunning ? "Running" : "Disconnected"}
          title={
            dockerStateError ||
            (isRunning ? "Docker Daemon is active" : "Docker Daemon is disconnected")
          }
        />
      </div>
    </header>
  );
}
