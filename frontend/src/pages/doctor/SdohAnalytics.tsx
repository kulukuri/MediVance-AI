import React, { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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

export const SdohAnalytics: React.FC = () => {
  const data = useMemo(() => {
    const profiles = DEMO_PATIENTS.map((p) => p.sdoh);
    const total = profiles.length;

    const incomeMap = new Map<string, number>();
    profiles.forEach((s) => incomeMap.set(`Q${s.income_quintile}`, (incomeMap.get(`Q${s.income_quintile}`) || 0) + 1));
    const byIncome = [...incomeMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, value]) => ({ name, value }));

    const eduMap = new Map<string, number>();
    profiles.forEach((s) => eduMap.set(s.education_level, (eduMap.get(s.education_level) || 0) + 1));
    const byEducation = [...eduMap.entries()].map(([name, value]) => ({ name, value }));

    const barriers = {
      "Cost": profiles.filter((s) => s.cost_barrier).length,
      "Transport": profiles.filter((s) => s.transport_barrier).length,
      "Distance > 5km": profiles.filter((s) => s.nearest_clinic_km > 5).length,
    };
    const byBarrier = Object.entries(barriers).map(([name, value]) => ({ name, value }));

    const foodMap = new Map<string, number>();
    profiles.forEach((s) => foodMap.set(s.food_security, (foodMap.get(s.food_security) || 0) + 1));
    const byFood = [...foodMap.entries()].map(([name, value]) => ({ name, value }));

    const avgClinicKm = profiles.reduce((s, p) => s + p.nearest_clinic_km, 0) / total;
    const anyBarrier = profiles.filter((s) => s.cost_barrier || s.transport_barrier || s.nearest_clinic_km > 5).length;

    return { total, byIncome, byEducation, byBarrier, byFood, avgClinicKm, anyBarrier };
  }, []);

  const FOOD_COLORS = ["#DC2626", "#F59E0B", "#16A34A"];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">SDOH Analytics</h1>
        <p className="text-xs text-[#64748B]">
          Social determinants of health: income, housing, education, and access-to-care patterns (demo dataset).
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Patients Covered" value={String(data.total)} />
        <StatCard label="Avg Distance to Clinic" value={`${data.avgClinicKm.toFixed(1)} km`} />
        <StatCard label="Any Access Barrier" value={String(data.anyBarrier)} sub={`${Math.round((data.anyBarrier / data.total) * 100)}% of patients`} />
        <StatCard label="Food Insecure / Marginal" value={String(data.byFood.filter((f) => f.name.startsWith("Marginal")).reduce((s, f) => s + f.value, 0))} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Patients by Income Quintile (MPCE)">
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byIncome}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" fill="#1560BD" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
        <ChartCard title="Education Levels">
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byEducation} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} />
                <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 9 }} />
                <Tooltip />
                <Bar dataKey="value" fill="#16A34A" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Access Barriers Detected">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byBarrier}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {data.byBarrier.map((_, i) => <Cell key={i} fill={["#DC2626", "#F59E0B", "#8B5CF6"][i]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
        <ChartCard title="Food Security Status">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.byFood} dataKey="value" nameKey="name" innerRadius={40} outerRadius={65}>
                  {data.byFood.map((f, i) => <Cell key={i} fill={FOOD_COLORS[i % FOOD_COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 10 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>
    </div>
  );
};
