import { useEffect, useRef, useState } from "react";
import { useStore } from "@/store/useStore";

export interface ChartSeries {
  key: string;
  name: string;
  color: string;
}

interface LightAreaChartProps {
  data: Record<string, any>[];
  series: ChartSeries[];
  height?: number;
  domain?: [number, number];
  yAxisWidth?: number;
  tickFormatter?: (val: number) => string;
  showXLabels?: boolean;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Lightweight high-DPI HTML5 Canvas area chart.
 * Eliminates Recharts/Redux/SVG DOM reconciliation overhead during 1s telemetry updates.
 */
export function LightAreaChart({
  data,
  series,
  height = 200,
  domain,
  yAxisWidth = 42,
  tickFormatter = (v) => `${v}`,
  showXLabels = false,
}: LightAreaChartProps) {
  const mode = useStore((s) => s.mode);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height });
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setSize((prev) =>
          prev.width === Math.round(rect.width) && prev.height === height
            ? prev
            : { width: Math.round(rect.width), height }
        );
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width <= 0 || size.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.floor(size.width * dpr);
    const targetH = Math.floor(size.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size.width, size.height);

    const padTop = 10;
    const padRight = 10;
    const padBottom = showXLabels ? 20 : 8;
    const padLeft = yAxisWidth;

    const plotW = Math.max(10, size.width - padLeft - padRight);
    const plotH = Math.max(10, size.height - padTop - padBottom);

    let minVal = domain ? domain[0] : 0;
    let maxVal = domain ? domain[1] : 0;

    if (!domain) {
      for (const row of data) {
        for (const s of series) {
          const v = Number(row[s.key] ?? 0);
          if (v > maxVal) maxVal = v;
        }
      }
      if (maxVal <= 0) maxVal = 10;
      else maxVal = maxVal * 1.12;
    }
    const range = Math.max(0.0001, maxVal - minVal);

    const mutedColor = mode === "dark" ? "rgba(161, 161, 170, 0.72)" : "rgba(100, 116, 139, 0.85)";
    const gridColor = mode === "dark" ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.08)";

    // Horizontal dashed gridlines & Y ticks
    const tickCount = 4;
    ctx.font = '10px "JetBrains Mono Variable", "JetBrains Mono", monospace';
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    for (let i = 0; i <= tickCount; i++) {
      const ratio = i / tickCount;
      const y = padTop + plotH - ratio * plotH;
      const tickValue = minVal + ratio * range;

      ctx.save();
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(padLeft, Math.round(y) + 0.5);
      ctx.lineTo(padLeft + plotW, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = mutedColor;
      ctx.fillText(tickFormatter(Math.round(tickValue * 100) / 100), padLeft - 6, y);
    }

    // X-axis sparse labels if requested
    if (showXLabels && data.length > 1) {
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = mutedColor;
      const step = Math.max(1, Math.floor(data.length / 4));
      for (let i = 0; i < data.length; i += step) {
        const x = padLeft + (i / Math.max(1, data.length - 1)) * plotW;
        const label = String(data[i]?.time ?? "");
        if (label) ctx.fillText(label, x, padTop + plotH + 5);
      }
    }

    // Plot each series
    if (data.length > 0) {
      for (const s of series) {
        const pts: { x: number; y: number }[] = [];
        const denom = Math.max(1, data.length - 1);

        for (let i = 0; i < data.length; i++) {
          const raw = Number(data[i]?.[s.key] ?? 0);
          const clamped = Math.max(minVal, Math.min(maxVal, raw));
          const x = padLeft + (data.length === 1 ? plotW : (i / denom) * plotW);
          const y = padTop + plotH - ((clamped - minVal) / range) * plotH;
          pts.push({ x, y });
        }

        if (pts.length === 0) continue;

        // Build smooth curve path
        const traceCurve = () => {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 0; i < pts.length - 1; i++) {
            const curr = pts[i];
            const next = pts[i + 1];
            const midX = (curr.x + next.x) / 2;
            ctx.bezierCurveTo(midX, curr.y, midX, next.y, next.x, next.y);
          }
        };

        // Area gradient fill
        traceCurve();
        ctx.lineTo(pts[pts.length - 1].x, padTop + plotH);
        ctx.lineTo(pts[0].x, padTop + plotH);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
        grad.addColorStop(0, hexToRgba(s.color, 0.34));
        grad.addColorStop(1, hexToRgba(s.color, 0.0));
        ctx.fillStyle = grad;
        ctx.fill();

        // Stroke line
        traceCurve();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();

        // Hover dot
        if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < pts.length) {
          const hp = pts[hoverIdx];
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = s.color;
          ctx.fill();
          ctx.strokeStyle = mode === "dark" ? "#09090b" : "#ffffff";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // Hover vertical hairline
      if (hoverIdx !== null && hoverIdx >= 0 && hoverIdx < data.length) {
        const denom = Math.max(1, data.length - 1);
        const hx = padLeft + (data.length === 1 ? plotW : (hoverIdx / denom) * plotW);
        ctx.save();
        ctx.strokeStyle = mode === "dark" ? "rgba(255,255,255,0.22)" : "rgba(15,23,42,0.22)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(hx, padTop);
        ctx.lineTo(hx, padTop + plotH);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.restore();
  }, [data, series, size, domain, yAxisWidth, tickFormatter, showXLabels, hoverIdx, mode]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (data.length === 0 || size.width <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const padLeft = yAxisWidth;
    const padRight = 10;
    const plotW = Math.max(10, size.width - padLeft - padRight);
    const ratio = Math.max(0, Math.min(1, (relX - padLeft) / plotW));
    const idx = Math.round(ratio * Math.max(0, data.length - 1));
    setHoverIdx(idx);
  };

  const hoveredRow = hoverIdx !== null && data[hoverIdx] ? data[hoverIdx] : null;
  const tooltipLeftPct =
    hoverIdx !== null && data.length > 1 ? (hoverIdx / (data.length - 1)) * 100 : 50;

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className="relative w-full select-none"
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setHoverIdx(null)}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      {hoveredRow && (
        <div
          className="pointer-events-none absolute top-2 z-20 rounded-lg border border-border bg-popover px-2.5 py-2 shadow-lg text-xs flex flex-col gap-1 font-mono"
          style={{
            left: tooltipLeftPct > 65 ? undefined : `calc(${Math.max(12, tooltipLeftPct)}% + 8px)`,
            right: tooltipLeftPct > 65 ? `calc(${100 - tooltipLeftPct}% + 8px)` : undefined,
          }}
        >
          <p className="text-[11px] text-muted-foreground font-sans">
            {hoveredRow.time ? `${hoveredRow.time}s` : "Live"}
          </p>
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-2 whitespace-nowrap">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
              <span className="text-muted-foreground">{s.name}:</span>
              <span className="font-bold text-foreground">
                {tickFormatter(Number(hoveredRow[s.key] ?? 0))}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
