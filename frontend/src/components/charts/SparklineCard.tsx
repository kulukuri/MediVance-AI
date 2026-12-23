import React from "react";
import { Line, LineChart, ResponsiveContainer } from "recharts";

export const SparklineCard: React.FC<{
  title: string;
  value: string;
  unit: string;
  trend?: string;
  color?: string;
  icon: React.ReactNode;
  series: Array<{ v: number }>;
}> = ({ title, value, unit, trend, color = "#1560BD", icon, series }) => (
  <div className="rounded-2xl bg-surface p-4 shadow-sm border border-line dark:bg-[#131E30] dark:border-slate-800 flex flex-col justify-between gap-2">
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-semibold text-muted truncate">{title}</span>
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-accent">
        {icon}
      </div>
    </div>

    <div className="flex items-end justify-between gap-2">
      <div>
        <div className="flex items-baseline gap-1">
          <span className="text-2xl font-bold text-ink dark:text-white leading-none">{value}</span>
          <span className="text-[11px] font-medium text-[#64748B]">{unit}</span>
        </div>
        {trend && <p className="mt-1 text-[10px] font-medium text-[#64748B] dark:text-slate-400">{trend}</p>}
      </div>

      <div className="h-10 w-20 shrink-0">
        {series.length >= 2 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series}>
              <Line type="monotone" dataKey="v" stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full w-full flex items-center justify-end text-[10px] text-slate-300 dark:text-slate-600">
            No trend
          </div>
        )}
      </div>
    </div>
  </div>
);
