import { useStore } from "@/store/useStore";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableActionsBar } from "@/components/dashboard/TableActionsBar";
import { useState, useMemo, useEffect } from "react";
import { LockKeyIcon, ShieldCheckIcon } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { toast } from "sonner";
import { Command } from "@tauri-apps/plugin-shell";

export function Registries() {
  const dockerConfig = useStore((s) => s.dockerConfig);
  const fetchDockerConfig = useStore((s) => s.fetchDockerConfig);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    fetchDockerConfig();
  }, [fetchDockerConfig]);

  const registries = useMemo(() => {
    if (!dockerConfig || !dockerConfig.auths) return [];

    return Object.entries(dockerConfig.auths).map(([registry, details]) => ({
      registry,
      details,
      isDockerHub: registry.includes("docker.io"),
    }));
  }, [dockerConfig]);

  const filteredRegistries = useMemo(() => {
    if (!searchQuery) return registries;
    const lowerQuery = searchQuery.toLowerCase();
    return registries.filter((r) => r.registry.toLowerCase().includes(lowerQuery));
  }, [registries, searchQuery]);

  const handleExternalLogin = async () => {
    try {
      const script = `
        if command -v gnome-terminal >/dev/null 2>&1; then
            gnome-terminal -- docker login
        elif command -v konsole >/dev/null 2>&1; then
            konsole -e docker login
        elif command -v x-terminal-emulator >/dev/null 2>&1; then
            x-terminal-emulator -e "docker login"
        elif command -v xterm >/dev/null 2>&1; then
            xterm -e "docker login"
        else
            exit 1
        fi
      `;
      const cmd = Command.create("sh", ["-c", script]);
      await cmd.spawn();
      toast.info("Opened terminal for Docker login");
    } catch (e) {
      toast.error(`Failed to launch terminal: ${e}`);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Registries & Credentials
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage authenticated container registries and Docker Hub credentials.
          </p>
        </div>
        <Button size="sm" onClick={handleExternalLogin}>
          <LockKeyIcon data-icon="inline-start" />
          <span>Add / Login</span>
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Stored Credentials</span>
            <span className="font-mono tabular-nums text-foreground font-semibold">
              {registries.length} Authenticated
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-xs font-mono">
            <span className="inline-flex items-center gap-1.5 text-success font-semibold">
              <span className="size-1.5 rounded-full bg-success" />
              Active Session
            </span>
            <span className="text-muted-foreground/40">•</span>
            <span className="text-muted-foreground">~/.docker/config.json</span>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Default Upstream</span>
            <span className="font-mono text-foreground font-semibold">index.docker.io/v1/</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Official Docker Hub repository index with public & private namespace access
          </p>
        </div>
      </div>

      <TableActionsBar
        itemName="registries"
        searchPlaceholder="Search registries..."
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        totalCount={registries.length}
        filteredCount={filteredRegistries.length}
      />

      <div
        tabIndex={0}
        role="region"
        aria-label="Registries list"
        className="rounded-lg border border-border bg-card overflow-x-auto text-xs focus-visible:ring-1 focus-visible:ring-primary focus-visible:outline-none"
      >
        <Table>
          <TableHeader className="bg-muted/60 sticky top-0 z-10">
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="min-w-[240px]">Registry URL</TableHead>
              <TableHead className="min-w-[140px]">Auth Status</TableHead>
              <TableHead className="min-w-[140px]">Type</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredRegistries.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={3} className="py-10">
                  <Empty className="border-0 p-4">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <ShieldCheckIcon />
                      </EmptyMedia>
                      <EmptyTitle>No authenticated registries</EmptyTitle>
                      <EmptyDescription>
                        Use the &quot;Add / Login&quot; button above to log into Docker Hub or a private registry.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              filteredRegistries.map((r, i) => (
                <TableRow key={i} className="border-border/60">
                  <TableCell className="font-mono text-xs font-semibold text-foreground">
                    {r.registry}
                  </TableCell>
                  <TableCell>
                    <Badge variant="success">Authenticated</Badge>
                  </TableCell>
                  <TableCell>
                    {r.isDockerHub ? (
                      <Badge variant="info" className="font-mono">Docker Hub</Badge>
                    ) : (
                      <Badge variant="secondary" className="font-mono">Private Registry</Badge>
                    )}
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
