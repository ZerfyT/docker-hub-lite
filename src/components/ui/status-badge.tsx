import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type StatusKind =
  | "running"
  | "paused"
  | "restarting"
  | "exited"
  | "dead"
  | "created"
  | "healthy"
  | "disconnected"
  | string;

interface StatusBadgeProps {
  status: StatusKind;
  label?: string;
  className?: string;
  title?: string;
}

export function StatusBadge({ status, label, className, title }: StatusBadgeProps) {
  const normalized = status.toLowerCase();

  let variant: "success" | "warning" | "destructive" | "info" | "secondary" = "secondary";
  let dotClass = "bg-muted-foreground";

  if (normalized === "running" || normalized === "healthy") {
    variant = "success";
    dotClass = "bg-success";
  } else if (normalized === "paused" || normalized === "restarting") {
    variant = "warning";
    dotClass = "bg-warning";
  } else if (normalized === "dead" || normalized === "disconnected" || normalized === "unhealthy") {
    variant = "destructive";
    dotClass = "bg-destructive";
  } else if (normalized === "created") {
    variant = "info";
    dotClass = "bg-info";
  }

  return (
    <Badge
      variant={variant}
      title={title}
      className={cn("gap-1.5 font-medium capitalize", className)}
    >
      <span className={cn("size-1.5 rounded-full shrink-0", dotClass)} aria-hidden="true" />
      <span>{label || status}</span>
    </Badge>
  );
}
