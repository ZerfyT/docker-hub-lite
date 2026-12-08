import { useStore } from "@/store/useStore";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableActionsBar } from "@/components/dashboard/TableActionsBar";
import { useState, useMemo } from "react";
import { PlugsIcon, ArrowSquareOutIcon } from "@phosphor-icons/react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export function Ports() {
  const navigate = useNavigate();
  const containers = useStore((s) => s.containers);
  const [searchQuery, setSearchQuery] = useState("");

  const allPorts = useMemo(() => {
    const list: any[] = [];
    containers.forEach((c) => {
      if (c.Ports && c.Ports.length > 0) {
        c.Ports.forEach((p) => {
          list.push({
            containerId: c.Id,
            containerName: c.Names[0]?.replace("/", "") || "Unknown",
            ip: p.IP || "0.0.0.0",
            publicPort: p.PublicPort,
            privatePort: p.PrivatePort,
            type: p.Type,
          });
        });
      }
    });
    // Sort so published ports are at the top
    return list.sort((a, b) => {
      if (a.publicPort && !b.publicPort) return -1;
      if (!a.publicPort && b.publicPort) return 1;
      return 0;
    });
  }, [containers]);

  const publishedCount = allPorts.filter((p) => p.publicPort).length;
  const internalCount = allPorts.length - publishedCount;

  const filteredPorts = useMemo(() => {
    if (!searchQuery) return allPorts;
    const lowerQuery = searchQuery.toLowerCase();
    return allPorts.filter(
      (p) =>
        p.containerName.toLowerCase().includes(lowerQuery) ||
        (p.publicPort && p.publicPort.toString().includes(lowerQuery)) ||
        p.privatePort.toString().includes(lowerQuery)
    );
  }, [allPorts, searchQuery]);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">Port Forwarding</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Active network mappings, exposed socket bindings, and published host ports.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Port Forwarding Inventory</span>
            <span className="font-mono tabular-nums text-foreground font-semibold">{allPorts.length} Mapped</span>
          </div>
          <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-success font-semibold">
              <span className="size-1.5 rounded-full bg-success" />
              {publishedCount} Published
            </span>
            <span className="text-muted-foreground/40">•</span>
            <span className="text-muted-foreground">{internalCount} Internal</span>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Host Loopback Binding</span>
            <span className="font-mono tabular-nums text-foreground font-semibold">127.0.0.1</span>
          </div>
          <p className="text-xs text-muted-foreground">
            Directly accessible via localhost in your web browser or API clients
          </p>
        </div>
      </div>

      <TableActionsBar
        itemName="ports"
        searchPlaceholder="Search by port number or container name..."
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        totalCount={allPorts.length}
        filteredCount={filteredPorts.length}
      />

      <div
        tabIndex={0}
        role="region"
        aria-label="Ports list"
        className="rounded-lg border border-border bg-card overflow-x-auto text-xs focus-visible:ring-1 focus-visible:ring-primary focus-visible:outline-none"
      >
        <Table>
          <TableHeader className="bg-muted/60 sticky top-0 z-10">
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="min-w-[180px]">Container</TableHead>
              <TableHead className="min-w-[220px]">Host & Container Binding</TableHead>
              <TableHead className="min-w-[100px]">Protocol</TableHead>
              <TableHead className="min-w-[120px]">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredPorts.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={4} className="py-10">
                  <Empty className="border-0 p-4">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <PlugsIcon />
                      </EmptyMedia>
                      <EmptyTitle>No port bindings found</EmptyTitle>
                      <EmptyDescription>
                        Containers with mapped ports will appear here automatically.
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              filteredPorts.map((p, i) => (
                <TableRow
                  key={`${p.containerId}-${i}`}
                  className="border-border/60"
                >
                  <TableCell
                    className="font-medium cursor-pointer hover:text-primary transition-colors"
                    onClick={() => navigate(`/containers/${p.containerId}`)}
                  >
                    <span className="font-semibold text-foreground hover:underline">
                      {p.containerName}
                    </span>
                  </TableCell>
                  <TableCell>
                    {p.publicPort ? (
                      <button
                        type="button"
                        onClick={() => openUrl(`http://localhost:${p.publicPort}`)}
                        className="font-mono tabular-nums text-xs bg-primary/10 text-primary border border-primary/20 px-2 py-0.5 rounded-md inline-flex items-center gap-1.5 hover:bg-primary/15 transition-colors group"
                        title="Open mapped port in browser"
                      >
                        <span className="opacity-70">{p.ip}:</span>
                        <span className="font-semibold underline">{p.publicPort}</span>
                        <span className="opacity-70">&rarr; {p.privatePort}</span>
                        <ArrowSquareOutIcon className="size-3 opacity-60 group-hover:opacity-100 transition-opacity" />
                      </button>
                    ) : (
                      <span className="font-mono tabular-nums text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-md border border-border">
                        {p.privatePort} (Container Internal)
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="uppercase font-mono text-[10px] tracking-wider">
                      {p.type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {p.publicPort ? (
                      <Badge variant="success">Published</Badge>
                    ) : (
                      <Badge variant="secondary">Exposed</Badge>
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
