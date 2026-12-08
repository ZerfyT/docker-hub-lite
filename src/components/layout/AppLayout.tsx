import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { CommandPalette } from "./CommandPalette";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ReactNode, useEffect, useState } from "react";
import { useStore } from "@/store/useStore";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

interface AppLayoutProps {
  children: ReactNode;
}

const IGNORED_EVENT_ACTIONS = new Set([
  "exec_create",
  "exec_start",
  "exec_die",
  "top",
  "attach",
  "resize",
  "health_status",
]);

export function AppLayout({ children }: AppLayoutProps) {
  const isPolling = useStore((s) => s.isPolling);
  const pollingInterval = useStore((s) => s.pollingInterval);
  const enableTelemetry = useStore((s) => s.enableTelemetry);
  const [commandOpen, setCommandOpen] = useState(false);
  const fetchAllData = useStore((s) => s.fetchAllData);
  const fetchDockerState = useStore((s) => s.fetchDockerState);
  const fetchContainers = useStore((s) => s.fetchContainers);
  const fetchImages = useStore((s) => s.fetchImages);
  const fetchNetworks = useStore((s) => s.fetchNetworks);
  const fetchVolumes = useStore((s) => s.fetchVolumes);
  const fetchSystemDf = useStore((s) => s.fetchSystemDf);
  const fetchSystemInfo = useStore((s) => s.fetchSystemInfo);
  const fetchHostStats = useStore((s) => s.fetchHostStats);

  useEffect(() => {
    // Initial fetch of all data
    fetchAllData();
    if (enableTelemetry) {
      fetchHostStats();
    }

    // Start event stream and listen for docker events with debounced, targeted updates
    invoke("start_event_stream").catch(console.error);

    const dirtyTypes = new Set<string>();
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const flushEventUpdates = () => {
      debounceTimer = null;
      if (dirtyTypes.size === 0) return;

      const tasks: Promise<void>[] = [fetchDockerState()];
      if (dirtyTypes.has("container")) tasks.push(fetchContainers());
      if (dirtyTypes.has("image")) tasks.push(fetchImages());
      if (dirtyTypes.has("network")) tasks.push(fetchNetworks());
      if (dirtyTypes.has("volume")) tasks.push(fetchVolumes());
      dirtyTypes.clear();

      void Promise.allSettled(tasks);
    };

    const unlistenPromise = listen<any>("docker-event", (event) => {
      const payload = event.payload;
      const action = String(payload?.Action || payload?.status || "").split(":")[0];
      if (IGNORED_EVENT_ACTIONS.has(action)) return;

      const evtType = String(payload?.Type || "container").toLowerCase();
      dirtyTypes.add(evtType);

      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(flushEventUpdates, 350);
    });

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        fetchDockerState();
        fetchContainers();
        if (enableTelemetry) fetchHostStats();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    // 1-second continuous host telemetry stream (paused when window hidden)
    let hostStatsInterval: ReturnType<typeof setInterval> | undefined;
    if (enableTelemetry) {
      hostStatsInterval = setInterval(() => {
        if (!document.hidden) {
          fetchHostStats();
        }
      }, 1000);
    }

    if (!isPolling) {
      return () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        if (hostStatsInterval) clearInterval(hostStatsInterval);
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        unlistenPromise.then((unlisten) => unlisten());
      };
    }

    // Fast polling: only daemon ping + containers (images/volumes/networks update via events & 30s slow poll)
    const fastInterval = setInterval(() => {
      if (!document.hidden) {
        void Promise.allSettled([fetchDockerState(), fetchContainers()]);
      }
    }, pollingInterval || 4000);

    // Slower polling for heavier metadata (images, networks, volumes, system df, system info)
    const slowInterval = setInterval(() => {
      if (!document.hidden) {
        void Promise.allSettled([
          fetchImages(),
          fetchNetworks(),
          fetchVolumes(),
          fetchSystemDf(),
          fetchSystemInfo(),
        ]);
      }
    }, 30000);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      if (hostStatsInterval) clearInterval(hostStatsInterval);
      clearInterval(fastInterval);
      clearInterval(slowInterval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, [
    fetchAllData,
    fetchDockerState,
    fetchContainers,
    fetchImages,
    fetchNetworks,
    fetchVolumes,
    fetchSystemDf,
    fetchSystemInfo,
    fetchHostStats,
    isPolling,
    pollingInterval,
    enableTelemetry,
  ]);

  return (
    <SidebarProvider className="h-screen w-full bg-background overflow-hidden text-foreground">
      <Sidebar />
      <SidebarInset className="flex flex-col flex-1 min-w-0 h-screen overflow-hidden">
        <Header onOpenCommandPalette={() => setCommandOpen(true)} />
        <main className="flex-1 min-h-0 overflow-y-auto p-5 bg-background">
          <div className="max-w-7xl mx-auto flex flex-col gap-5 pb-8">{children}</div>
        </main>
      </SidebarInset>
      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} />
    </SidebarProvider>
  );
}
