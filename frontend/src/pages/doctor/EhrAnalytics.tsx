import React, { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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

export const EhrAnalytics: React.FC = () => {
  const data = useMemo(() => {
    const records = DEMO_PATIENTS.flatMap((p) => p.ehr);
    const deptMap = new Map<string, number>();
    records.forEach((e) => deptMap.set(e.department, (deptMap.get(e.department) || 0) + 1));
    const byDept = [...deptMap.entries()].map(([name, value]) => ({ name, value }));

    const monthMap = new Map<string, { month: string; Encounters: number }>();
    records.forEach((e) => {
      const m = new Date(e.encounter_date).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
      const entry = monthMap.get(m) || { month: m, Encounters: 0 };
      entry.Encounters += 1;
      monthMap.set(m, entry);
    });
    const monthly = [...monthMap.values()].sort(
      (a, b) => new Date(`01 ${a.month}`).getTime() - new Date(`01 ${b.month}`).getTime()
    );

    const conditions: Record<string, number> = {
      Hypertension: DEMO_PATIENTS.filter((p) => p.workspace.digital_twin.profile_data.diag_hypertension).length,
      Diabetes: DEMO_PATIENTS.filter((p) => p.workspace.digital_twin.profile_data.diag_diabetes).length,
      "Heart Disease": DEMO_PATIENTS.filter((p) => p.workspace.digital_twin.profile_data.diag_heart_disease).length,
      "High Cholesterol": DEMO_PATIENTS.filter((p) => p.workspace.digital_twin.profile_data.diag_high_cholesterol).length,
      CKD: DEMO_PATIENTS.filter((p) => p.workspace.digital_twin.profile_data.diag_ckd).length,
    };
    const byCondition = Object.entries(conditions).map(([name, value], i) => ({
      name,
      value,
      color: ["#DC2626", "#F59E0B", "#1560BD", "#8B5CF6", "#16A34A"][i],
    }));

    const spO2Avg =
      records.reduce((s, e) => s + e.vitals_snapshot.spo2, 0) / Math.max(1, records.length);
    const tempAvg = records.reduce((s, e) => s + e.vitals_snapshot.temp_c, 0) / Math.max(1, records.length);

    return { total: records.length, byDept, monthly, byCondition, spO2Avg, tempAvg };
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">EHR Analytics</h1>
        <p className="text-xs text-[#64748B]">
          Clinical history, encounters, and recorded vital patterns from electronic health records (demo dataset).
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Encounters" value={String(data.total)} />
        <StatCard label="Departments" value={String(data.byDept.length)} />
        <StatCard label="Avg SpO2" value={`${data.spO2Avg.toFixed(1)}%`} />
        <StatCard label="Avg Temperature" value={`${data.tempAvg.toFixed(1)}°C`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Encounters by Department">
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byDept}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" fill="#1560BD" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
        <ChartCard title="Chronic Condition Prevalence">
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.byCondition} dataKey="value" nameKey="name" innerRadius={40} outerRadius={65}>
                  {data.byCondition.map((c, i) => <Cell key={i} fill={c.color} />)}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 10 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Encounters per Month">
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.monthly}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <Line type="monotone" dataKey="Encounters" stroke="#1560BD" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>
    </div>
  );
};
