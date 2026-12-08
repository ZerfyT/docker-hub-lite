import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableActionsBar } from "@/components/dashboard/TableActionsBar";
import { ActivityIcon, PauseIcon, PlayIcon, TrashIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export function Events() {
  const [events, setEvents] = useState<any[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [search, setSearch] = useState("");
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;

  useEffect(() => {
    invoke("start_event_stream").catch(console.error);

    const unlisten = listen("docker-event", (event: any) => {
      if (isPausedRef.current) return;

      const payload = event.payload;
      setEvents((prev) => {
        const newEvents = [payload, ...prev];
        return newEvents.slice(0, 500); // Keep last 500 events to maintain low memory usage
      });
    });

    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  const filteredEvents = events.filter((e) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      (e.Action && e.Action.toLowerCase().includes(s)) ||
      (e.Type && e.Type.toLowerCase().includes(s)) ||
      (e.Actor?.ID && e.Actor.ID.toLowerCase().includes(s)) ||
      (e.Actor?.Attributes?.name && e.Actor.Attributes.name.toLowerCase().includes(s))
    );
  });

  const getActionVariant = (action: string): "success" | "destructive" | "info" | "secondary" => {
    switch (action) {
      case "start":
      case "create":
      case "connect":
        return "success";
      case "die":
      case "kill":
      case "stop":
      case "destroy":
      case "disconnect":
        return "destructive";
      case "pull":
      case "push":
        return "info";
      default:
        return "secondary";
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Event Stream
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time audit log of Docker daemon lifecycle events, image pulls, and state changes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={isPaused ? "default" : "outline"}
            size="sm"
            onClick={() => setIsPaused(!isPaused)}
          >
            {isPaused ? (
              <>
                <PlayIcon data-icon="inline-start" weight="fill" />
                Resume Stream
              </>
            ) : (
              <>
                <PauseIcon data-icon="inline-start" weight="fill" />
                Pause Stream
              </>
            )}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEvents([])}
            className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            title="Clear event buffer"
          >
            <TrashIcon data-icon="inline-start" />
            Clear
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Event Ingestion Stream</span>
            <span className="font-mono tabular-nums text-foreground font-semibold">{events.length} Buffered</span>
          </div>
          <div className="flex items-center gap-2.5 text-xs font-mono">
            <span
              className={`inline-flex items-center gap-1.5 font-semibold ${
                isPaused ? "text-warning" : "text-success"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  isPaused ? "bg-warning" : "bg-success"
                }`}
              />
              {isPaused ? "Paused" : "Live Streaming"}
            </span>
            <span className="text-muted-foreground/40">•</span>
            <span className="text-muted-foreground">FIFO buffer (500 max)</span>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Daemon Event Pipeline</span>
            <span className="font-mono text-foreground font-semibold">docker.events()</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Subscribed to Bollard socket event channel for real-time reactivity
          </p>
        </div>
      </div>

      <TableActionsBar
        itemName="events"
        searchPlaceholder="Filter events by action, type, or container..."
        searchQuery={search}
        setSearchQuery={setSearch}
        totalCount={events.length}
        filteredCount={filteredEvents.length}
      />

      <div
        tabIndex={0}
        role="region"
        aria-label="Docker events stream"
        className="rounded-lg border border-border bg-card overflow-x-auto text-xs focus-visible:ring-1 focus-visible:ring-primary focus-visible:outline-none"
      >
        <Table>
          <TableHeader className="bg-muted/60 sticky top-0 z-10">
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="min-w-[140px]">Timestamp</TableHead>
              <TableHead className="min-w-[100px]">Type</TableHead>
              <TableHead className="min-w-[100px]">Action</TableHead>
              <TableHead className="min-w-[180px]">Target Resource</TableHead>
              <TableHead className="min-w-[240px]">Attributes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredEvents.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="py-10">
                  <Empty className="border-0 p-4">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <ActivityIcon />
                      </EmptyMedia>
                      <EmptyTitle>
                        {events.length === 0 ? "Listening for Docker events..." : "No matching events"}
                      </EmptyTitle>
                      <EmptyDescription>
                        Start, stop, or inspect containers to observe live engine broadcasts.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              filteredEvents.map((e, i) => (
                <TableRow
                  key={i}
                  className="font-mono text-xs border-border/60"
                >
                  <TableCell className="text-muted-foreground tabular-nums whitespace-nowrap">
                    {new Date(
                      e.timeNano ? e.timeNano / 1000000 : e.time * 1000
                    ).toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="uppercase text-[10px] tracking-wider">
                      {e.Type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={getActionVariant(e.Action)} className="uppercase text-[10px]">
                      {e.Action}
                    </Badge>
                  </TableCell>
                  <TableCell className="truncate max-w-[200px] font-semibold text-foreground" title={e.Actor?.ID}>
                    {e.Actor?.Attributes?.name || (e.Actor?.ID?.substring(0, 12) ?? "N/A")}
                  </TableCell>
                  <TableCell className="text-[11px] text-muted-foreground truncate max-w-[300px]">
                    {e.Actor?.Attributes
                      ? Object.entries(e.Actor.Attributes)
                          .filter(([k]) => k !== "name")
                          .map(([k, v]) => `${k}=${v}`)
                          .join(", ")
                      : ""}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
