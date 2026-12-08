import { useState, memo } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { openUrl } from "@tauri-apps/plugin-opener";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  PlayIcon,
  SquareIcon,
  TerminalIcon,
  DotsThreeVertical,
  InfoIcon,
  Files,
  PauseIcon,
  ArrowClockwiseIcon,
  Browsers,
  CopyIcon,
  TrashIcon,
  CubeIcon,
} from "@phosphor-icons/react";
import { invoke } from "@tauri-apps/api/core";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useNavigate } from "react-router-dom";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTablePagination } from "./DataTablePagination";

// Define the shape based on bollard's ContainerSummary
export interface Container {
  Id: string;
  Names: string[];
  Image: string;
  State: string;
  Status: string;
  Created: number;
  Ports?: { PrivatePort: number; PublicPort?: number; Type: string }[];
  NetworkSettings?: { Networks: Record<string, { IPAddress: string }> };
}

interface ContainerTableProps {
  containers: Container[];
  onRefresh: () => void;
  selected?: string[];
  onSelectedChange?: (selected: string[]) => void;
}

export const ContainerTable = memo(function ContainerTable({ containers, onRefresh, selected = [], onSelectedChange }: ContainerTableProps) {
  const navigate = useNavigate();
  const [containerToDelete, setContainerToDelete] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.ceil(containers.length / pageSize) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedContainers = containers.slice(
    (safeCurrentPage - 1) * pageSize,
    safeCurrentPage * pageSize
  );

  const runAction = async (action: string, id: string) => {
    try {
      await invoke(action, { id });
      toast.success(`Success: ${action}`);
      onRefresh();
    } catch (error) {
      const msg = `Error: Failed to ${action}, ${error}`;
      console.error(msg);
      toast.error(msg);
    }
  };

  const handleTerminal = async (id: string) => {
    try {
      await invoke("open_container_terminal", { id });
      toast.info("Opening terminal session...");
    } catch (error) {
      const msg = `Error: Failed to open terminal, ${error}`;
      console.error(msg);
      toast.error(msg);
    }
  };

  const copyDockerRun = async (id: string) => {
    try {
      const rawInspect = await invoke<string>("inspect_container", { id });
      const inspect = JSON.parse(rawInspect);
      const image = inspect.Config.Image;
      const cmd = `docker run -d ${image}`;
      await navigator.clipboard.writeText(cmd);
      toast.success("Docker run command copied to clipboard!");
    } catch (error) {
      const msg = `Error: Failed to copy docker run command, ${error}`;
      console.error(msg);
      toast.error(msg);
    }
  };

  const openInBrowser = async (container: Container) => {
    // Find first public port
    const port = container.Ports?.find(p => p.PublicPort);
    if (port && port.PublicPort) {
      const url = `http://localhost:${port.PublicPort}`;
      try {
        await openUrl(url);
      } catch (error) {
        const msg = `Error: Failed to open browser, ${error}`;
        console.error(msg);
        toast.error(msg);
      }
    } else {
      toast.error("Error: No public ports mapped for this container.");
    }
  };

  const toggleAll = (checked: boolean) => {
    if (checked) {
      onSelectedChange?.(containers.map(c => c.Id));
    } else {
      onSelectedChange?.([]);
    }
  };

  const toggleSelection = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (selected?.includes(id)) {
      onSelectedChange?.(selected.filter(s => s !== id));
    } else {
      onSelectedChange?.([...selected, id]);
    }
  };

  const allSelected = containers.length > 0 && selected?.length === containers.length;
  const someSelected = selected?.length > 0 && selected?.length < containers.length;

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label="Containers list"
      className="rounded-lg border border-border bg-card overflow-x-auto text-xs focus-visible:ring-1 focus-visible:ring-primary focus-visible:outline-none"
    >
      <Table>
        <TableHeader className="bg-muted/60 sticky top-0 z-10">
          <TableRow className="border-border hover:bg-transparent">
            <TableHead className="w-[40px] text-center pl-3">
              <Checkbox
                checked={allSelected ? true : someSelected ? "indeterminate" : false}
                onCheckedChange={toggleAll}
                aria-label="Select all containers"
              />
            </TableHead>
            <TableHead className="min-w-[170px]">Name & ID</TableHead>
            <TableHead className="min-w-[110px]">IP Address</TableHead>
            <TableHead className="min-w-[150px]">Image</TableHead>
            <TableHead className="min-w-[110px]">Ports</TableHead>
            <TableHead className="min-w-[90px]">Created</TableHead>
            <TableHead className="min-w-[120px]">Status</TableHead>
            <TableHead className="text-right pr-3 min-w-[110px]">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {containers.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={8} className="py-10">
                <Empty className="border-0 p-4">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <CubeIcon />
                    </EmptyMedia>
                    <EmptyTitle>No containers found</EmptyTitle>
                    <EmptyDescription>
                      Launch a new container or deploy a ready-made stack from Dev Starters.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            paginatedContainers.map((c) => {
              const shortId = c.Id.substring(0, 12);
              const isRunning = c.State === "running";
              const isPaused = c.State === "paused";
              const isSelected = selected?.includes(c.Id);

              const networks = c.NetworkSettings?.Networks ? Object.values(c.NetworkSettings.Networks) : [];
              const ip = networks.find(n => n.IPAddress)?.IPAddress || "-";

              const createdDate = c.Created ? new Date(c.Created * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : "-";

              return (
                <TableRow
                  key={c.Id}
                  className={`group cursor-pointer border-border/60 ${
                    isSelected ? "bg-primary/8 hover:bg-primary/12" : ""
                  }`}
                  onClick={() => navigate(`/containers/${c.Id}`)}
                >
                    <TableCell className="pl-3" onClick={(e) => toggleSelection(e, c.Id)}>
                      <Checkbox checked={isSelected} className="pointer-events-none" />
                    </TableCell>
                    <TableCell className="font-medium">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-semibold text-foreground truncate max-w-[160px] group-hover:text-primary transition-colors">
                          {c.Names[0]?.replace("/", "") || "Unnamed"}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                          {shortId}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-xs tabular-nums">
                      {ip !== "-" ? (
                        <span
                          className="cursor-pointer hover:text-primary transition-colors hover:underline"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigator.clipboard.writeText(ip);
                            toast.success("IP copied!");
                          }}
                          title="Click to copy IP"
                        >
                          {ip}
                        </span>
                      ) : (
                        <span className="text-muted-foreground/50">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-xs truncate max-w-[160px]" title={c.Image}>
                      <span className="bg-muted/60 px-1.5 py-0.5 rounded border border-border/60">
                        {c.Image}
                      </span>
                    </TableCell>
                    <TableCell>
                      {c.Ports && c.Ports.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {c.Ports.filter(p => p.PublicPort).map((p, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openInBrowser(c);
                              }}
                              className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 hover:bg-primary/15 transition-colors inline-flex items-center gap-1"
                              title="Open mapped port in browser"
                            >
                              <span>{p.PublicPort}</span>
                              <Browsers className="size-3 opacity-75" />
                            </button>
                          ))}
                          {c.Ports.every(p => !p.PublicPort) && (
                            <span className="text-xs text-muted-foreground font-mono tabular-nums">
                              {c.Ports[0].PrivatePort}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground/50 text-xs">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
                      {createdDate}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={c.State} />
                    </TableCell>
                    <TableCell className="text-right pr-3">
                      <div className="flex justify-end gap-1" onClick={e => e.stopPropagation()}>
                        {isRunning ? (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground hover:text-destructive"
                            onClick={() => runAction("stop_container", c.Id)}
                            title="Stop"
                          >
                            <SquareIcon weight="fill" />
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-primary hover:text-primary"
                            onClick={() => runAction("start_container", c.Id)}
                            title="Start"
                          >
                            <PlayIcon weight="fill" />
                          </Button>
                        )}

                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" className="text-muted-foreground">
                              <DotsThreeVertical />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuGroup>
                              <DropdownMenuItem onClick={() => navigate(`/containers/${c.Id}`)}>
                                <InfoIcon /> View details
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => copyDockerRun(c.Id)}>
                                <CopyIcon /> Copy docker run
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleTerminal(c.Id)}>
                                <TerminalIcon /> Open in terminal
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => runAction("commit_container", c.Id)}>
                                <Files /> Commit as Image
                              </DropdownMenuItem>
                            </DropdownMenuGroup>
                            <DropdownMenuSeparator />
                            <DropdownMenuGroup>
                              <DropdownMenuItem onClick={() => navigate(`/containers/${c.Id}?tab=files`)}>
                                <Files /> View files
                              </DropdownMenuItem>
                              {isRunning && (
                                <DropdownMenuItem onClick={() => runAction("pause_container", c.Id)}>
                                  <PauseIcon /> Pause
                                </DropdownMenuItem>
                              )}
                              {isPaused && (
                                <DropdownMenuItem onClick={() => runAction("unpause_container", c.Id)}>
                                  <PlayIcon /> Unpause
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem onClick={() => runAction("restart_container", c.Id)}>
                                <ArrowClockwiseIcon /> Restart
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => openInBrowser(c)}>
                                <Browsers /> Open with browser
                              </DropdownMenuItem>
                            </DropdownMenuGroup>
                            <DropdownMenuSeparator />
                            <DropdownMenuGroup>
                              {isRunning && (
                                <DropdownMenuItem className="text-warning focus:text-warning" onClick={() => runAction("kill_container", c.Id)}>
                                  <SquareIcon /> Kill container (Force)
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem variant="destructive" onClick={() => setContainerToDelete(c.Id)}>
                                <TrashIcon /> Delete container
                              </DropdownMenuItem>
                            </DropdownMenuGroup>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
              )
            })
          )}
        </TableBody>
      </Table>
      {containers.length > 0 && (
        <DataTablePagination
          currentPage={safeCurrentPage}
          totalPages={totalPages}
          pageSize={pageSize}
          setPageSize={setPageSize}
          setCurrentPage={setCurrentPage}
        />
      )}
      <AlertDialog open={!!containerToDelete} onOpenChange={(open) => !open && setContainerToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the container. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (containerToDelete) {
                  runAction("remove_container", containerToDelete);
                  setContainerToDelete(null);
                }
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
});
