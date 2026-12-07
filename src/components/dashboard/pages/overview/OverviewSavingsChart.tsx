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
  collected: number;
  target: number;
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
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={6}>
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
            width={62}
            tickFormatter={(v) => `৳${Number(v).toLocaleString()}`}
          />
          <Tooltip
            formatter={(value) => formatTaka(Number(value))}
            contentStyle={{
              backgroundColor: "#ffffff",
              border: "1px solid #d7e5dd",
              borderRadius: "6px",
              fontSize: "12px",
            }}
          />
          <Bar
            dataKey="target"
            name="Target"
            fill="#d7e5dd"
            radius={[2, 2, 0, 0]}
            maxBarSize={28}
          />
          <Bar
            dataKey="collected"
            name="Collected"
            fill="#046c4e"
            radius={[2, 2, 0, 0]}
            maxBarSize={28}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
