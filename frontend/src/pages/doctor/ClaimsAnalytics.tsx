import React, { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { LoadingSkeleton } from "../../components/UIPrimitives";
import { DEMO_PATIENTS } from "../../data/demoPatients";

const inr = (n: number) => `Rs ${n.toLocaleString("en-IN")}`;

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

export const ClaimsAnalytics: React.FC = () => {
  const data = useMemo(() => {
    const claims = DEMO_PATIENTS.flatMap((p) => p.claims);
    const totalBilled = claims.reduce((s, c) => s + c.billed_amount_inr, 0);
    const totalPaid = claims.reduce((s, c) => s + c.paid_amount_inr, 0);
    const pending = claims.filter((c) => c.status === "Pending" || c.status === "Denied").length;

    const monthMap = new Map<string, { month: string; Billed: number; Paid: number }>();
    claims.forEach((c) => {
      const m = new Date(c.service_date).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
      const entry = monthMap.get(m) || { month: m, Billed: 0, Paid: 0 };
      entry.Billed += c.billed_amount_inr;
      entry.Paid += c.paid_amount_inr;
      monthMap.set(m, entry);
    });
    const monthly = [...monthMap.values()].sort(
      (a, b) => new Date(`01 ${a.month}`) .getTime() - new Date(`01 ${b.month}`).getTime()
    );

    const diagMap = new Map<string, number>();
    claims.forEach((c) => c.diagnosis_codes.forEach((d) => diagMap.set(d, (diagMap.get(d) || 0) + 1)));
    const topDiagnosis = [...diagMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([code, count]) => ({ code, count }));

    const typeMap = new Map<string, number>();
    claims.forEach((c) => typeMap.set(c.claim_type, (typeMap.get(c.claim_type) || 0) + c.billed_amount_inr));
    const byType = [...typeMap.entries()].map(([name, value]) => ({ name, value }));
    const TYPE_COLORS = ["#1560BD", "#F59E0B", "#16A34A", "#8B5CF6"];

    return { total: claims.length, totalBilled, totalPaid, pending, monthly, topDiagnosis, byType, TYPE_COLORS };
  }, []);

  if (data.total === 0) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">Claims Analytics</h1>
        <p className="text-xs text-[#64748B]">
          Utilization, cost, and diagnosis-code patterns across the patient population (demo dataset).
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Claims" value={String(data.total)} />
        <StatCard label="Total Billed" value={inr(data.totalBilled)} />
        <StatCard label="Total Paid" value={inr(data.totalPaid)} sub={`${Math.round((data.totalPaid / data.totalBilled) * 100)}% of billed`} />
        <StatCard label="Pending / Denied" value={String(data.pending)} sub={`${Math.round((data.pending / data.total) * 100)}% of claims`} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <ChartCard title="Billed vs Paid by Month">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.monthly}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                  <Tooltip formatter={(v: number | string) => inr(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar dataKey="Billed" fill="#1560BD" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Paid" fill="#16A34A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
        </div>
        <ChartCard title="Cost by Claim Type">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.byType} dataKey="value" nameKey="name" innerRadius={40} outerRadius={65}>
                  {data.byType.map((_, i) => <Cell key={i} fill={data.TYPE_COLORS[i % data.TYPE_COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v: number | string) => inr(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 10 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Most Frequent Diagnosis Codes">
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.topDiagnosis}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
              <XAxis dataKey="code" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="count" fill="#1560BD" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>
    </div>
  );
};
