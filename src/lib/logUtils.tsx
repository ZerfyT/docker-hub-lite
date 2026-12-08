import { ReactNode } from "react";

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function getLogLineStyle(line: string): string {
  const lower = line.toLowerCase();
  if (lower.includes("error") || lower.includes("fail") || lower.includes("fatal") || lower.includes("panic")) {
    return "text-red-400";
  }
  if (lower.includes("warn")) return "text-amber-400";
  if (lower.includes("info")) return "text-blue-400";
  if (lower.includes("success") || lower.includes("ready")) return "text-emerald-400";
  if (lower.includes("debug")) return "text-violet-400";
  return "text-neutral-300";
}

export function highlightSearchMatch(text: string, query: string): ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;

  const regex = new RegExp(`(${escapeRegExp(trimmed)})`, "gi");
  const parts = text.split(regex);
  if (parts.length <= 1) return text;

  const lowerQuery = trimmed.toLowerCase();
  return parts.map((part, idx) =>
    part.toLowerCase() === lowerQuery ? (
      <mark
        key={idx}
        className="bg-amber-400/30 text-amber-200 ring-1 ring-amber-400/50 rounded-[3px] px-0.5 font-semibold"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}
