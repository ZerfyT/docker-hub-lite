import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import {
  ArrowsClockwiseIcon,
  MagnifyingGlassIcon,
  CopyIcon,
  DownloadSimpleIcon,
  TrashIcon,
  PulseIcon,
  PauseIcon,
  PlayIcon,
  XIcon,
} from "@phosphor-icons/react";
import { toast } from "sonner";
import { useStore } from "@/store/useStore";
import { buildExportTimestamp, exportTextFile, sanitizeFilenamePart } from "@/lib/exportFile";
import { getLogLineStyle, highlightSearchMatch } from "@/lib/logUtils";

const MAX_LOG_LINES = 1000;
let nextTabLogSession = 1;

interface LogsTabProps {
  containerId: string;
  containerName?: string;
}

export function LogsTab({ containerId, containerName }: LogsTabProps) {
  const defaultLogTail = useStore((s) => s.defaultLogTail);

  const [logs, setLogs] = useState<string[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const [isLive, setIsLive] = useState(true);
  const [levelFilter, setLevelFilter] = useState<"all" | "error" | "warn">("all");
  const [streamNonce, setStreamNonce] = useState(0);

  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const pendingLinesRef = useRef<string[]>([]);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchLogsSnapshot = useCallback(async () => {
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
  }, [containerId, defaultLogTail]);

  useEffect(() => {
    if (!containerId || !isLive) return;

    let cancelled = false;
    const sessionId = nextTabLogSession++;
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
        const unlistenFn = await listen<string>(`container-log-stream-${containerId}`, (event) => {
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

        const unlistenEvt = await listen<any>("docker-event", (event) => {
          if (cancelled) return;
          const payload = event.payload;
          const actorId = payload?.Actor?.ID || payload?.id;
          const action = payload?.Action || payload?.status;
          if (actorId === containerId && (action === "start" || action === "restart")) {
            setStreamNonce((n) => n + 1);
          }
        });

        if (cancelled) {
          unlistenEvt();
          return;
        }
        unlistenEvents = unlistenEvt;

        await invoke("stream_container_logs", {
          id: containerId,
          tail: String(defaultLogTail || 150),
          timestamps: false,
          sessionId,
        });

        if (cancelled) {
          invoke("stop_container_log_stream", { id: containerId, sessionId }).catch(() => {});
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Failed to stream container logs:", error);
          fetchLogsSnapshot();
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
      invoke("stop_container_log_stream", { id: containerId, sessionId }).catch(() => {});
    };
  }, [containerId, isLive, streamNonce, defaultLogTail, fetchLogsSnapshot]);

  const trimmedQuery = searchQuery.trim();

  const filteredLogs = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    return logs.filter((line) => {
      const lower = line.toLowerCase();
      if (levelFilter === "error") {
        if (!lower.includes("error") && !lower.includes("fail") && !lower.includes("fatal") && !lower.includes("panic")) {
          return false;
        }
      } else if (levelFilter === "warn") {
        if (!lower.includes("warn") && !lower.includes("error")) {
          return false;
        }
      }
      if (!q) return true;
      return lower.includes(q);
    });
  }, [logs, trimmedQuery, levelFilter]);

  useEffect(() => {
    if (!autoScroll) return;
    const viewport = scrollAreaRef.current?.querySelector<HTMLElement>(
      '[data-slot="scroll-area-viewport"]'
    );
    if (viewport) {
      viewport.scrollTop = viewport.scrollHeight;
    }
  }, [filteredLogs, autoScroll, containerId]);

  const handleLogWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.deltaY < 0 && autoScroll) {
      const viewport = scrollAreaRef.current?.querySelector<HTMLElement>(
        '[data-slot="scroll-area-viewport"]'
      );
      if (viewport && viewport.scrollHeight > viewport.clientHeight + 8) {
        setAutoScroll(false);
      }
    }
  };

  const handleManualRefresh = () => {
    if (isLive) {
      setStreamNonce((n) => n + 1);
    } else {
      fetchLogsSnapshot();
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
    if (filteredLogs.length === 0) return;

    const safeName = sanitizeFilenamePart(containerName || containerId.substring(0, 12));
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

  return (
    <div className="flex flex-col h-full w-full min-h-0 overflow-hidden bg-terminal text-terminal-foreground relative">
      <div className="shrink-0 flex flex-wrap items-center justify-between px-3 py-2 border-b border-border bg-card gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <InputGroup className="flex-1 max-w-xs h-7 bg-background">
            <InputGroupAddon align="inline-start">
              <MagnifyingGlassIcon className="size-3.5" />
            </InputGroupAddon>
            <InputGroupInput
              className="h-7 text-xs font-mono"
              placeholder="Filter logs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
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

          <ToggleGroup
            type="single"
            value={levelFilter}
            onValueChange={(val) => {
              if (val) setLevelFilter(val as "all" | "error" | "warn");
            }}
            variant="outline"
            size="sm"
          >
            <ToggleGroupItem value="all" className="h-7 text-[11px] px-2">
              All
            </ToggleGroupItem>
            <ToggleGroupItem value="error" className="h-7 text-[11px] px-2">
              Errors
            </ToggleGroupItem>
            <ToggleGroupItem value="warn" className="h-7 text-[11px] px-2">
              Warnings
            </ToggleGroupItem>
          </ToggleGroup>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            className={cn(
              isLive && "bg-success/10 text-success border-success/30 hover:bg-success/15 hover:text-success"
            )}
            onClick={() => setIsLive((v) => !v)}
            title={isLive ? "Pause live streaming" : "Resume live streaming"}
          >
            {isLive ? <PauseIcon data-icon="inline-start" /> : <PlayIcon data-icon="inline-start" />}
            <span className="hidden sm:inline">{isLive ? "Live" : "Paused"}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className={cn(
              autoScroll && "bg-info/10 text-info border-info/30 hover:bg-info/15 hover:text-info"
            )}
            onClick={() => setAutoScroll((v) => !v)}
            title="Auto-scroll to newest lines"
          >
            <PulseIcon data-icon="inline-start" />
            <span className="hidden md:inline">Auto-scroll</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={copyLogs}
            disabled={filteredLogs.length === 0}
            title="Copy visible logs"
          >
            <CopyIcon data-icon="inline-start" />
            <span className="hidden sm:inline">Copy</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={exportLogs}
            disabled={filteredLogs.length === 0}
            title="Export visible logs as file"
          >
            <DownloadSimpleIcon data-icon="inline-start" />
            <span className="hidden sm:inline">Export</span>
          </Button>

          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => setLogs([])}
            disabled={logs.length === 0}
            title="Clear current view"
          >
            <TrashIcon />
          </Button>

          <Button
            variant="outline"
            size="icon-sm"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            title="Refresh logs"
          >
            <ArrowsClockwiseIcon className={cn(isRefreshing && "animate-spin text-info")} />
          </Button>
        </div>
      </div>

      <ScrollArea
        ref={scrollAreaRef}
        onWheel={handleLogWheel}
        className="flex-1 min-h-0 w-full [&>[data-slot=scroll-area-viewport]>div]:!block"
      >
        <div className="p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all select-text pb-6">
          {filteredLogs.length === 0 ? (
            <div className="text-terminal-muted italic py-8 text-center">
              {logs.length === 0
                ? isRefreshing
                  ? "Connecting to container log stream..."
                  : "Listening for container logs..."
                : "No logs match the filter."}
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
  );
}
