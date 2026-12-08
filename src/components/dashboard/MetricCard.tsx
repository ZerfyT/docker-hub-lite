import { memo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Icon } from "@phosphor-icons/react";

interface MetricCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon: Icon;
  trend?: "up" | "down" | "neutral";
  variant?: "default" | "emerald" | "amber" | "blue";
}

export const MetricCard = memo(function MetricCard({
  title,
  value,
  description,
  icon: IconComponent,
  variant = "default",
}: MetricCardProps) {
  const getVariantStyles = () => {
    switch (variant) {
      case "emerald":
        return {
          iconBox: "bg-success/10 text-success border-success/20",
          glow: "hover:border-success/30",
        };
      case "amber":
        return {
          iconBox: "bg-warning/10 text-warning border-warning/20",
          glow: "hover:border-warning/30",
        };
      case "blue":
        return {
          iconBox: "bg-info/10 text-info border-info/20",
          glow: "hover:border-info/30",
        };
      default:
        return {
          iconBox: "bg-primary/10 text-primary border-primary/20",
          glow: "hover:border-primary/30",
        };
    }
  };

  const styles = getVariantStyles();

  return (
    <Card className={`transition-colors duration-150 ${styles.glow}`}>
      <CardContent className="p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              {title}
            </span>
            <div className="text-xl font-bold font-mono tabular-nums tracking-tight text-foreground">
              {value}
            </div>
            {description && (
              <p className="text-[11px] text-muted-foreground line-clamp-1">
                {description}
              </p>
            )}
          </div>
          <div
            className={`size-8 rounded-lg border flex items-center justify-center shrink-0 ${styles.iconBox}`}
          >
            <IconComponent className="size-4" weight="duotone" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
});
