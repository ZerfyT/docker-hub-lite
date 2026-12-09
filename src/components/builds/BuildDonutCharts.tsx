import { TimingBreakdownItem, formatDurationMs } from "@/lib/buildUtils";

interface Slice {
  label: string;
  value: number;
  color: string;
}

function SvgPie({ slices, size = 104 }: { slices: Slice[]; size?: number }) {
  const r = size / 2 - 4;
  const cx = size / 2;
  const cy = size / 2;
  const total = slices.reduce((acc, s) => acc + Math.max(0, s.value), 0);

  if (total <= 0 || slices.length === 0) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
        <circle cx={cx} cy={cy} r={r} fill="var(--muted)" />
      </svg>
    );
  }

  const nonZero = slices.filter((s) => s.value > 0);
  if (nonZero.length === 1) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
        <circle cx={cx} cy={cy} r={r} fill={nonZero[0].color} />
      </svg>
    );
  }

  let currentAngle = -Math.PI / 2;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
      {nonZero.map((slice, idx) => {
        const fraction = slice.value / total;
        const angle = fraction * Math.PI * 2;
        const startX = cx + r * Math.cos(currentAngle);
        const startY = cy + r * Math.sin(currentAngle);
        const endAngle = currentAngle + angle;
        const endX = cx + r * Math.cos(endAngle);
        const endY = cy + r * Math.sin(endAngle);
        const largeArcFlag = angle > Math.PI ? 1 : 0;
        currentAngle = endAngle;

        const d = [
          `M ${cx} ${cy}`,
          `L ${startX.toFixed(2)} ${startY.toFixed(2)}`,
          `A ${r} ${r} 0 ${largeArcFlag} 1 ${endX.toFixed(2)} ${endY.toFixed(2)}`,
          "Z",
        ].join(" ");

        return (
          <path
            key={`${slice.label}-${idx}`}
            d={d}
            fill={slice.color}
            stroke="var(--card)"
            strokeWidth={1.5}
          >
            <title>
              {slice.label}: {Math.round(fraction * 100)}%
            </title>
          </path>
        );
      })}
    </svg>
  );
}

interface BuildDonutChartsProps {
  realTimeMs: number;
  accumulatedMs: number;
  cachedSteps: number;
  totalSteps: number;
  parallelPercent: number;
  realBreakdown: TimingBreakdownItem[];
  accumulatedBreakdown: TimingBreakdownItem[];
}

const LEGEND_ITEMS: { label: string; color: string }[] = [
  { label: "Local file transfers", color: "var(--chart-2)" },
  { label: "Image pulls", color: "var(--chart-1)" },
  { label: "Executions", color: "var(--info)" },
  { label: "File operations", color: "var(--chart-4)" },
  { label: "Result exports", color: "var(--chart-5)" },
  { label: "Idle", color: "var(--muted-foreground)" },
];

export function BuildDonutCharts({
  realTimeMs,
  accumulatedMs,
  cachedSteps,
  totalSteps,
  parallelPercent,
  realBreakdown,
  accumulatedBreakdown,
}: BuildDonutChartsProps) {
  const realSlices: Slice[] = realBreakdown.map((item) => ({
    label: `${item.category} (${formatDurationMs(item.durationMs)})`,
    value: item.durationMs,
    color: item.colorVar,
  }));

  const accSlices: Slice[] = accumulatedBreakdown.map((item) => ({
    label: `${item.category} (${formatDurationMs(item.durationMs)})`,
    value: item.durationMs,
    color: item.colorVar,
  }));

  const uncachedSteps = Math.max(0, totalSteps - cachedSteps);
  const cacheSlices: Slice[] = [
    { label: "Cached steps", value: cachedSteps, color: "var(--chart-2)" },
    { label: "Executed steps", value: uncachedSteps, color: "var(--chart-4)" },
  ];

  const parallelSlices: Slice[] = [
    { label: "Parallel execution", value: parallelPercent, color: "var(--info)" },
    { label: "Sequential overhead", value: Math.max(0, 100 - parallelPercent), color: "var(--muted)" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="flex flex-col items-center gap-2 p-2">
          <div className="text-center">
            <p className="text-xs font-medium text-muted-foreground">Real time</p>
            <p className="text-xs font-mono tabular-nums font-semibold text-foreground">
              {formatDurationMs(realTimeMs)}
            </p>
          </div>
          <SvgPie slices={realSlices} />
        </div>

        <div className="flex flex-col items-center gap-2 p-2">
          <div className="text-center">
            <p className="text-xs font-medium text-muted-foreground">Accumulated time</p>
            <p className="text-xs font-mono tabular-nums font-semibold text-foreground">
              {formatDurationMs(accumulatedMs)}
            </p>
          </div>
          <SvgPie slices={accSlices} />
        </div>

        <div className="flex flex-col items-center gap-2 p-2">
          <div className="text-center">
            <p className="text-xs font-medium text-muted-foreground">Cache usage</p>
            <p className="text-xs font-mono tabular-nums font-semibold text-foreground">
              {cachedSteps}/{totalSteps}
            </p>
          </div>
          <SvgPie slices={cacheSlices} />
        </div>

        <div className="flex flex-col items-center gap-2 p-2">
          <div className="text-center">
            <p className="text-xs font-medium text-muted-foreground">Parallel execution</p>
            <p className="text-xs font-mono tabular-nums font-semibold text-foreground">
              {parallelPercent}%
            </p>
          </div>
          <SvgPie slices={parallelSlices} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground pt-1 border-t border-border">
        {LEGEND_ITEMS.map((item) => (
          <div key={item.label} className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-xs shrink-0" style={{ backgroundColor: item.color }} />
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
