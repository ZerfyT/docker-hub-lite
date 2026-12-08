import { ReactNode } from "react";

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function getLogLineStyle(line: string): string {
  const lower = line.toLowerCase();
  if (lower.includes("error") || lower.includes("fail") || lower.includes("fatal") || lower.includes("panic")) {
    return "text-destructive";
  }
  if (lower.includes("warn")) return "text-warning";
  if (lower.includes("info")) return "text-info";
  if (lower.includes("success") || lower.includes("ready")) return "text-success";
  if (lower.includes("debug")) return "text-terminal-muted";
  return "text-terminal-foreground";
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
        className="bg-warning/25 text-foreground ring-1 ring-warning/50 rounded-[3px] px-0.5 font-semibold"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}
