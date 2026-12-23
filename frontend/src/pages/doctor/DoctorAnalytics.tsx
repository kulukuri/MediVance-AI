import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DoctorDatasetAnalytics, DoctorDatasetAnalyticsData } from "../../components/DoctorDatasetAnalytics";
import { LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { useDataMode } from "../../context/ModeContext";
import { DEMO_PATIENTS } from "../../data/demoPatients";
import { api } from "../../services/api";
import { PatientSummaryRow } from "../../types/api";

export const DoctorAnalytics: React.FC = () => {
  const { isDemo } = useDataMode();

  const rosterQuery = useQuery({
    queryKey: ["doctor", "patients", isDemo],
    enabled: !isDemo,
    queryFn: () => api.get<PatientSummaryRow[]>("/api/v1/doctor/patients"),
  });

  const datasetQuery = useQuery({
    queryKey: ["doctor", "dataset-analytics"],
    queryFn: () => api.get<DoctorDatasetAnalyticsData>("/api/v1/doctor/dataset-analytics"),
  });

  const population = useMemo(() => {
    const rows = isDemo ? DEMO_PATIENTS.map((d) => d.summary) : rosterQuery.data || [];

    const ageBuckets = [
      { group: "<45", Low: 0, Medium: 0, High: 0 },
      { group: "45-59", Low: 0, Medium: 0, High: 0 },
      { group: "60-74", Low: 0, Medium: 0, High: 0 },
      { group: "75+", Low: 0, Medium: 0, High: 0 },
    ];
    let male = 0;
    let female = 0;
    let urban = 0;
    let rural = 0;

    rows.forEach((p) => {
      const age = p.age ?? 50;
      const b = age < 45 ? 0 : age < 60 ? 1 : age < 75 ? 2 : 3;
      if (p.risk_category === "Low") ageBuckets[b].Low += 1;
      else if (p.risk_category === "Medium") ageBuckets[b].Medium += 1;
      else if (p.risk_category === "High") ageBuckets[b].High += 1;

      if (p.sex === "Male") male += 1;
      else if (p.sex === "Female") female += 1;
      if (p.residence_type === "Urban") urban += 1;
      else if (p.residence_type === "Rural") rural += 1;
    });

    const scatter = rows
      .filter((r) => r.age !== null && r.risk_score !== null)
      .slice(0, 60)
      .map((r) => ({ age: r.age as number, risk: r.risk_score as number, name: r.full_name }));

    return {
      total: rows.length,
      ageBuckets,
      genderData: [
        { name: "Female", value: female, color: "#1560BD" },
        { name: "Male", value: male, color: "#60A5FA" },
      ].filter((d) => d.value > 0),
      residenceData: [
        { name: "Rural", value: rural, color: "#F59E0B" },
        { name: "Urban", value: urban, color: "#16A34A" },
      ].filter((d) => d.value > 0),
      scatter,
    };
  }, [isDemo, rosterQuery.data]);

  if (!isDemo && rosterQuery.isLoading && datasetQuery.isLoading) return <LoadingSkeleton rows={5} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">Clinical &amp; Dataset Analytics</h1>
        <p className="text-xs text-[#64748B]">
          Population demographics, risk distributions, and verified LASI/HDHI model flow &amp; calibration analytics.
        </p>
      </div>

      {datasetQuery.isError && (
        <StatusBanner
          type="error"
          message="Could not fetch dataset model analytics."
          onRetry={() => datasetQuery.refetch()}
        />
      )}

      {population.total > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
            <h2 className="text-sm font-bold">Age Group Risk Stack ({isDemo ? "Demo 100" : "Live"})</h2>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={population.ageBuckets}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis dataKey="group" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="Low" stackId="a" fill="#16A34A" />
                  <Bar dataKey="Medium" stackId="a" fill="#F59E0B" />
                  <Bar dataKey="High" stackId="a" fill="#DC2626" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-3 rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
            <h2 className="text-sm font-bold">Gender &amp; Residence Split</h2>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={population.genderData} dataKey="value" nameKey="name" innerRadius={35} outerRadius={56}>
                    {population.genderData.map((e) => <Cell key={e.name} fill={e.color} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
            <h2 className="text-sm font-bold">Age vs Risk Score Scatter</h2>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                  <XAxis type="number" dataKey="age" name="Age" tick={{ fontSize: 10 }} />
                  <YAxis type="number" dataKey="risk" name="Risk" tick={{ fontSize: 10 }} />
                  <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                  <Scatter data={population.scatter} fill="#1560BD" />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {datasetQuery.data && <DoctorDatasetAnalytics data={datasetQuery.data} />}
    </div>
  );
};
