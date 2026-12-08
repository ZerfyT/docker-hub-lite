import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { Badge } from "@/components/ui/badge";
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
    <div className="flex flex-col h-full w-full min-h-0 overflow-hidden bg-zinc-950 relative">
      {/* Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between p-2.5 border-b border-border/10 bg-zinc-900/60 gap-2">
        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
          <div className="relative flex-1 max-w-xs">
            <MagnifyingGlassIcon className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <Input
              className="pl-8 pr-7 h-8 text-xs bg-zinc-900 border-zinc-800 text-neutral-200 placeholder:text-neutral-500 focus-visible:ring-1 focus-visible:ring-primary font-mono"
              placeholder="Filter logs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-2.5 text-neutral-500 hover:text-neutral-200"
              >
                <XIcon className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1">
            <Badge
              variant={levelFilter === "all" ? "default" : "outline"}
              className="cursor-pointer text-[10px] px-2 py-0.5 border-zinc-800"
              onClick={() => setLevelFilter("all")}
            >
              All
            </Badge>
            <Badge
              variant={levelFilter === "error" ? "destructive" : "outline"}
              className="cursor-pointer text-[10px] px-2 py-0.5 border-zinc-800"
              onClick={() => setLevelFilter("error")}
            >
              Errors
            </Badge>
            <Badge
              variant={levelFilter === "warn" ? "secondary" : "outline"}
              className="cursor-pointer text-[10px] px-2 py-0.5 border-zinc-800"
              onClick={() => setLevelFilter("warn")}
            >
              Warnings
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            className={`h-8 text-xs gap-1 border-zinc-800 ${
              isLive
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20 hover:text-emerald-300"
                : "bg-zinc-900 text-neutral-400 hover:bg-zinc-800 hover:text-white"
            }`}
            onClick={() => setIsLive((v) => !v)}
            title={isLive ? "Pause live streaming" : "Resume live streaming"}
          >
            {isLive ? <PauseIcon className="h-3.5 w-3.5" /> : <PlayIcon className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isLive ? "Live" : "Paused"}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className={`h-8 text-xs gap-1 border-zinc-800 ${
              autoScroll
                ? "bg-primary/15 text-primary border-primary/30 hover:bg-primary/25 hover:text-primary"
                : "bg-zinc-900 text-neutral-400 hover:bg-zinc-800 hover:text-white"
            }`}
            onClick={() => setAutoScroll((v) => !v)}
            title="Auto-scroll to newest lines"
          >
            <PulseIcon className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Auto-scroll</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs bg-zinc-900 border-zinc-800 text-neutral-300 hover:bg-zinc-800 hover:text-white gap-1"
            onClick={copyLogs}
            disabled={filteredLogs.length === 0}
            title="Copy visible logs"
          >
            <CopyIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Copy</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs bg-zinc-900 border-zinc-800 text-neutral-300 hover:bg-zinc-800 hover:text-white gap-1"
            onClick={exportLogs}
            disabled={filteredLogs.length === 0}
            title="Export visible logs as file"
          >
            <DownloadSimpleIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </Button>

          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 bg-zinc-900 border-zinc-800 text-neutral-300 hover:bg-zinc-800 hover:text-white"
            onClick={() => setLogs([])}
            disabled={logs.length === 0}
            title="Clear current view"
          >
            <TrashIcon className="h-3.5 w-3.5" />
          </Button>

          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 bg-zinc-900 border-zinc-800 text-neutral-300 hover:bg-zinc-800 hover:text-white"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            title="Refresh logs"
          >
            <ArrowsClockwiseIcon className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin text-primary" : ""}`} />
          </Button>
        </div>
      </div>

      {/* Logs Viewport */}
      <ScrollArea
        ref={scrollAreaRef}
        onWheel={handleLogWheel}
        className="flex-1 min-h-0 w-full [&>[data-slot=scroll-area-viewport]>div]:!block"
      >
        <div className="p-4 font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-all select-text pb-6">
          {filteredLogs.length === 0 ? (
            <div className="text-neutral-500 italic py-8 text-center">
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
                className={`py-0.5 hover:bg-white/5 transition-colors px-1 rounded ${getLogLineStyle(line)}`}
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
