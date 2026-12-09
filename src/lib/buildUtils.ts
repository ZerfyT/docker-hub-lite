export interface ParsedBuildRef {
  raw: string;
  context: string;
  builder: string;
  refId: string;
  shortId: string;
}

export interface BuildVertexStatus {
  id: string;
  name: string;
  current?: number;
  total?: number;
  started?: string;
  completed?: string;
}

export interface BuildVertexLogLine {
  timestamp?: string;
  stream: number;
  text: string;
}

export interface BuildStep {
  digest: string;
  name: string;
  inputs: string[];
  started?: string;
  completed?: string;
  offsetMs: number;
  durationMs: number;
  cached: boolean;
  error?: string;
  category: TimingCategory;
  statuses: BuildVertexStatus[];
  logs: BuildVertexLogLine[];
}

export interface BuildWarning {
  vertex: string;
  level: number;
  short: string;
  detail: string[];
  url?: string;
  filename?: string;
  sourceCode?: string;
  lines: { start: number; end: number }[];
}

export type TimingCategory =
  | "Local file transfers"
  | "Image pulls"
  | "Executions"
  | "File operations"
  | "Result exports"
  | "Idle";

export interface TimingBreakdownItem {
  category: TimingCategory;
  durationMs: number;
  percent: number;
  colorVar: string;
}

export interface ParsedBuildTelemetry {
  steps: BuildStep[];
  warnings: BuildWarning[];
  outputTags: string[];
  totalRealMs: number;
  accumulatedMs: number;
  parallelPercent: number;
  realBreakdown: TimingBreakdownItem[];
  accumulatedBreakdown: TimingBreakdownItem[];
  snapshotSource?: string;
  snapshotFilename?: string;
}

export interface ParsedMaterial {
  rawUri: string;
  name: string;
  platform: string;
  digest: string;
}

export function parseBuildRef(raw: string): ParsedBuildRef {
  const parts = raw.split("/").filter(Boolean);
  if (parts.length >= 3) {
    const context = parts[0];
    const builder = parts[1];
    const refId = parts.slice(2).join("/");
    return { raw, context, builder, refId, shortId: refId.slice(0, 6) };
  }
  const refId = parts[parts.length - 1] || raw;
  return { raw, context: "default", builder: "default", refId, shortId: refId.slice(0, 6) };
}

export function decodeBase64Utf8(b64?: string): string {
  if (!b64) return "";
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  } catch {
    return b64;
  }
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0.0s";
  if (ms < 60_000) {
    return `${(ms / 1000).toFixed(1)}s`;
  }
  const totalSec = Math.round(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  return `${mins}m ${secs}s`;
}

export function formatDurationBetween(startIso?: string, endIso?: string): string {
  if (!startIso || !endIso) return "-";
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return "-";
  return formatDurationMs(end - start);
}

export function formatBuildDurationNs(ns?: number, startIso?: string, endIso?: string): string {
  if (typeof ns === "number" && Number.isFinite(ns) && ns > 0) {
    return formatDurationMs(ns / 1_000_000);
  }
  return formatDurationBetween(startIso, endIso);
}

export function getDurationMs(ns?: number, startIso?: string, endIso?: string): number {
  if (typeof ns === "number" && Number.isFinite(ns) && ns > 0) {
    return ns / 1_000_000;
  }
  if (!startIso || !endIso) return 0;
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  return !Number.isNaN(start) && !Number.isNaN(end) && end > start ? end - start : 0;
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return "-";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "-";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} ${months === 1 ? "month" : "months"} ago`;
  const years = Math.floor(days / 365);
  return `${years} ${years === 1 ? "year" : "years"} ago`;
}

export function formatExactDateTime(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function parseMaterialUri(uri: string, digests?: string[]): ParsedMaterial {
  let name = uri;
  let platform = "linux/amd64";
  try {
    if (uri.startsWith("pkg:docker/")) {
      const rest = uri.slice("pkg:docker/".length);
      const [pkgPart, queryPart] = rest.split("?");
      name = decodeURIComponent(pkgPart).replace(/@/, ":");
      if (queryPart) {
        const params = new URLSearchParams(queryPart);
        const plat = params.get("platform");
        if (plat) platform = plat;
      }
    }
  } catch {
    // Fallback to raw URI
  }
  return {
    rawUri: uri,
    name,
    platform,
    digest: digests?.[0] || "-",
  };
}

function classifyVertexCategory(name: string): TimingCategory {
  const lower = name.toLowerCase();
  if (
    lower.includes("load build definition") ||
    lower.includes("load build context") ||
    lower.includes("load .dockerignore")
  ) {
    return "Local file transfers";
  }
  if (lower.includes("load metadata") || /\bfrom\b/.test(lower)) {
    return "Image pulls";
  }
  if (
    lower.includes("exporting") ||
    lower.includes("naming to") ||
    lower.includes("unpacking")
  ) {
    return "Result exports";
  }
  if (
    /^\[\s*\d+\/\d+\]\s*(copy|add|workdir)\b/i.test(lower) ||
    lower.includes("] copy ") ||
    lower.includes("] add ") ||
    lower.includes("] workdir ")
  ) {
    return "File operations";
  }
  return "Executions";
}

const CATEGORY_COLOR_VARS: Record<TimingCategory, string> = {
  "Local file transfers": "var(--chart-2)",
  "Image pulls": "var(--chart-1)",
  Executions: "var(--info)",
  "File operations": "var(--chart-4)",
  "Result exports": "var(--chart-5)",
  Idle: "var(--muted-foreground)",
};

export function parseBuildRawLogs(
  rawLogs: any[] = [],
  startedAtIso?: string,
  completedAtIso?: string
): ParsedBuildTelemetry {
  const vertexMap = new Map<string, any>();
  const statusMap = new Map<string, Map<string, BuildVertexStatus>>();
  const logMap = new Map<string, BuildVertexLogLine[]>();
  const warnings: BuildWarning[] = [];
  const warningKeys = new Set<string>();
  const outputTagsSet = new Set<string>();

  for (const frame of rawLogs) {
    if (!frame || typeof frame !== "object") continue;

    if (Array.isArray(frame.vertexes)) {
      for (const v of frame.vertexes) {
        if (!v?.digest) continue;
        const prev = vertexMap.get(v.digest) || {};
        vertexMap.set(v.digest, {
          ...prev,
          ...v,
          inputs: v.inputs ?? prev.inputs ?? [],
          started: v.started || prev.started,
          completed: v.completed || prev.completed,
          cached: Boolean(v.cached || prev.cached),
          error: v.error || prev.error,
        });
      }
    }

    if (Array.isArray(frame.statuses)) {
      for (const s of frame.statuses) {
        if (!s?.vertex) continue;
        const idStr = String(s.id || s.name || "");
        if (idStr.startsWith("naming to ")) {
          const tag = idStr.slice("naming to ".length).trim();
          if (tag) outputTagsSet.add(tag);
        }
        let vStatuses = statusMap.get(s.vertex);
        if (!vStatuses) {
          vStatuses = new Map();
          statusMap.set(s.vertex, vStatuses);
        }
        const prev = vStatuses.get(idStr);
        vStatuses.set(idStr, {
          id: idStr,
          name: s.name || prev?.name || "",
          current: typeof s.current === "number" ? s.current : prev?.current,
          total: typeof s.total === "number" ? s.total : prev?.total,
          started: s.started || prev?.started,
          completed: s.completed || prev?.completed,
        });
      }
    }

    if (Array.isArray(frame.logs)) {
      for (const l of frame.logs) {
        if (!l?.vertex) continue;
        const decoded = decodeBase64Utf8(l.data ?? l.msg);
        if (!decoded) continue;
        const list = logMap.get(l.vertex) || [];
        list.push({
          timestamp: l.timestamp,
          stream: typeof l.stream === "number" ? l.stream : 1,
          text: decoded,
        });
        logMap.set(l.vertex, list);
      }
    }

    if (Array.isArray(frame.warnings)) {
      for (const w of frame.warnings) {
        const shortText = decodeBase64Utf8(w.short);
        const key = `${w.vertex || ""}:${shortText}`;
        if (warningKeys.has(key)) continue;
        warningKeys.add(key);

        const detail = Array.isArray(w.detail)
          ? w.detail.map((d: string) => decodeBase64Utf8(d)).filter(Boolean)
          : [];
        const sourceCode = w.sourceInfo?.data
          ? decodeBase64Utf8(w.sourceInfo.data)
          : undefined;
        const lines = Array.isArray(w.range)
          ? w.range.map((r: any) => ({
              start: r?.start?.line ?? 1,
              end: r?.end?.line ?? r?.start?.line ?? 1,
            }))
          : [];

        warnings.push({
          vertex: w.vertex || "",
          level: typeof w.level === "number" ? w.level : 1,
          short: shortText || "Dockerfile build warning",
          detail,
          url: w.url,
          filename: w.sourceInfo?.filename,
          sourceCode,
          lines,
        });
      }
    }
  }

  let buildStartMs = startedAtIso ? Date.parse(startedAtIso) : NaN;
  const vertexValues = Array.from(vertexMap.values());
  if (Number.isNaN(buildStartMs)) {
    const validStarts = vertexValues
      .map((v) => (v.started ? Date.parse(v.started) : NaN))
      .filter((t) => !Number.isNaN(t));
    buildStartMs = validStarts.length > 0 ? Math.min(...validStarts) : Date.now();
  }

  let buildEndMs = completedAtIso ? Date.parse(completedAtIso) : NaN;
  if (Number.isNaN(buildEndMs)) {
    const validEnds = vertexValues
      .map((v) => (v.completed ? Date.parse(v.completed) : NaN))
      .filter((t) => !Number.isNaN(t));
    buildEndMs = validEnds.length > 0 ? Math.max(...validEnds) : buildStartMs;
  }

  const totalRealMs = Math.max(0, buildEndMs - buildStartMs);

  const steps: BuildStep[] = vertexValues
    .map((v) => {
      const sMs = v.started ? Date.parse(v.started) : buildStartMs;
      const eMs = v.completed ? Date.parse(v.completed) : sMs;
      const safeStart = Number.isNaN(sMs) ? buildStartMs : sMs;
      const safeEnd = Number.isNaN(eMs) ? safeStart : Math.max(safeStart, eMs);
      const name = String(v.name || "Unnamed step");
      return {
        digest: String(v.digest),
        name,
        inputs: Array.isArray(v.inputs) ? v.inputs : [],
        started: v.started,
        completed: v.completed,
        offsetMs: Math.max(0, safeStart - buildStartMs),
        durationMs: Math.max(0, safeEnd - safeStart),
        cached: Boolean(v.cached),
        error: v.error ? String(v.error) : undefined,
        category: classifyVertexCategory(name),
        statuses: Array.from(statusMap.get(v.digest)?.values() || []),
        logs: logMap.get(v.digest) || [],
      };
    })
    .sort((a, b) => a.offsetMs - b.offsetMs || a.name.localeCompare(b.name));

  // Category summation & parallel execution calculation
  const accCategoryMs: Record<TimingCategory, number> = {
    "Local file transfers": 0,
    "Image pulls": 0,
    Executions: 0,
    "File operations": 0,
    "Result exports": 0,
    Idle: 0,
  };

  let accumulatedMs = 0;
  const activeIntervals: [number, number][] = [];

  for (const step of steps) {
    if (step.durationMs > 0) {
      accCategoryMs[step.category] += step.durationMs;
      accumulatedMs += step.durationMs;
      activeIntervals.push([step.offsetMs, step.offsetMs + step.durationMs]);
    }
  }

  // Merge active intervals to find wall-clock busy vs idle time
  activeIntervals.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const iv of activeIntervals) {
    if (merged.length === 0 || iv[0] > merged[merged.length - 1][1]) {
      merged.push([iv[0], iv[1]]);
    } else {
      merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], iv[1]);
    }
  }
  const activeWallMs = merged.reduce((sum, [s, e]) => sum + (e - s), 0);
  const idleMs = Math.max(0, totalRealMs - activeWallMs);
  accCategoryMs.Idle = idleMs;

  const parallelPercent =
    totalRealMs > 0
      ? Math.min(100, Math.round((accumulatedMs / Math.max(totalRealMs, 1)) * 50))
      : 0;

  const categories: TimingCategory[] = [
    "Local file transfers",
    "Image pulls",
    "Executions",
    "File operations",
    "Result exports",
    "Idle",
  ];

  const accDenominator = Math.max(1, accumulatedMs);
  const accumulatedBreakdown: TimingBreakdownItem[] = categories
    .filter((cat) => cat !== "Idle" && accCategoryMs[cat] > 0)
    .map((cat) => ({
      category: cat,
      durationMs: accCategoryMs[cat],
      percent: Math.round((accCategoryMs[cat] / accDenominator) * 100),
      colorVar: CATEGORY_COLOR_VARS[cat],
    }));

  // Normalize category attribution onto real wall time
  const realTotalForSplit = Math.max(1, accumulatedMs + idleMs);
  const realBreakdown: TimingBreakdownItem[] = categories
    .filter((cat) => accCategoryMs[cat] > 0)
    .map((cat) => ({
      category: cat,
      durationMs:
        cat === "Idle"
          ? idleMs
          : Math.round((accCategoryMs[cat] / realTotalForSplit) * totalRealMs),
      percent: Math.round((accCategoryMs[cat] / realTotalForSplit) * 100),
      colorVar: CATEGORY_COLOR_VARS[cat],
    }));

  const firstSourceWarning = warnings.find((w) => w.sourceCode);

  return {
    steps,
    warnings,
    outputTags: Array.from(outputTagsSet),
    totalRealMs: Math.max(totalRealMs, accumulatedMs > 0 ? Math.min(totalRealMs, accumulatedMs) : totalRealMs),
    accumulatedMs,
    parallelPercent,
    realBreakdown,
    accumulatedBreakdown,
    snapshotSource: firstSourceWarning?.sourceCode,
    snapshotFilename: firstSourceWarning?.filename,
  };
}

/**
 * Maps Docker Buildx status strings onto shared StatusBadge status tokens.
 */
export function getBuildBadgeStatus(rawStatus?: string): {
  badgeStatus: "running" | "dead" | "exited" | "created";
  label: string;
} {
  const s = (rawStatus || "completed").toLowerCase();
  if (s === "completed") return { badgeStatus: "running", label: "Completed" };
  if (s === "error") return { badgeStatus: "dead", label: "Failed" };
  if (s === "canceled") return { badgeStatus: "exited", label: "Canceled" };
  return { badgeStatus: "created", label: rawStatus || "Running" };
}
