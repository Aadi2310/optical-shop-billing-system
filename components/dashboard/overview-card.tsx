import SalesMetricsCard, { type SalesMetricsCardProps } from "@/components/ui/shadcn-studio-chart-component-01";
import { cn } from "@/lib/utils";

export function OverviewCard(props: SalesMetricsCardProps) {
  return <SalesMetricsCard {...props} className={cn("w-full", props.className)} />;
}
