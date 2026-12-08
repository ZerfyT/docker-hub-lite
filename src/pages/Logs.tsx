import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  CubeIcon,
  ArrowsClockwiseIcon,
  MagnifyingGlassIcon,
  CopyIcon,
  DownloadSimpleIcon,
  XIcon,
  PulseIcon,
  PauseIcon,
  PlayIcon,
  TrashIcon,
  StarIcon,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import { useStore } from "@/store/useStore";
import { toast } from "sonner";
import { buildExportTimestamp, exportTextFile, sanitizeFilenamePart } from "@/lib/exportFile";
import { getLogLineStyle, highlightSearchMatch } from "@/lib/logUtils";

const MAX_LOG_LINES = 1000;
const PINNED_CONTAINERS_KEY = "docker-lite-pinned-log-containers";
let nextLogSession = 1;

function getContainerDisplayName(c: { Id: string; Names?: string[] }): string {
  return c.Names?.[0]?.replace(/^\//, "") || c.Id.substring(0, 12);
}

function loadPinnedContainers(): string[] {
  try {
    const raw = localStorage.getItem(PINNED_CONTAINERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function Logs() {
  const containers = useStore((s) => s.containers);
  const dockerState = useStore((s) => s.dockerState);
  const defaultLogTail = useStore((s) => s.defaultLogTail);

  const [selectedContainer, setSelectedContainer] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [isLive, setIsLive] = useState(true);
  const [streamNonce, setStreamNonce] = useState(0);
  const [pinnedNames, setPinnedNames] = useState<string[]>(loadPinnedContainers);

  const logScrollAreaRef = useRef<HTMLDivElement>(null);
  const pendingLinesRef = useRef<string[]>([]);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runningCount = containers.filter((c) => c.State === "running").length;

  const pinnedSet = useMemo(() => new Set(pinnedNames), [pinnedNames]);

  const { pinnedContainers, unpinnedContainers, sortedContainers } = useMemo(() => {
    const pinned: typeof containers = [];
    const unpinned: typeof containers = [];
    for (const c of containers) {
      if (pinnedSet.has(getContainerDisplayName(c))) {
        pinned.push(c);
      } else {
        unpinned.push(c);
      }
    }
    return {
      pinnedContainers: pinned,
      unpinnedContainers: unpinned,
      sortedContainers: [...pinned, ...unpinned],
    };
  }, [containers, pinnedSet]);

  const togglePinContainer = useCallback((name: string) => {
    setPinnedNames((prev) => {
      const exists = prev.includes(name);
      const next = exists ? prev.filter((item) => item !== name) : [...prev, name];
      try {
        localStorage.setItem(PINNED_CONTAINERS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Auto-select initial container (prefer pinned/running container) or recover if removed
  useEffect(() => {
    if (sortedContainers.length === 0) {
      if (selectedContainer !== null) {
        setSelectedContainer(null);
        setLogs([]);
      }
      return;
    }

    const exists = selectedContainer && sortedContainers.some((c) => c.Id === selectedContainer);
    if (!exists) {
      const firstRunning = sortedContainers.find((c) => c.State === "running");
      setSelectedContainer((firstRunning || sortedContainers[0]).Id);
    }
  }, [sortedContainers, selectedContainer]);

  const fetchLogsSnapshot = useCallback(
    async (containerId: string) => {
      setIsRefreshing(true);
      try {
        const logData = await invoke<string>("get_container_logs", {
          id: containerId,
          tail: String(defaultLogTail || 150),
          timestamps: false,
        });
        const lines = logData
          .split("\n")
          .map((line) => line.trimEnd())
          .filter((line) => line.trim().length > 0)
          .slice(-MAX_LOG_LINES);
        setLogs(lines);
      } catch (error) {
        console.error("Failed to fetch logs:", error);
        setLogs([`Error fetching logs: ${error}`]);
      } finally {
        setIsRefreshing(false);
      }
    },
    [defaultLogTail]
  );

  // Real-time log streaming for the selected container
  useEffect(() => {
    if (!selectedContainer) return;

    if (!isLive) {
      return;
    }

    let cancelled = false;
    const sessionId = nextLogSession++;
    pendingLinesRef.current = [];
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }

    setLogs([]);
    setIsRefreshing(true);

    const flushPending = () => {
      flushTimerRef.current = null;
      if (cancelled || pendingLinesRef.current.length === 0) return;
      const batch = pendingLinesRef.current;
      pendingLinesRef.current = [];
      setLogs((prev) => {
        const combined = [...prev, ...batch];
        return combined.length > MAX_LOG_LINES ? combined.slice(-MAX_LOG_LINES) : combined;
      });
    };

    let unlistenLogs: (() => void) | undefined;
    let unlistenEvents: (() => void) | undefined;

    const startStream = async () => {
      try {
        const unlistenFn = await listen<string>(`container-log-stream-${selectedContainer}`, (event) => {
          if (cancelled) return;
          const newLines = event.payload
            .split("\n")
            .map((l) => l.trimEnd())
            .filter((l) => l.trim().length > 0);
          if (newLines.length === 0) return;

          pendingLinesRef.current.push(...newLines);
          if (!flushTimerRef.current) {
            flushTimerRef.current = setTimeout(flushPending, 50);
          }
        });

        if (cancelled) {
          unlistenFn();
          return;
        }
        unlistenLogs = unlistenFn;

        // Re-attach stream if the container restarts while viewing logs
        const unlistenEvt = await listen<any>("docker-event", (event) => {
          if (cancelled) return;
          const payload = event.payload;
          const actorId = payload?.Actor?.ID || payload?.id;
          const action = payload?.Action || payload?.status;
          if (actorId === selectedContainer && (action === "start" || action === "restart")) {
            setStreamNonce((n) => n + 1);
          }
        });

        if (cancelled) {
          unlistenEvt();
          return;
        }
        unlistenEvents = unlistenEvt;

        await invoke("stream_container_logs", {
          id: selectedContainer,
          tail: String(defaultLogTail || 150),
          timestamps: false,
          sessionId,
        });

        if (cancelled) {
          invoke("stop_container_log_stream", { id: selectedContainer, sessionId }).catch(() => {});
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Failed to stream container logs:", error);
          fetchLogsSnapshot(selectedContainer);
        }
      } finally {
        if (!cancelled) {
          setIsRefreshing(false);
        }
      }
    };

    startStream();

    return () => {
      cancelled = true;
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingLinesRef.current = [];
      if (unlistenLogs) unlistenLogs();
      if (unlistenEvents) unlistenEvents();
      invoke("stop_container_log_stream", { id: selectedContainer, sessionId }).catch(() => {});
    };
  }, [selectedContainer, isLive, streamNonce, defaultLogTail, fetchLogsSnapshot]);

  // When paused on a container switch or toggled to pause with empty buffer, load snapshot
  const handleSelectContainer = (id: string) => {
    setSelectedContainer(id);
    if (!isLive) {
      fetchLogsSnapshot(id);
    }
  };

  const handleManualRefresh = () => {
    if (!selectedContainer) return;
    if (isLive) {
      setStreamNonce((n) => n + 1);
    } else {
      fetchLogsSnapshot(selectedContainer);
    }
  };

  const trimmedQuery = searchQuery.trim();

  const filteredLogs = useMemo(() => {
    if (!trimmedQuery) return logs;
    const q = trimmedQuery.toLowerCase();
    return logs.filter((line) => line.toLowerCase().includes(q));
  }, [logs, trimmedQuery]);

  // Auto-scroll only the log ScrollArea viewport (never the outer page)
  useEffect(() => {
    if (!autoScroll) return;
    const viewport = logScrollAreaRef.current?.querySelector<HTMLElement>(
      '[data-slot="scroll-area-viewport"]'
    );
    if (viewport) {
      viewport.scrollTop = viewport.scrollHeight;
    }
  }, [filteredLogs, autoScroll, selectedContainer]);

  const handleLogWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY < 0 && autoScroll) {
      const viewport = logScrollAreaRef.current?.querySelector<HTMLElement>(
        '[data-slot="scroll-area-viewport"]'
      );
      if (viewport && viewport.scrollHeight > viewport.clientHeight + 8) {
        setAutoScroll(false);
      }
    }
  };

  const copyLogs = async () => {
    try {
      await navigator.clipboard.writeText(filteredLogs.join("\n"));
      toast.success("Logs copied to clipboard!");
    } catch {
      toast.error("Failed to copy logs");
    }
  };

  const exportLogs = async () => {
    if (!selectedContainer || filteredLogs.length === 0) return;

    const safeName = sanitizeFilenamePart(activeContainerName);
    const defaultFilename = `${safeName}-${buildExportTimestamp()}.log`;
    const content = filteredLogs.join("\n") + "\n";

    try {
      const savedTarget = await exportTextFile({
        content,
        defaultFilename,
        filters: [
          { name: "Log File", extensions: ["log", "txt"] },
          { name: "All Files", extensions: ["*"] },
        ],
      });
      if (savedTarget) {
        toast.success(`Exported ${filteredLogs.length} lines to ${savedTarget}`);
      }
    } catch (error) {
      toast.error(`Failed to export logs: ${error}`);
    }
  };

  const activeContainerObj = containers.find((c) => c.Id === selectedContainer);
  const activeContainerName =
    activeContainerObj?.Names?.[0]?.replace("/", "") || selectedContainer?.substring(0, 12) || "No container selected";
  const isSelectedRunning = activeContainerObj?.State === "running";

  const renderContainerRow = (c: (typeof containers)[number], isPinned: boolean) => {
    const name = getContainerDisplayName(c);
    const isSelected = selectedContainer === c.Id;
    const isRunning = c.State === "running";

    return (
      <div
        key={c.Id}
        className={cn(
          "w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-md transition-colors group",
          isSelected
            ? "bg-accent text-foreground font-semibold"
            : "hover:bg-muted/60 text-muted-foreground hover:text-foreground"
        )}
      >
        <button
          type="button"
          onClick={() => handleSelectContainer(c.Id)}
          className="flex items-center gap-2 min-w-0 flex-1 text-left pr-2"
        >
          <CubeIcon className="size-3.5 shrink-0" weight={isSelected ? "fill" : "regular"} />
          <span className="truncate">{name}</span>
        </button>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => togglePinContainer(name)}
            className={cn(
              "p-0.5 rounded transition-opacity",
              isPinned
                ? "text-warning"
                : "opacity-0 group-hover:opacity-100 focus:opacity-100 text-muted-foreground hover:text-warning"
            )}
            title={isPinned ? "Unpin from favourites" : "Pin to favourites"}
            aria-label={isPinned ? `Unpin ${name} from favourites` : `Pin ${name} to favourites`}
          >
            <StarIcon className="size-3.5" weight={isPinned ? "fill" : "regular"} />
          </button>
          <span
            className={cn(
              "size-1.5 rounded-full shrink-0",
              isRunning ? "bg-success" : "bg-muted-foreground/40"
            )}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[420px] gap-4">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          System Logs Explorer
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Inspect real-time standard output and standard error streams across all local containers.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 shrink-0">
        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Daemon Logging Pipeline</span>
            <StatusBadge status={dockerState === "Running" ? "Running" : "Disconnected"} />
          </div>
          <div className="flex items-center gap-2.5 text-xs font-mono text-muted-foreground">
            <span>{dockerState === "Running" ? "Daemon Online" : "Daemon Disconnected"}</span>
            <span className="text-muted-foreground/40">•</span>
            <span>json-file driver</span>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Log Telemetry Sources</span>
            <span className="font-mono tabular-nums text-foreground font-semibold">
              {runningCount} / {containers.length} Containers
            </span>
          </div>
          <p className="text-xs text-muted-foreground truncate">
            {selectedContainer ? `Viewing streams for ${activeContainerName}` : "Select a container to inspect stdout/stderr"}
          </p>
        </div>
      </div>

      <div className="flex flex-1 gap-3.5 min-h-0 overflow-hidden">
        {/* Left Container Rail */}
        <div className="w-1/3 md:w-1/4 rounded-lg border border-border bg-card flex flex-col min-h-0 overflow-hidden">
          <div className="px-3 py-2 border-b border-border bg-muted/40 font-semibold text-[11px] text-muted-foreground uppercase tracking-wider flex items-center justify-between shrink-0">
            <span>Containers</span>
            <span className="font-mono tabular-nums">{containers.length}</span>
          </div>
          <ScrollArea className="flex-1 min-h-0 [&>[data-slot=scroll-area-viewport]>div]:!block">
            <div className="p-2 flex flex-col gap-0.5">
              {sortedContainers.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground font-mono">
                  No containers found
                </div>
              ) : (
                <>
                  {pinnedContainers.length > 0 && (
                    <div className="px-2 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-warning flex items-center gap-1">
                      <StarIcon className="size-3" weight="fill" />
                      <span>Favourites ({pinnedContainers.length})</span>
                    </div>
                  )}

                  {pinnedContainers.map((c) => renderContainerRow(c, true))}

                  {pinnedContainers.length > 0 && unpinnedContainers.length > 0 && (
                    <div className="px-2 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-t border-border mt-1">
                      All Containers ({unpinnedContainers.length})
                    </div>
                  )}

                  {unpinnedContainers.map((c) => renderContainerRow(c, false))}
                </>
              )}
            </div>
          </ScrollArea>
        </div>

        {/* Right Console Viewer */}
        <div className="flex-1 min-w-0 rounded-lg border border-terminal-border bg-terminal text-terminal-foreground flex flex-col min-h-0 overflow-hidden relative">
          <div className="flex flex-wrap items-center justify-between px-3 py-2 border-b border-border bg-card gap-2 shrink-0">
            <div className="flex items-center gap-2 text-xs font-mono text-foreground min-w-0 truncate">
              <span
                className={cn(
                  "size-2 rounded-full inline-block shrink-0",
                  isLive && isSelectedRunning
                    ? "bg-success"
                    : isLive
                      ? "bg-warning"
                      : "bg-muted-foreground/40"
                )}
              />
              <span className="font-semibold truncate">{activeContainerName}</span>
              <span className="text-muted-foreground tabular-nums shrink-0">({filteredLogs.length} lines)</span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <InputGroup className="w-40 sm:w-52 h-7 bg-background">
                <InputGroupAddon align="inline-start">
                  <MagnifyingGlassIcon className="size-3.5" />
                </InputGroupAddon>
                <InputGroupInput
                  className="h-7 text-xs font-mono"
                  placeholder="Filter logs..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  disabled={!selectedContainer}
                />
                {searchQuery && (
                  <InputGroupAddon align="inline-end">
                    <InputGroupButton
                      size="icon-xs"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear filter"
                    >
                      <XIcon />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>

              <Button
                variant="outline"
                size="sm"
                className={cn(
                  isLive && "bg-success/10 text-success border-success/30 hover:bg-success/15 hover:text-success"
                )}
                onClick={() => setIsLive((v) => !v)}
                disabled={!selectedContainer}
                title={isLive ? "Pause live streaming" : "Resume live streaming"}
              >
                {isLive ? <PauseIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}
                <span className="hidden md:inline">{isLive ? "Live" : "Paused"}</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                className={cn(
                  autoScroll && "bg-info/10 text-info border-info/30 hover:bg-info/15 hover:text-info"
                )}
                onClick={() => setAutoScroll((v) => !v)}
                disabled={!selectedContainer}
                title="Auto-scroll to latest logs"
              >
                <PulseIcon data-icon="inline-start" />
                <span className="hidden lg:inline">Auto-scroll</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={copyLogs}
                disabled={!selectedContainer || filteredLogs.length === 0}
                title="Copy visible logs"
              >
                <CopyIcon data-icon="inline-start" />
                <span className="hidden sm:inline">Copy</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={exportLogs}
                disabled={!selectedContainer || filteredLogs.length === 0}
                title="Export visible logs as file"
              >
                <DownloadSimpleIcon data-icon="inline-start" />
                <span className="hidden sm:inline">Export</span>
              </Button>

              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => setLogs([])}
                disabled={!selectedContainer || logs.length === 0}
                title="Clear console view"
              >
                <TrashIcon />
              </Button>

              <Button
                variant="outline"
                size="icon-sm"
                onClick={handleManualRefresh}
                disabled={!selectedContainer || isRefreshing}
                title="Refresh Logs"
              >
                <ArrowsClockwiseIcon className={cn(isRefreshing && "animate-spin text-info")} />
              </Button>
            </div>
          </div>

          <ScrollArea
            ref={logScrollAreaRef}
            onWheel={handleLogWheel}
            className="flex-1 min-h-0 w-full [&>[data-slot=scroll-area-viewport]>div]:!block"
          >
            <div className="p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all select-text">
              {!selectedContainer ? (
                <div className="text-terminal-muted italic">Select a container from the list to view output.</div>
              ) : filteredLogs.length === 0 ? (
                <div className="text-terminal-muted italic">
                  {logs.length === 0
                    ? isRefreshing
                      ? "Connecting to container log stream..."
                      : "No logs available for this container."
                    : "No logs match the current filter."}
                </div>
              ) : (
                filteredLogs.map((line, index) => (
                  <div
                    key={index}
                    className={cn(
                      "py-0.5 hover:bg-muted/60 transition-colors px-1.5 rounded-sm",
                      getLogLineStyle(line)
                    )}
                  >
                    {highlightSearchMatch(line, trimmedQuery)}
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
