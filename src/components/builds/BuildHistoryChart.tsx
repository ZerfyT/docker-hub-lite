import { memo, useEffect, useMemo, useRef, useState } from "react";
import { BuildRecordSummary } from "@/store/useStore";
import { formatDurationMs, formatExactDateTime, getDurationMs, parseBuildRef } from "@/lib/buildUtils";
import { useStore } from "@/store/useStore";

interface BuildHistoryChartProps {
  records: BuildRecordSummary[];
  currentRefId: string;
}

export const BuildHistoryChart = memo(function BuildHistoryChart({
  records,
  currentRefId,
}: BuildHistoryChartProps) {
  const mode = useStore((s) => s.mode);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 640, height: 220 });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const ordered = useMemo(() => {
    // Chronological left-to-right up to 30 builds
    return [...records]
      .slice(0, 30)
      .reverse()
      .map((r, index) => ({
        ...r,
        index: index + 1,
        parsedRef: parseBuildRef(r.ref),
        durationMs: getDurationMs(undefined, r.created_at, r.completed_at),
      }));
  }, [records]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = Math.floor(entries[0]?.contentRect.width || 640);
      if (w > 0) setSize({ width: w, height: 220 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = size;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    if (ordered.length === 0) return;

    const pad = { top: 18, right: 44, bottom: 26, left: 48 };
    const plotW = Math.max(20, width - pad.left - pad.right);
    const plotH = Math.max(20, height - pad.top - pad.bottom);

    const isDark = mode === "dark";
    const gridColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.08)";
    const textColor = isDark ? "#a1a1aa" : "#52525b";
    const durColor = "#3b82f6";
    const stepColor = "#10b981";
    const cachedColor = "#d4d4d8";

    const maxDurationMs = Math.max(2000, ...ordered.map((r) => r.durationMs));
    const maxSteps = Math.max(5, ...ordered.map((r) => Math.max(r.total_steps || 0, r.cached_steps || 0)));

    ctx.font = "10px 'JetBrains Mono Variable', monospace";
    ctx.lineWidth = 1;

    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const y = pad.top + (plotH * i) / ticks;
      ctx.strokeStyle = gridColor;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();

      const durVal = ((ticks - i) / ticks) * maxDurationMs;
      ctx.fillStyle = textColor;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(formatDurationMs(durVal), pad.left - 6, y);

      const stepVal = Math.round(((ticks - i) / ticks) * maxSteps);
      ctx.textAlign = "left";
      ctx.fillText(String(stepVal), pad.left + plotW + 6, y);
    }

    const xFor = (i: number) =>
      ordered.length === 1
        ? pad.left + plotW / 2
        : pad.left + (i / (ordered.length - 1)) * plotW;
    const yDur = (ms: number) => pad.top + plotH - (ms / maxDurationMs) * plotH;
    const yStep = (st: number) => pad.top + plotH - (st / maxSteps) * plotH;

    // X labels
    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ordered.forEach((r, i) => {
      if (ordered.length <= 8 || i === 0 || i === ordered.length - 1 || i % Math.ceil(ordered.length / 6) === 0) {
        ctx.fillText(String(r.index), xFor(i), pad.top + plotH + 6);
      }
    });

    // Cached steps stepped line
    ctx.strokeStyle = cachedColor;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ordered.forEach((r, i) => {
      const x = xFor(i);
      const y = yStep(r.cached_steps || 0);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // Total steps stepped line
    ctx.strokeStyle = stepColor;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ordered.forEach((r, i) => {
      const x = xFor(i);
      const y = yStep(r.total_steps || 0);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Duration line
    ctx.strokeStyle = durColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ordered.forEach((r, i) => {
      const x = xFor(i);
      const y = yDur(r.durationMs);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Points
    ordered.forEach((r, i) => {
      const x = xFor(i);
      const y = yDur(r.durationMs);
      const isCurrent = r.parsedRef.refId === currentRefId;
      const isError = r.status.toLowerCase() === "error";

      ctx.beginPath();
      ctx.arc(x, y, isCurrent || i === hoverIdx ? 5 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = isError ? "#ef4444" : durColor;
      ctx.fill();
      if (isCurrent) {
        ctx.strokeStyle = isDark ? "#ffffff" : "#18181b";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });
  }, [ordered, size, mode, hoverIdx, currentRefId]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || ordered.length === 0) return;
    const relX = e.clientX - rect.left - 48;
    const plotW = Math.max(20, size.width - 48 - 44);
    const ratio = Math.max(0, Math.min(1, relX / plotW));
    const idx = ordered.length === 1 ? 0 : Math.round(ratio * (ordered.length - 1));
    setHoverIdx(idx);
  };

  const hovered = hoverIdx !== null ? ordered[hoverIdx] : null;
  const tooltipLeftPct =
    hoverIdx !== null && ordered.length > 1
      ? (hoverIdx / (ordered.length - 1)) * 100
      : 50;

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={containerRef}
        className="relative w-full select-none"
        style={{ height: 220 }}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />

        {hovered && (
          <div
            className="pointer-events-none absolute top-2 z-20 rounded-md border border-border bg-popover px-2.5 py-2 shadow-md text-[11px] font-mono flex flex-col gap-0.5"
            style={{
              left: tooltipLeftPct > 65 ? undefined : `calc(${Math.max(12, tooltipLeftPct)}% + 8px)`,
              right: tooltipLeftPct > 65 ? `calc(${100 - tooltipLeftPct}% + 8px)` : undefined,
            }}
          >
            <span className="font-sans text-[11px] text-muted-foreground">
              {formatExactDateTime(hovered.created_at)}
            </span>
            <span className="font-semibold text-foreground">{hovered.parsedRef.shortId}</span>
            <span className="text-info">Duration: {formatDurationMs(hovered.durationMs)}</span>
            <span className="text-success">Build steps: {hovered.total_steps}</span>
            <span className="text-muted-foreground">Cached steps: {hovered.cached_steps}</span>
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-4 text-[11px] text-muted-foreground pr-2">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-xs bg-info" />
          Duration
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-xs bg-success" />
          Build steps
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-xs bg-muted-foreground/50" />
          Cached steps
        </span>
      </div>
    </div>
  );
});
