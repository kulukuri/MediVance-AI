import React, { useMemo } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DEMO_PATIENTS } from "../../data/demoPatients";

const StatCard: React.FC<{ label: string; value: string; sub?: string }> = ({ label, value, sub }) => (
  <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
    <p className="text-xs text-[#64748B]">{label}</p>
    <p className="mt-1 text-xl font-bold text-ink dark:text-white">{value}</p>
    {sub && <p className="mt-0.5 text-[11px] text-[#64748B]">{sub}</p>}
  </div>
);

const ChartCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
    <h2 className="text-sm font-bold">{title}</h2>
    {children}
  </div>
);

export const BehavioralAnalytics: React.FC = () => {
  const data = useMemo(() => {
    const records = DEMO_PATIENTS.flatMap((p) => p.behavioral);
    const total = records.length;

    const monthMap = new Map<string, { month: string; Steps: number; "Active Minutes": number; n: number; Adherence: number; Sleep: number }>();
    records.forEach((r) => {
      const m = new Date(r.date).toLocaleDateString("en-IN", { month: "short" });
      const entry = monthMap.get(m) || { month: m, Steps: 0, "Active Minutes": 0, n: 0, Adherence: 0, Sleep: 0 };
      entry.Steps += r.steps;
      entry["Active Minutes"] += r.active_minutes;
      entry.Adherence += r.medication_adherence_pct;
      entry.Sleep += r.sleep_hours;
      entry.n += 1;
      monthMap.set(m, entry);
    });
    const monthly = [...monthMap.values()]
      .sort((a, b) => new Date(`01 ${a.month} 2026`).getTime() - new Date(`01 ${b.month} 2026`).getTime())
      .map((e) => ({
        month: e.month,
        "Avg Steps": Math.round(e.Steps / e.n),
        "Avg Active Minutes": Math.round(e["Active Minutes"] / e.n),
        "Avg Adherence %": Math.round(e.Adherence / e.n),
        "Avg Sleep hrs": Number((e.Sleep / e.n).toFixed(1)),
      }));

    const avgSteps = Math.round(records.reduce((s, r) => s + r.steps, 0) / total);
    const avgAdherence = Math.round(records.reduce((s, r) => s + r.medication_adherence_pct, 0) / total);
    const avgSleep = Number((records.reduce((s, r) => s + r.sleep_hours, 0) / total).toFixed(1));

    const activeWeekly = DEMO_PATIENTS.filter((p) => p.workspace.digital_twin.profile_data.physically_active_weekly).length;
    const smokerBreakdown = {
      Never: DEMO_PATIENTS.filter((p) => p.workspace.digital_twin.profile_data.smoking_status === "never").length,
      Former: DEMO_PATIENTS.filter((p) => p.workspace.digital_twin.profile_data.smoking_status === "former").length,
      Current: DEMO_PATIENTS.filter((p) => p.workspace.digital_twin.profile_data.smoking_status === "current").length,
    };

    const adherenceBands = [
      { name: "<60%", min: 0, max: 59 },
      { name: "60-79%", min: 60, max: 79 },
      { name: "80-94%", min: 80, max: 94 },
      { name: "95%+", min: 95, max: 100 },
    ].map((b) => ({ name: b.name, value: records.filter((r) => r.medication_adherence_pct >= b.min && r.medication_adherence_pct <= b.max).length }));

    return { monthly, avgSteps, avgAdherence, avgSleep, activeWeekly, smokerBreakdown, adherenceBands };
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">Behavioral Analytics</h1>
        <p className="text-xs text-[#64748B]">
          Adherence patterns, wearable activity, sleep, and lifestyle indicators across the population (demo dataset).
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Avg Daily Steps" value={data.avgSteps.toLocaleString("en-IN")} />
        <StatCard label="Avg Medication Adherence" value={`${data.avgAdherence}%`} />
        <StatCard label="Avg Sleep Duration" value={`${data.avgSleep} hrs`} />
        <StatCard label="Physically Active Weekly" value={String(data.activeWeekly)} sub={`of ${DEMO_PATIENTS.length} patients`} />
      </div>

      <ChartCard title="Monthly Behavioral Trends (Population Average)">
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.monthly}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <Line type="monotone" dataKey="Avg Steps" stroke="#1560BD" strokeWidth={2} />
              <Line type="monotone" dataKey="Avg Active Minutes" stroke="#F59E0B" strokeWidth={2} />
              <Line type="monotone" dataKey="Avg Adherence %" stroke="#16A34A" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Medication Adherence Bands">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.adherenceBands}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Area type="monotone" dataKey="value" name="Records" stroke="#1560BD" fill="#1560BD" fillOpacity={0.2} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
        <ChartCard title="Smoking Status Distribution">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={Object.entries(data.smokerBreakdown).map(([name, value]) => ({ name, value }))}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>
    </div>
  );
};
