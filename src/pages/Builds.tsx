import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { toast } from "sonner";
import {
  ArrowsClockwiseIcon,
  CopyIcon,
  FileTextIcon,
  HammerIcon,
  TrashIcon,
} from "@phosphor-icons/react";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DataTablePagination } from "@/components/dashboard/DataTablePagination";
import { TableActionsBar } from "@/components/dashboard/TableActionsBar";
import {
  formatDurationBetween,
  formatExactDateTime,
  formatRelativeTime,
  getBuildBadgeStatus,
  parseBuildRef,
} from "@/lib/buildUtils";
import { cn } from "@/lib/utils";
import { BuildRecordSummary, useStore } from "@/store/useStore";

export function Builds() {
  const navigate = useNavigate();
  const builders = useStore((s) => s.builders);
  const selectedBuilderEndpoint = useStore((s) => s.selectedBuilderEndpoint);
  const setSelectedBuilderEndpoint = useStore((s) => s.setSelectedBuilderEndpoint);
  const buildHistory = useStore((s) => s.buildHistory);
  const isLoadingBuilds = useStore((s) => s.isLoadingBuilds);
  const fetchBuilders = useStore((s) => s.fetchBuilders);
  const fetchBuildHistory = useStore((s) => s.fetchBuildHistory);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "completed" | "error">("all");
  const [selectedRefs, setSelectedRefs] = useState<string[]>([]);
  const [refsToDelete, setRefsToDelete] = useState<string[] | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    void (async () => {
      await fetchBuilders();
      await fetchBuildHistory();
    })();
  }, [fetchBuilders, fetchBuildHistory]);

  const activeBuilderObj = useMemo(
    () =>
      builders.find(
        (b) => b.Nodes?.[0]?.Endpoint === selectedBuilderEndpoint || b.Name === selectedBuilderEndpoint
      ),
    [builders, selectedBuilderEndpoint]
  );

  const handleBuilderChange = async (endpoint: string) => {
    setSelectedBuilderEndpoint(endpoint);
    setSelectedRefs([]);
    setCurrentPage(1);
    await fetchBuildHistory(endpoint);
  };

  const activeBuilds = useMemo(
    () =>
      buildHistory.filter((b) => {
        const s = (b.status || "").toLowerCase();
        return s !== "completed" && s !== "error" && s !== "canceled";
      }),
    [buildHistory]
  );

  const filteredBuilds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return buildHistory.filter((b) => {
      const s = (b.status || "").toLowerCase();
      const isTerminal = s === "completed" || s === "error" || s === "canceled";
      if (statusFilter === "active" && isTerminal) return false;
      if (statusFilter === "completed" && s !== "completed") return false;
      if (statusFilter === "error" && s !== "error" && s !== "canceled") return false;
      if (!q) return true;
      const parsed = parseBuildRef(b.ref);
      return (
        b.name.toLowerCase().includes(q) ||
        parsed.refId.toLowerCase().includes(q) ||
        parsed.shortId.toLowerCase().includes(q)
      );
    });
  }, [buildHistory, searchQuery, statusFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredBuilds.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedBuilds = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredBuilds.slice(start, start + pageSize);
  }, [filteredBuilds, safePage, pageSize]);

  const allPageSelected =
    paginatedBuilds.length > 0 &&
    paginatedBuilds.every((b) => selectedRefs.includes(b.ref));
  const somePageSelected =
    paginatedBuilds.some((b) => selectedRefs.includes(b.ref)) && !allPageSelected;

  const toggleAll = () => {
    if (allPageSelected) {
      const pageSet = new Set(paginatedBuilds.map((b) => b.ref));
      setSelectedRefs((prev) => prev.filter((r) => !pageSet.has(r)));
    } else {
      const merged = new Set([...selectedRefs, ...paginatedBuilds.map((b) => b.ref)]);
      setSelectedRefs(Array.from(merged));
    }
  };

  const toggleRow = (e: React.MouseEvent, refStr: string) => {
    e.stopPropagation();
    setSelectedRefs((prev) =>
      prev.includes(refStr) ? prev.filter((x) => x !== refStr) : [...prev, refStr]
    );
  };

  const executeDelete = async () => {
    if (!refsToDelete || refsToDelete.length === 0) return;
    setIsDeleting(true);
    try {
      const builderContext =
        activeBuilderObj?.Nodes?.[0]?.Endpoint || selectedBuilderEndpoint || "default";
      const builderName =
        activeBuilderObj && activeBuilderObj.Name !== builderContext
          ? activeBuilderObj.Name
          : null;

      await invoke("remove_build_records", {
        refs: refsToDelete,
        builderContext,
        builderName,
      });
      toast.success(`Removed ${refsToDelete.length} build record(s)`);
      setSelectedRefs((prev) => prev.filter((r) => !refsToDelete.includes(r)));
      setRefsToDelete(null);
      await fetchBuildHistory(builderContext);
    } catch (error) {
      toast.error(`Failed to remove build record(s): ${error}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const openBuildDetail = (record: BuildRecordSummary, tab?: string) => {
    const parsed = parseBuildRef(record.ref);
    const ctx = parsed.context || selectedBuilderEndpoint || "default";
    const tabParam = tab ? `&tab=${encodeURIComponent(tab)}` : "";
    navigate(`/builds/${encodeURIComponent(parsed.refId)}?context=${encodeURIComponent(ctx)}${tabParam}`);
  };

  const completedCount = useMemo(
    () => buildHistory.filter((b) => b.status.toLowerCase() === "completed").length,
    [buildHistory]
  );
  const errorCount = useMemo(
    () =>
      buildHistory.filter((b) => {
        const s = b.status.toLowerCase();
        return s === "error" || s === "canceled";
      }).length,
    [buildHistory]
  );

  const { totalCachedSteps, totalBuildSteps, avgCachePct } = useMemo(() => {
    let cached = 0;
    let total = 0;
    for (const b of buildHistory) {
      cached += b.cached_steps || 0;
      total += b.total_steps || 0;
    }
    const pct = total > 0 ? Math.round((cached / total) * 100) : 0;
    return { totalCachedSteps: cached, totalBuildSteps: total, avgCachePct: pct };
  }, [buildHistory]);

  return (
    <div className="flex flex-col gap-5">
      {/* Page Header — mirrors Containers.tsx */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">Builds</h2>
          <p className="text-muted-foreground text-xs mt-0.5">
            Monitor Buildx history, layer cache efficiency, and step telemetry.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {builders.length > 0 && (
            <Select value={selectedBuilderEndpoint} onValueChange={handleBuilderChange}>
              <SelectTrigger className="h-8 w-48 text-xs">
                <SelectValue placeholder="Select builder" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {builders.map((b) => {
                    const ep = b.Nodes?.[0]?.Endpoint || b.Name;
                    const ver = b.Nodes?.[0]?.Version;
                    return (
                      <SelectItem key={`${b.Name}-${ep}`} value={ep} className="text-xs">
                        {b.Name} {ver ? `(${ver})` : ""}
                      </SelectItem>
                    );
                  })}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}

          <Button size="sm" variant="outline" onClick={() => fetchBuildHistory()} disabled={isLoadingBuilds}>
            <ArrowsClockwiseIcon
              data-icon="inline-start"
              className={cn(isLoadingBuilds && "animate-spin")}
            />
            Refresh
          </Button>
        </div>
      </div>

      {/* 3-Card KPI Strip — mirrors Containers.tsx */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Build History</span>
            <span className="font-mono tabular-nums text-foreground font-semibold">
              {buildHistory.length} Total
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-success font-semibold">
              <span className="size-1.5 rounded-full bg-success" />
              {completedCount} Completed
            </span>
            <span className="text-muted-foreground/40">•</span>
            <span className="text-muted-foreground">
              {errorCount} Failed
            </span>
          </div>
          <div className="w-full bg-muted h-1.5 rounded-full overflow-hidden flex">
            <div
              className="bg-success h-full transition-all duration-300"
              style={{
                width:
                  buildHistory.length > 0
                    ? `${(completedCount / buildHistory.length) * 100}%`
                    : "0%",
              }}
            />
            <div className="bg-muted-foreground/25 h-full flex-1" />
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Cache Efficiency</span>
            <span className="font-mono tabular-nums text-primary font-semibold">{avgCachePct}%</span>
          </div>
          <div className="text-xs text-muted-foreground font-mono tabular-nums truncate">
            {totalBuildSteps > 0
              ? `${totalCachedSteps} / ${totalBuildSteps} Steps Cached`
              : "No build steps recorded"}
          </div>
          <div className="w-full bg-muted h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-primary h-full transition-all duration-300"
              style={{ width: `${avgCachePct}%` }}
            />
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium">
            <span>Active Builder</span>
            <span className="font-mono tabular-nums text-foreground font-semibold truncate">
              {activeBuilderObj?.Name || "default"}
            </span>
          </div>
          <div className="text-xs text-muted-foreground font-mono tabular-nums truncate">
            BuildKit {activeBuilderObj?.Nodes?.[0]?.Version || "local"} • {activeBuilds.length} Active
          </div>
          <div className="w-full bg-muted h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-success h-full transition-all duration-300"
              style={{ width: builders.length > 0 ? "100%" : "0%" }}
            />
          </div>
        </div>
      </div>

      {/* Filter & Bulk Action Bar — mirrors Containers.tsx */}
      <TableActionsBar
        itemName="builds"
        searchPlaceholder="Search builds by name or ID..."
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        selectedCount={selectedRefs.length}
        onDelete={() => setRefsToDelete(selectedRefs)}
        filteredCount={filteredBuilds.length}
        totalCount={buildHistory.length}
        extraFilters={
          <ToggleGroup
            type="single"
            value={statusFilter}
            onValueChange={(val) => {
              if (val) setStatusFilter(val as "all" | "active" | "completed" | "error");
            }}
            variant="outline"
            size="sm"
          >
            <ToggleGroupItem value="all" className="text-xs px-2.5">
              All
            </ToggleGroupItem>
            <ToggleGroupItem value="active" className="text-xs px-2.5">
              Active ({activeBuilds.length})
            </ToggleGroupItem>
            <ToggleGroupItem value="completed" className="text-xs px-2.5">
              Completed
            </ToggleGroupItem>
            <ToggleGroupItem value="error" className="text-xs px-2.5">
              Failed
            </ToggleGroupItem>
          </ToggleGroup>
        }
      />

      {/* Builds Table — mirrors ContainerTable.tsx */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Build history list"
        className="rounded-lg border border-border bg-card overflow-x-auto text-xs focus-visible:ring-1 focus-visible:ring-primary focus-visible:outline-none"
      >
        <Table>
          <TableHeader className="bg-muted/60 sticky top-0 z-10">
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="w-[40px] text-center pl-3">
                <Checkbox
                  checked={allPageSelected ? true : somePageSelected ? "indeterminate" : false}
                  onCheckedChange={toggleAll}
                  aria-label="Select all visible builds"
                />
              </TableHead>
              <TableHead className="min-w-[200px]">Name & ID</TableHead>
              <TableHead className="min-w-[110px]">Builder</TableHead>
              <TableHead className="min-w-[130px]">Cache</TableHead>
              <TableHead className="min-w-[90px]">Duration</TableHead>
              <TableHead className="min-w-[100px]">Created</TableHead>
              <TableHead className="min-w-[120px]">Status</TableHead>
              <TableHead className="text-right pr-3 min-w-[90px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoadingBuilds && buildHistory.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={8} className="py-10 text-center">
                  <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                    <Spinner className="size-5" />
                    <span className="text-xs">Loading Docker Buildx history...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : paginatedBuilds.length === 0 ? (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={8} className="py-10">
                  <Empty className="border-0 p-4">
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        <HammerIcon />
                      </EmptyMedia>
                      <EmptyTitle>
                        {statusFilter === "active" ? "No active builds" : "No build records found"}
                      </EmptyTitle>
                      <EmptyDescription>
                        {statusFilter === "active"
                          ? "Active Docker BuildKit jobs appear here while running."
                          : "Run `docker build` or `docker compose build` to inspect build steps and cache hits."}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </TableCell>
              </TableRow>
            ) : (
              paginatedBuilds.map((record) => {
                const parsed = parseBuildRef(record.ref);
                const { badgeStatus, label } = getBuildBadgeStatus(record.status);
                const isSelected = selectedRefs.includes(record.ref);
                const cachePct =
                  record.total_steps > 0
                    ? Math.round((record.cached_steps / record.total_steps) * 100)
                    : 0;

                return (
                  <TableRow
                    key={record.ref}
                    className={cn(
                      "group cursor-pointer border-border/60",
                      isSelected && "bg-primary/8 hover:bg-primary/12"
                    )}
                    onClick={() => openBuildDetail(record)}
                  >
                    <TableCell className="pl-3" onClick={(e) => toggleRow(e, record.ref)}>
                      <Checkbox checked={isSelected} className="pointer-events-none" />
                    </TableCell>
                    <TableCell className="font-medium">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-semibold text-foreground truncate max-w-[260px] group-hover:text-primary transition-colors">
                          {record.name || "Untitled build"}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigator.clipboard.writeText(parsed.refId);
                            toast.success("Build ID copied");
                          }}
                          className="w-fit text-[11px] font-mono tabular-nums text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
                          title={`Copy full ID: ${parsed.refId}`}
                        >
                          <span>{parsed.shortId}</span>
                          <CopyIcon className="size-3 opacity-0 group-hover:opacity-70" />
                        </button>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground font-mono text-xs">
                      <span className="bg-muted/60 px-1.5 py-0.5 rounded border border-border/60">
                        {parsed.builder}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Progress value={cachePct} className="w-16" />
                        <span className="font-mono tabular-nums text-[11px] text-muted-foreground">
                          {record.cached_steps}/{record.total_steps}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">
                      {formatDurationBetween(record.created_at, record.completed_at)}
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span>{formatRelativeTime(record.created_at)}</span>
                        </TooltipTrigger>
                        <TooltipContent>{formatExactDateTime(record.created_at)}</TooltipContent>
                      </Tooltip>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={badgeStatus} label={label} />
                    </TableCell>
                    <TableCell className="text-right pr-3">
                      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-foreground"
                          onClick={() => openBuildDetail(record, "logs")}
                          title="View build logs"
                        >
                          <FileTextIcon />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          onClick={() => setRefsToDelete([record.ref])}
                          title="Delete build record"
                        >
                          <TrashIcon />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        {filteredBuilds.length > 0 && (
          <DataTablePagination
            currentPage={safePage}
            totalPages={totalPages}
            pageSize={pageSize}
            setPageSize={setPageSize}
            setCurrentPage={setCurrentPage}
          />
        )}
      </div>

      {/* Delete Confirmation */}
      <AlertDialog open={!!refsToDelete} onOpenChange={(open) => !open && setRefsToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Build Record(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes {refsToDelete?.length || 0} build history record(s) from Docker
              Buildx storage. Built images will remain intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                executeDelete();
              }}
              disabled={isDeleting}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              {isDeleting && <Spinner data-icon="inline-start" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
