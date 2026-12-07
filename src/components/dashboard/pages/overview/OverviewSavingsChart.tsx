"use client";

import { formatTaka } from "@/utils/formatMoney";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface OverviewSavingsChartPoint {
  month: string;
  fullMonth: string;
  collected: number;
  target: number;
  depositCount: number;
  progressPercent: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: OverviewSavingsChartPoint;
  }>;
}

function ChartTooltipContent({ active, payload }: CustomTooltipProps) {
  const point = active && payload?.[0]?.payload ? payload[0].payload : null;
  if (!point) return null;

  return (
    <div className="rounded-md border border-border bg-card px-3 py-2 shadow-sm text-xs space-y-1 min-w-[165px]">
      <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-1">
        <span className="font-semibold text-foreground">{point.fullMonth}</span>
        <span className="text-[11px] font-medium text-muted-foreground">
          {point.depositCount} {point.depositCount === 1 ? "deposit" : "deposits"}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <span className="w-2 h-2 rounded-xs bg-primary shrink-0" />
          Collected
        </span>
        <span className="font-semibold font-money text-foreground">
          {formatTaka(point.collected)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <span className="w-2 h-2 rounded-xs bg-[#d7e5dd] shrink-0" />
          Target
        </span>
        <span className="font-medium font-money text-foreground">
          {formatTaka(point.target)}
        </span>
      </div>
      {point.target > 0 && (
        <div className="flex items-center justify-between gap-4 pt-0.5 border-t border-border/60 text-[11px]">
          <span className="text-muted-foreground">Achievement</span>
          <span
            className={`font-semibold font-money ${
              point.progressPercent >= 100 ? "text-success" : "text-primary"
            }`}
          >
            {point.progressPercent}%
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Isolated Recharts monthly collection vs. target bar chart so OverviewPage can
 * hydrate KPI summary cards first and lazy-load Recharts in a deferred chunk.
 */
export default function OverviewSavingsChart({
  data,
}: {
  data: OverviewSavingsChartPoint[];
}) {
  return (
    <div className="flex-1 min-h-[220px] w-full select-none [&_.recharts-wrapper]:outline-none [&_.recharts-wrapper_*]:outline-none [&_.recharts-surface]:outline-none [&_.recharts-surface_*]:outline-none">
      <ResponsiveContainer width="100%" height="100%" minHeight={220}>
        <BarChart data={data} barGap={6} accessibilityLayer={false}>
          <CartesianGrid
            strokeDasharray="3 3"
            vertical={false}
            stroke="#d7e5dd"
          />
          <XAxis
            dataKey="month"
            tick={{ fontSize: 12, fill: "#557066" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#557066" }}
            axisLine={false}
            tickLine={false}
            width={58}
            tickFormatter={(v) => `৳${Number(v).toLocaleString()}`}
          />
          <Tooltip
            cursor={{ fill: "rgba(4, 108, 78, 0.05)" }}
            content={<ChartTooltipContent />}
          />
          <Bar
            dataKey="target"
            name="Target"
            fill="#d7e5dd"
            radius={[4, 4, 0, 0]}
            maxBarSize={30}
          />
          <Bar
            dataKey="collected"
            name="Collected"
            fill="#046c4e"
            radius={[4, 4, 0, 0]}
            maxBarSize={30}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
