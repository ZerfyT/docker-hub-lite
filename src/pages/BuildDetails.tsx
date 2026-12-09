import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { toast } from "sonner";
import {
  ArrowsClockwiseIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CheckCircleIcon,
  CodeIcon,
  CopyIcon,
  CubeIcon,
  DownloadSimpleIcon,
  EyeIcon,
  FileTextIcon,
  GitBranchIcon,
  HammerIcon,
  InfoIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  WarningIcon,
  XCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { BuildDonutCharts } from "@/components/builds/BuildDonutCharts";
import { BuildHistoryChart } from "@/components/builds/BuildHistoryChart";
import {
  formatBuildDurationNs,
  formatDurationBetween,
  formatDurationMs,
  formatExactDateTime,
  formatRelativeTime,
  getBuildBadgeStatus,
  parseBuildRawLogs,
  parseBuildRef,
  parseMaterialUri,
} from "@/lib/buildUtils";
import { buildExportTimestamp, exportTextFile, sanitizeFilenamePart } from "@/lib/exportFile";
import { cn } from "@/lib/utils";
import { useStore } from "@/store/useStore";

interface InspectBuildPayload {
  inspect: {
    Name?: string;
    Ref?: string;
    Context?: string;
    Dockerfile?: string;
    VCSRepository?: string;
    VCSRevision?: string;
    StartedAt?: string;
    CompletedAt?: string;
    Duration?: number;
    Status?: string;
    NumCompletedSteps?: number;
    NumTotalSteps?: number;
    NumCachedSteps?: number;
    Labels?: { Name: string; Value: string }[];
    Config?: Record<string, any>;
    Materials?: { URI: string; Digests?: string[] }[];
    Attachments?: { Digest: string; Platform?: string; Type: string }[];
  };
  rawLogs: any[];
  localSource?: string | null;
}

function getAttachmentLabel(typeStr: string): string {
  if (typeStr.includes("provenance")) return "Provenance v1";
  if (typeStr.includes("index")) return "OCI Image Index";
  if (typeStr.includes("manifest")) return "OCI Image Manifest";
  if (typeStr.includes("sbom")) return "SBOM (SPDX)";
  return typeStr;
}

export function BuildDetails() {
  const { ref } = useParams<{ ref: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedBuilderEndpoint = useStore((s) => s.selectedBuilderEndpoint);
  const builderContext =
    searchParams.get("context") || selectedBuilderEndpoint || "default";
  const activeTab = searchParams.get("tab") || "info";

  const buildHistory = useStore((s) => s.buildHistory);
  const fetchBuildHistory = useStore((s) => s.fetchBuildHistory);

  const [payload, setPayload] = useState<InspectBuildPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Logs tab state
  const [logSearch, setLogSearch] = useState("");
  const [logFilterMode, setLogFilterMode] = useState<"all" | "errors" | "uncached">("all");
  const [expandedDigests, setExpandedDigests] = useState<Record<string, boolean>>({});

  // Attachment modal viewer state
  const [attachmentDialog, setAttachmentDialog] = useState<{
    title: string;
    digest: string;
    content: string;
    loading: boolean;
  } | null>(null);

  const fetchDetails = useCallback(async () => {
    if (!ref) return;
    setLoading(true);
    setError(null);
    try {
      const raw = await invoke<string>("inspect_build_record", {
        refId: ref,
        builderContext,
        builderName: null,
      });
      const parsed: InspectBuildPayload = JSON.parse(raw);
      setPayload(parsed);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [ref, builderContext]);

  useEffect(() => {
    fetchDetails();
    if (buildHistory.length === 0) {
      fetchBuildHistory(builderContext);
    }
  }, [fetchDetails, buildHistory.length, fetchBuildHistory, builderContext]);

  const inspect = payload?.inspect;
  const telemetry = useMemo(
    () =>
      parseBuildRawLogs(
        payload?.rawLogs || [],
        inspect?.StartedAt,
        inspect?.CompletedAt
      ),
    [payload?.rawLogs, inspect?.StartedAt, inspect?.CompletedAt]
  );

  const materials = useMemo(
    () => (inspect?.Materials || []).map((m) => parseMaterialUri(m.URI, m.Digests)),
    [inspect?.Materials]
  );

  const platforms = useMemo(() => {
    const set = new Set<string>();
    for (const m of materials) if (m.platform) set.add(m.platform);
    for (const a of inspect?.Attachments || []) if (a.Platform) set.add(a.Platform);
    return Array.from(set);
  }, [materials, inspect?.Attachments]);

  const filteredMaterials = useMemo(() => {
    if (platformFilter === "all") return materials;
    return materials.filter((m) => m.platform === platformFilter);
  }, [materials, platformFilter]);

  const filteredAttachments = useMemo(() => {
    const list = inspect?.Attachments || [];
    if (platformFilter === "all") return list;
    return list.filter((a) => !a.Platform || a.Platform === platformFilter);
  }, [inspect?.Attachments, platformFilter]);

  const relatedBuilds = useMemo(() => {
    if (!inspect?.Name) return [];
    return buildHistory.filter((b) => b.name === inspect.Name);
  }, [buildHistory, inspect?.Name]);

  const sourceCode = telemetry.snapshotSource || payload?.localSource || "";
  const sourceFilename = telemetry.snapshotFilename || inspect?.Dockerfile || "Dockerfile";
  const warnedLines = useMemo(() => {
    const set = new Set<number>();
    for (const w of telemetry.warnings) {
      for (const r of w.lines) {
        for (let ln = r.start; ln <= r.end; ln++) set.add(ln);
      }
    }
    return set;
  }, [telemetry.warnings]);

  const filteredSteps = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return telemetry.steps.filter((s) => {
      if (logFilterMode === "errors" && !s.error) return false;
      if (logFilterMode === "uncached" && s.cached) return false;
      if (!q) return true;
      const inName = s.name.toLowerCase().includes(q);
      const inLogs = s.logs.some((l) => l.text.toLowerCase().includes(q));
      const inErr = (s.error || "").toLowerCase().includes(q);
      return inName || inLogs || inErr;
    });
  }, [telemetry.steps, logSearch, logFilterMode]);

  const openAttachmentViewer = async (digest: string, typeLabel: string) => {
    if (!ref) return;
    setAttachmentDialog({ title: typeLabel, digest, content: "", loading: true });
    try {
      const content = await invoke<string>("get_build_attachment", {
        refId: ref,
        digest,
        builderContext,
        builderName: null,
      });
      let formatted = content;
      try {
        formatted = JSON.stringify(JSON.parse(content), null, 2);
      } catch {
        // Keep raw text if not JSON
      }
      setAttachmentDialog({ title: typeLabel, digest, content: formatted, loading: false });
    } catch (err) {
      setAttachmentDialog({
        title: typeLabel,
        digest,
        content: `Failed to inspect attachment: ${err}`,
        loading: false,
      });
    }
  };

  const handleExportLogs = async () => {
    if (telemetry.steps.length === 0) return;
    const lines: string[] = [];
    for (const s of telemetry.steps) {
      lines.push(
        `[${s.cached ? "CACHED" : formatDurationMs(s.durationMs)}] ${s.name}`
      );
      for (const st of s.statuses) {
        lines.push(`  - ${st.id}${st.current ? ` (${st.current} B)` : ""}`);
      }
      for (const l of s.logs) {
        lines.push(`  ${l.text.trimEnd()}`);
      }
      if (s.error) {
        lines.push(`  ERROR: ${s.error}`);
      }
    }
    const safeName = sanitizeFilenamePart(inspect?.Name || ref || "build");
    const defaultFilename = `${safeName}-build-logs-${buildExportTimestamp()}.log`;
    try {
      const target = await exportTextFile({
        content: lines.join("\n") + "\n",
        defaultFilename,
        filters: [
          { name: "Build Log", extensions: ["log", "txt"] },
          { name: "All Files", extensions: ["*"] },
        ],
      });
      if (target) toast.success(`Exported build logs to ${target}`);
    } catch (err) {
      toast.error(`Failed to export build logs: ${err}`);
    }
  };

  if (loading && !payload) {
    return (
      <div className="flex h-64 w-full flex-col items-center justify-center gap-2.5 text-muted-foreground">
        <Spinner className="size-5" />
        <span className="text-xs font-mono">Inspecting build record {ref?.slice(0, 12)}...</span>
      </div>
    );
  }

  if (error || !inspect) {
    return (
      <div className="flex flex-col gap-4">
        <Button variant="ghost" size="sm" className="w-fit" onClick={() => navigate("/builds")}>
          <CaretLeftIcon data-icon="inline-start" /> Back to Builds
        </Button>
        <Alert variant="destructive">
          <XCircleIcon />
          <AlertTitle>Unable to inspect build record</AlertTitle>
          <AlertDescription className="text-xs">{error || "Record not found"}</AlertDescription>
        </Alert>
      </div>
    );
  }

  const totalSteps = inspect.NumTotalSteps ?? telemetry.steps.length;
  const cachedSteps = inspect.NumCachedSteps ?? telemetry.steps.filter((s) => s.cached).length;
  const nonCachedSteps = Math.max(0, totalSteps - cachedSteps);
  const durationLabel = formatBuildDurationNs(
    inspect.Duration,
    inspect.StartedAt,
    inspect.CompletedAt
  );
  const { badgeStatus, label: statusLabel } = getBuildBadgeStatus(inspect.Status);
  const fullRef = inspect.Ref || ref || "";
  const shortId = fullRef.slice(0, 12);

  const handleDeleteBuild = async () => {
    if (!fullRef) return;
    setIsDeleting(true);
    try {
      await invoke("remove_build_records", {
        refs: [fullRef],
        builderContext,
        builderName: null,
      });
      toast.success("Build record deleted");
      await fetchBuildHistory(builderContext);
      navigate("/builds");
    } catch (err) {
      toast.error(`Failed to delete build record: ${err}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const toggleAllSteps = (expand: boolean) => {
    if (!expand) {
      setExpandedDigests({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const s of filteredSteps) next[s.digest] = true;
    setExpandedDigests(next);
  };

  const tabs = [
    { id: "info", label: "Info", icon: InfoIcon },
    { id: "source", label: "Source", icon: CodeIcon },
    { id: "logs", label: "Logs", icon: FileTextIcon },
    { id: "history", label: `History (${relatedBuilds.length})`, icon: GitBranchIcon },
  ];

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[460px] gap-4">
      {/* Header Card — mirrors ContainerDetails.tsx */}
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg border border-border bg-card">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => navigate("/builds")}
            title="Back to builds"
          >
            <CaretLeftIcon />
          </Button>

          <div className="size-9 rounded-lg bg-primary/10 text-primary border border-primary/20 flex items-center justify-center shrink-0">
            <HammerIcon className="size-5" weight="duotone" />
          </div>

          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight text-foreground truncate">
                {inspect.Name || "Build Record"}
              </h2>
              <StatusBadge status={badgeStatus} label={statusLabel} />
              {telemetry.warnings.length > 0 && (
                <Badge variant="warning" className="gap-1">
                  <WarningIcon weight="fill" />
                  {telemetry.warnings.length}
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground tabular-nums">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(fullRef);
                  toast.success("Build Ref copied");
                }}
                className="hover:text-foreground hover:underline flex items-center gap-1"
                title={`Copy full Build Ref: ${fullRef}`}
              >
                <span>{shortId}</span>
                <CopyIcon className="size-3 opacity-60" />
              </button>
              <span>•</span>
              <span className="bg-muted px-1.5 py-0.5 rounded border border-border text-[11px] truncate max-w-[140px]">
                {builderContext}
              </span>
              <span>•</span>
              <span>{durationLabel}</span>
              <span className="hidden md:inline">•</span>
              <span className="hidden md:inline">
                {cachedSteps}/{totalSteps} cached
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-lg border border-border self-start sm:self-auto shrink-0">
          {platforms.length > 0 && (
            <Select value={platformFilter} onValueChange={setPlatformFilter}>
              <SelectTrigger className="h-7 w-32 text-xs font-mono border-0 bg-transparent shadow-none">
                <SelectValue placeholder="Platform" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all" className="text-xs font-mono">
                    All platforms
                  </SelectItem>
                  {platforms.map((p) => (
                    <SelectItem key={p} value={p} className="text-xs font-mono">
                      {p}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          )}

          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={handleExportLogs}
            disabled={telemetry.steps.length === 0}
            title="Export build logs"
          >
            <DownloadSimpleIcon data-icon="inline-start" />
            <span className="hidden sm:inline">Export</span>
          </Button>

          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={fetchDetails}
            disabled={loading}
            title="Refresh build details"
          >
            <ArrowsClockwiseIcon
              data-icon="inline-start"
              className={cn(loading && "animate-spin")}
            />
            <span className="hidden sm:inline">Refresh</span>
          </Button>

          <Button
            size="icon-sm"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            onClick={() => setShowDeleteDialog(true)}
            title="Delete build record"
          >
            <TrashIcon />
          </Button>
        </div>
      </div>

      {/* Tabs Navigation — mirrors ContainerDetails.tsx */}
      <Tabs
        value={activeTab}
        onValueChange={(t) =>
          setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set("tab", t);
            return next;
          })
        }
        className="flex-1 min-h-0 flex flex-col gap-3"
      >
        <TabsList className="shrink-0 w-full justify-start overflow-x-auto">
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id} className="gap-1.5 text-xs">
              <tab.icon
                className="size-3.5"
                weight={activeTab === tab.id ? "fill" : "regular"}
              />
              <span>{tab.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="flex-1 min-h-0 overflow-hidden rounded-lg border border-border bg-card">
          {/* TAB 1: INFO */}
          {activeTab === "info" && (
            <ScrollArea className="h-full w-full">
              <div className="p-4 flex flex-col gap-4">
            {/* Source Details */}
            <Card>
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-sm">Source details</CardTitle>
              </CardHeader>
              <CardContent className="p-4 flex flex-col gap-2.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-1 items-center">
                  <span className="text-muted-foreground">File name</span>
                  <span className="font-mono text-foreground">{inspect.Dockerfile || "Dockerfile"}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-1 items-center">
                  <span className="text-muted-foreground">Build context</span>
                  <span className="font-mono text-foreground truncate" title={inspect.Context}>
                    {inspect.Context || "-"}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-1 items-center">
                  <span className="text-muted-foreground">Remote source location</span>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-info truncate">
                      {inspect.VCSRepository || "-"}
                    </span>
                    {inspect.VCSRepository && (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => {
                          navigator.clipboard.writeText(inspect.VCSRepository || "");
                          toast.success("Repository URL copied");
                        }}
                      >
                        <CopyIcon />
                      </Button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-1 items-center">
                  <span className="text-muted-foreground">Revision</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-info">
                      {inspect.VCSRevision ? inspect.VCSRevision.slice(0, 7) : "-"}
                    </span>
                    {inspect.VCSRevision && (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => {
                          navigator.clipboard.writeText(inspect.VCSRevision || "");
                          toast.success("Commit hash copied");
                        }}
                      >
                        <CopyIcon />
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Build Timing */}
            <Card>
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-sm">Build timing</CardTitle>
              </CardHeader>
              <CardContent className="p-4 flex flex-col gap-4">
                <BuildDonutCharts
                  realTimeMs={telemetry.totalRealMs}
                  accumulatedMs={telemetry.accumulatedMs}
                  cachedSteps={cachedSteps}
                  totalSteps={totalSteps}
                  parallelPercent={telemetry.parallelPercent}
                  realBreakdown={telemetry.realBreakdown}
                  accumulatedBreakdown={telemetry.accumulatedBreakdown}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 pt-3 border-t border-border text-xs">
                  <div className="flex items-center justify-between py-1">
                    <span className="text-muted-foreground">Build start time</span>
                    <span className="font-mono tabular-nums text-foreground">
                      {formatExactDateTime(inspect.StartedAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-muted-foreground">Cached steps</span>
                    <span className="font-mono tabular-nums font-semibold text-foreground">
                      {cachedSteps}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-muted-foreground">Build end time</span>
                    <span className="font-mono tabular-nums text-foreground">
                      {formatExactDateTime(inspect.CompletedAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-muted-foreground">Non-cached steps</span>
                    <span className="font-mono tabular-nums font-semibold text-foreground">
                      {nonCachedSteps}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-muted-foreground">Total build time</span>
                    <span className="font-mono tabular-nums font-semibold text-foreground">
                      {durationLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-muted-foreground">Total steps</span>
                    <span className="font-mono tabular-nums font-semibold text-foreground">
                      {totalSteps}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Dependencies */}
            <Card>
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-sm">Dependencies</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {filteredMaterials.length === 0 ? (
                  <div className="p-4 text-xs text-muted-foreground">
                    No external base image dependencies recorded.
                  </div>
                ) : (
                  <Table>
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead>Source</TableHead>
                        <TableHead>Platform</TableHead>
                        <TableHead>Digest</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredMaterials.map((m, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-mono font-medium text-foreground">
                            <div className="flex items-center gap-2">
                              <CubeIcon className="size-3.5 text-muted-foreground shrink-0" />
                              <span>{m.name}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {m.platform}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-muted-foreground">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate max-w-[260px]" title={m.digest}>
                                {m.digest.replace(/^sha256:/, "")}
                              </span>
                              {m.digest !== "-" && (
                                <Button
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={() => {
                                    navigator.clipboard.writeText(m.digest);
                                    toast.success("Digest copied");
                                  }}
                                >
                                  <CopyIcon />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            {/* Configuration & Labels */}
            <Card>
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-sm">Configuration</CardTitle>
              </CardHeader>
              <CardContent className="p-4 flex flex-col gap-3 text-xs">
                {(!inspect.Labels || inspect.Labels.length === 0) &&
                (!inspect.Config || Object.keys(inspect.Config).length === 0) ? (
                  <span className="text-muted-foreground">No additional configurations found</span>
                ) : (
                  <>
                    {inspect.Config && Object.keys(inspect.Config).length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(inspect.Config).map(([k, v]) => (
                          <Badge key={k} variant="secondary" className="font-mono text-[11px]">
                            {k}: {typeof v === "object" ? JSON.stringify(v) : String(v)}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {inspect.Labels && inspect.Labels.length > 0 && (
                      <div className="flex flex-col gap-1.5 pt-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Labels
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {inspect.Labels.map((l) => (
                            <Badge key={l.Name} variant="outline" className="font-mono text-[11px]">
                              {l.Name}={l.Value}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>

            {/* Build Results & Output Tags */}
            <Card>
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-sm">Build results</CardTitle>
              </CardHeader>
              <CardContent className="p-0 flex flex-col">
                {filteredAttachments.length === 0 ? (
                  <div className="p-4 text-xs text-muted-foreground">
                    No exported build artifacts recorded.
                  </div>
                ) : (
                  <Table>
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead>Artifact</TableHead>
                        <TableHead>Platform</TableHead>
                        <TableHead>Digest</TableHead>
                        <TableHead className="text-right pr-3">Inspect</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredAttachments.map((att, idx) => (
                        <TableRow key={`${att.Digest}-${idx}`}>
                          <TableCell className="font-medium text-foreground">
                            {getAttachmentLabel(att.Type)}
                          </TableCell>
                          <TableCell>
                            {att.Platform ? (
                              <Badge variant="outline" className="font-mono text-[11px]">
                                {att.Platform}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">-</span>
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-muted-foreground">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate max-w-[260px]" title={att.Digest}>
                                {att.Digest.replace(/^sha256:/, "")}
                              </span>
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                onClick={() => {
                                  navigator.clipboard.writeText(att.Digest);
                                  toast.success("Artifact digest copied");
                                }}
                              >
                                <CopyIcon />
                              </Button>
                            </div>
                          </TableCell>
                          <TableCell className="text-right pr-3">
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() =>
                                openAttachmentViewer(att.Digest, getAttachmentLabel(att.Type))
                              }
                              title="Inspect artifact JSON"
                            >
                              <EyeIcon />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}

                {telemetry.outputTags.length > 0 && (
                  <div className="border-t border-border">
                    <Table>
                      <TableHeader className="bg-muted/50">
                        <TableRow>
                          <TableHead>Tags</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {telemetry.outputTags.map((tag) => (
                          <TableRow key={tag}>
                            <TableCell className="font-mono text-xs text-foreground">
                              {tag}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
              </div>
            </ScrollArea>
          )}

          {/* TAB 2: SOURCE */}
          {activeTab === "source" && (
            <div className="h-full flex flex-col">
              <div className="px-3.5 py-2 border-b border-border bg-card flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 text-xs font-mono">
                  <CodeIcon className="size-4 text-muted-foreground" />
                  <span className="font-semibold text-foreground">{sourceFilename}</span>
                  {platforms[0] && (
                    <Badge variant="outline" className="text-[10px]">
                      {platforms[0]}
                    </Badge>
                  )}
                </div>
                {sourceCode && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard.writeText(sourceCode);
                      toast.success("Dockerfile copied");
                    }}
                  >
                    <CopyIcon data-icon="inline-start" /> Copy Source
                  </Button>
                )}
              </div>

              {telemetry.warnings.length > 0 && (
                <div className="px-3.5 pt-3 flex flex-col gap-2 shrink-0 bg-card">
                  {telemetry.warnings.map((w, idx) => (
                    <Alert key={idx} variant="warning">
                      <WarningIcon />
                      <AlertTitle className="text-xs font-semibold">{w.short}</AlertTitle>
                      <AlertDescription className="text-xs flex flex-col gap-1">
                        {w.detail.map((d, j) => (
                          <span key={j}>{d}</span>
                        ))}
                        {w.url && (
                          <button
                            type="button"
                            onClick={() => openUrl(w.url!)}
                            className="text-info hover:underline w-fit font-mono text-[11px]"
                          >
                            {w.url}
                          </button>
                        )}
                      </AlertDescription>
                    </Alert>
                  ))}
                </div>
              )}

              <div className="flex-1 min-h-0 bg-terminal text-terminal-foreground">
                {sourceCode ? (
                  <ScrollArea className="h-full w-full [&_[data-slot=scroll-area-viewport]>div]:!block">
                    <div className="p-3 font-mono text-xs leading-relaxed">
                      {sourceCode.split("\n").map((line, i) => {
                        const ln = i + 1;
                        const isWarned = warnedLines.has(ln);
                        return (
                          <div
                            key={ln}
                            className={cn(
                              "flex gap-4 px-2 py-0.5 rounded-xs",
                              isWarned && "bg-warning/15 border-l-2 border-warning"
                            )}
                          >
                            <span className="w-8 text-right select-none text-terminal-muted tabular-nums shrink-0">
                              {ln}
                            </span>
                            <span className="whitespace-pre-wrap break-all select-text">
                              {line || " "}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </ScrollArea>
                ) : (
                  <div className="h-full flex items-center justify-center p-10 bg-card">
                    <Empty className="border-0">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <CodeIcon />
                        </EmptyMedia>
                        <EmptyTitle>Dockerfile source unavailable</EmptyTitle>
                        <EmptyDescription>
                          This build record has no embedded source snapshot and{" "}
                          <code>{inspect.Context}/{inspect.Dockerfile}</code> could not be read on
                          disk.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: LOGS */}
          {activeTab === "logs" && (
            <div className="h-full flex flex-col">
              <div className="px-3.5 py-2 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 flex-wrap">
                <InputGroup className="w-56 h-7 bg-background">
                  <InputGroupAddon align="inline-start">
                    <MagnifyingGlassIcon className="size-3.5" />
                  </InputGroupAddon>
                  <InputGroupInput
                    className="h-7 text-xs font-mono"
                    placeholder="Filter steps or logs..."
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                  />
                  {logSearch && (
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton
                        size="icon-xs"
                        onClick={() => setLogSearch("")}
                        aria-label="Clear filter"
                      >
                        <XIcon />
                      </InputGroupButton>
                    </InputGroupAddon>
                  )}
                </InputGroup>

                <ToggleGroup
                  type="single"
                  value={logFilterMode}
                  onValueChange={(v) => {
                    if (v) setLogFilterMode(v as "all" | "errors" | "uncached");
                  }}
                  variant="outline"
                  size="sm"
                >
                  <ToggleGroupItem value="all" className="h-7 text-[11px] px-2">
                    All steps
                  </ToggleGroupItem>
                  <ToggleGroupItem value="uncached" className="h-7 text-[11px] px-2">
                    Executed
                  </ToggleGroupItem>
                  <ToggleGroupItem value="errors" className="h-7 text-[11px] px-2">
                    Errors
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              <div className="flex items-center gap-1.5">
                <Button variant="outline" size="sm" onClick={() => toggleAllSteps(true)}>
                  Expand All
                </Button>
                <Button variant="outline" size="sm" onClick={() => toggleAllSteps(false)}>
                  Collapse
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportLogs}
                  disabled={telemetry.steps.length === 0}
                >
                  <DownloadSimpleIcon data-icon="inline-start" /> Export Logs
                </Button>
              </div>
              </div>

              {/* Column Header (replaces detached full-width time ruler) */}
              <div className="px-3.5 pr-4 py-1.5 border-b border-border bg-muted/40 flex items-center justify-between gap-3 text-[11px] font-medium text-muted-foreground shrink-0">
                <span>Build steps ({filteredSteps.length})</span>
                <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums text-[10px]">
                  <span
                    className="hidden md:flex items-center justify-between w-28 text-muted-foreground"
                    title="Execution window of each step from 0s to total build duration"
                  >
                    <span>0s</span>
                    <span className="font-sans uppercase tracking-wider text-[9px] opacity-75">
                      Timeline
                    </span>
                    <span>{formatDurationMs(telemetry.totalRealMs)}</span>
                  </span>
                  <span className="w-14 text-right">Cache</span>
                  <span className="w-14 text-right">Time</span>
                  <span className="w-4" />
                </div>
              </div>

              <div className="flex-1 min-h-0 bg-terminal text-terminal-foreground">
                {filteredSteps.length === 0 ? (
                  <div className="h-full flex items-center justify-center p-10 bg-card">
                    <Empty className="border-0">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <FileTextIcon />
                        </EmptyMedia>
                        <EmptyTitle>No build steps to display</EmptyTitle>
                        <EmptyDescription>
                          No BuildKit vertices match your current filter criteria.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  </div>
                ) : (
                  <ScrollArea className="h-full w-full [&_[data-slot=scroll-area-viewport]>div]:!block">
                  <div className="w-full divide-y divide-border/60 font-mono text-xs">
                    {filteredSteps.map((step) => {
                      const hasChildren =
                        step.statuses.length > 0 || step.logs.length > 0 || Boolean(step.error);
                      const isExpanded = Boolean(expandedDigests[step.digest]);
                      const totalSafe = Math.max(telemetry.totalRealMs, 1);
                      const leftPct = Math.min(95, (step.offsetMs / totalSafe) * 100);
                      const widthPct = Math.max(
                        1.5,
                        Math.min(100 - leftPct, (step.durationMs / totalSafe) * 100)
                      );

                      return (
                        <div key={step.digest} className="flex flex-col w-full min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              hasChildren &&
                              setExpandedDigests((prev) => ({
                                ...prev,
                                [step.digest]: !prev[step.digest],
                              }))
                            }
                            className={cn(
                              "w-full max-w-full overflow-hidden text-left px-3.5 pr-4 py-2 flex items-center justify-between gap-3 hover:bg-muted/40 transition-colors",
                              !hasChildren && "cursor-default"
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              {step.error ? (
                                <XCircleIcon
                                  className="size-3.5 text-destructive shrink-0"
                                  weight="fill"
                                />
                              ) : (
                                <CheckCircleIcon
                                  className="size-3.5 text-success shrink-0"
                                  weight="fill"
                                />
                              )}
                              <span
                                className={cn(
                                  "truncate block min-w-0",
                                  step.error ? "text-destructive font-semibold" : "text-terminal-foreground"
                                )}
                                title={step.name}
                              >
                                {step.name}
                              </span>
                            </div>

                            <div className="flex items-center gap-2.5 shrink-0">
                              <div
                                className="hidden md:block w-28 h-1.5 rounded-full bg-muted relative overflow-hidden"
                                title={`Started at +${formatDurationMs(step.offsetMs)} • Duration ${formatDurationMs(step.durationMs)}`}
                              >
                                <div
                                  className={cn(
                                    "absolute top-0 bottom-0 rounded-full",
                                    step.error
                                      ? "bg-destructive"
                                      : step.cached
                                      ? "bg-info/60"
                                      : "bg-success"
                                  )}
                                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                />
                              </div>

                              <div className="w-14 flex justify-end shrink-0">
                                {step.cached && (
                                  <Badge variant="info" className="text-[10px] h-4 px-1.5">
                                    CACHED
                                  </Badge>
                                )}
                              </div>

                              <span className="w-14 text-right tabular-nums text-terminal-muted shrink-0">
                                {formatDurationMs(step.durationMs)}
                              </span>

                              <span className="w-4 flex items-center justify-center text-terminal-muted shrink-0">
                                {hasChildren ? (
                                  isExpanded ? (
                                    <CaretDownIcon className="size-3.5" />
                                  ) : (
                                    <CaretRightIcon className="size-3.5" />
                                  )
                                ) : null}
                              </span>
                            </div>
                          </button>

                          {isExpanded && hasChildren && (
                            <div className="px-9 py-2.5 bg-muted/20 border-t border-border/40 flex flex-col gap-1.5 text-[11px]">
                              {step.statuses.map((st, idx) => (
                                <div
                                  key={`${st.id}-${idx}`}
                                  className="flex items-center justify-between gap-4 text-terminal-muted"
                                >
                                  <span className="truncate">{st.id}</span>
                                  <div className="flex items-center gap-3 tabular-nums shrink-0">
                                    {typeof st.current === "number" && st.current > 0 && (
                                      <span>{st.current} B</span>
                                    )}
                                    <span>
                                      {formatDurationBetween(st.started, st.completed)}
                                    </span>
                                  </div>
                                </div>
                              ))}
                              {step.logs.map((line, idx) => (
                                <pre
                                  key={idx}
                                  className={cn(
                                    "whitespace-pre-wrap break-all select-text",
                                    line.stream === 2
                                      ? "text-destructive"
                                      : "text-terminal-foreground"
                                  )}
                                >
                                  {line.text.trimEnd()}
                                </pre>
                              ))}
                              {step.error && (
                                <div className="p-2 rounded-md bg-destructive/10 border border-destructive/30 text-destructive">
                                  ERROR: {step.error}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              )}
              </div>
            </div>
          )}

          {/* TAB 4: HISTORY */}
          {activeTab === "history" && (
            <ScrollArea className="h-full w-full">
              <div className="p-4 flex flex-col gap-4">
            <Card>
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-sm">Related history</CardTitle>
                <CardDescription className="text-xs">
                  Review how the current build compares to up to 30 related builds for{" "}
                  <span className="font-mono text-foreground">{inspect.Name}</span>.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4">
                {relatedBuilds.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    No related build history available.
                  </div>
                ) : (
                  <BuildHistoryChart
                    records={relatedBuilds}
                    currentRefId={inspect.Ref || ref || ""}
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3 border-b border-border">
                <CardTitle className="text-sm">Past builds</CardTitle>
                <CardDescription className="text-xs">
                  Select any related build to inspect its steps, cache usage, and logs.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>ID</TableHead>
                      <TableHead>Builder</TableHead>
                      <TableHead>Cache</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead>Created</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {relatedBuilds.map((r) => {
                      const p = parseBuildRef(r.ref);
                      const isCurrent = p.refId === (inspect.Ref || ref);
                      const isOk = r.status.toLowerCase() === "completed";
                      const pct =
                        r.total_steps > 0
                          ? Math.round((r.cached_steps / r.total_steps) * 100)
                          : 0;
                      return (
                        <TableRow
                          key={r.ref}
                          className={cn(
                            "cursor-pointer border-border/60",
                            isCurrent && "bg-primary/8 font-medium"
                          )}
                          onClick={() =>
                            navigate(
                              `/builds/${encodeURIComponent(p.refId)}?context=${encodeURIComponent(
                                p.context || builderContext
                              )}`
                            )
                          }
                        >
                          <TableCell>
                            <div className="flex items-center gap-2">
                              {isOk ? (
                                <CheckCircleIcon
                                  className="size-3.5 text-success shrink-0"
                                  weight="fill"
                                />
                              ) : (
                                <XCircleIcon
                                  className="size-3.5 text-destructive shrink-0"
                                  weight="fill"
                                />
                              )}
                              <span className="truncate">{r.name}</span>
                              {isCurrent && (
                                <Badge variant="secondary" className="text-[10px]">
                                  Current
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="font-mono tabular-nums text-muted-foreground">
                            {p.shortId}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="font-mono text-[10px]">
                              {p.builder}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <Progress value={pct} className="w-16" />
                              <span className="font-mono tabular-nums text-[11px] text-muted-foreground">
                                {r.cached_steps}/{r.total_steps}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono tabular-nums text-muted-foreground">
                            {formatDurationBetween(r.created_at, r.completed_at)}
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {formatRelativeTime(r.created_at)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
              </div>
            </ScrollArea>
          )}
        </div>
      </Tabs>

      {/* Delete Build Confirmation — mirrors ContainerDetails.tsx */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Build Record {inspect.Name || shortId}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the build history record and its BuildKit trace logs. Built
              Docker images will remain intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDeleteBuild();
              }}
              disabled={isDeleting}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              {isDeleting && <Spinner data-icon="inline-start" />}
              Delete Build
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Attachment Inspector Modal */}
      <Dialog
        open={!!attachmentDialog}
        onOpenChange={(open) => !open && setAttachmentDialog(null)}
      >
        <DialogContent className="sm:max-w-[680px]">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">
              {attachmentDialog?.title}
            </DialogTitle>
            <DialogDescription className="text-xs font-mono truncate">
              {attachmentDialog?.digest}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-terminal-border bg-terminal text-terminal-foreground overflow-hidden">
            {attachmentDialog?.loading ? (
              <div className="flex items-center justify-center p-10 gap-2 text-xs">
                <Spinner />
                <span>Loading attachment payload...</span>
              </div>
            ) : (
              <ScrollArea className="h-[380px] w-full">
                <pre className="p-3.5 text-xs font-mono whitespace-pre-wrap break-all leading-relaxed select-text">
                  {attachmentDialog?.content}
                </pre>
              </ScrollArea>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
