import React, { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { LoadingSkeleton, RiskBadge, StatusBanner } from "../../components/UIPrimitives";
import { useDataMode } from "../../context/ModeContext";
import { computeDemoDoctorOverview, DEMO_PATIENTS, generateSingleDemoProfile } from "../../data/demoPatients";
import { api } from "../../services/api";
import { DoctorOverviewData, PatientSummaryRow } from "../../types/api";

export const DoctorOverview: React.FC = () => {
  const navigate = useNavigate();
  const { isDemo } = useDataMode();
  const [assessFilter, setAssessFilter] = useState("all");
  const [rangeFilter, setRangeFilter] = useState("all");
  const [extraDemo, setExtraDemo] = useState(0);

  const rangeDays = rangeFilter === "30d" ? 30 : rangeFilter === "90d" ? 90 : rangeFilter === "6m" ? 180 : null;

  const overviewQuery = useQuery({
    queryKey: ["doctor", "overview", isDemo, rangeFilter],
    enabled: !isDemo,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () =>
      api.get<DoctorOverviewData>(
        rangeDays ? `/api/v1/doctor/overview?range_days=${rangeDays}` : "/api/v1/doctor/overview"
      ),
  });

  const rosterQuery = useQuery({
    queryKey: ["doctor", "patients", isDemo],
    enabled: !isDemo,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () => api.get<PatientSummaryRow[]>("/api/v1/doctor/patients?limit=20000"),
  });

  const demoList = useMemo(() => {
    if (extraDemo === 0) return DEMO_PATIENTS;
    return [generateSingleDemoProfile(200 + extraDemo), ...DEMO_PATIENTS];
  }, [extraDemo]);

  const data: DoctorOverviewData | null = useMemo(() => {
    if (isDemo) return computeDemoDoctorOverview(demoList);
    return overviewQuery.data || null;
  }, [isDemo, demoList, overviewQuery.data]);

  const roster: PatientSummaryRow[] = useMemo(() => {
    if (isDemo) return demoList.map((d) => d.summary);
    return rosterQuery.data || [];
  }, [isDemo, demoList, rosterQuery.data]);

  // Dynamic assessment bar chart computed from live backend overview (Parquet minus deleted + Supabase patients)
  const assessmentBarData = useMemo(() => {
    if (!isDemo && Array.isArray(data?.assessments_by_type) && data!.assessments_by_type.length > 0) {
      const serverBuckets = data!.assessments_by_type;
      if (assessFilter === "all") return serverBuckets;
      return serverBuckets.filter((b) => b.label.toLowerCase().includes(assessFilter));
    }
    const filtered = roster.filter((r) => {
      if (assessFilter === "all") return true;
      return String(r.assessment_type || r.prediction_target || "").toLowerCase().includes(assessFilter);
    });
    const buckets = [
      { label: "Glycemic", count: 0, high: 0 },
      { label: "Blood Pressure", count: 0, high: 0 },
      { label: "Spirometry", count: 0, high: 0 },
      { label: "Cardiac / Other", count: 0, high: 0 },
    ];
    filtered.forEach((p) => {
      const txt = String(p.assessment_type || p.prediction_target || "").toLowerCase();
      const idx = txt.includes("glycem") || txt.includes("hba1c")
        ? 0
        : txt.includes("bp") || txt.includes("pressure")
        ? 1
        : txt.includes("spiro") || txt.includes("airflow")
        ? 2
        : 3;
      buckets[idx].count += 1;
      if (p.risk_category === "High") buckets[idx].high += 1;
    });
    return buckets;
  }, [isDemo, data, roster, assessFilter]);

  if (!isDemo && overviewQuery.isLoading) return <LoadingSkeleton rows={4} />;
  if (!isDemo && (overviewQuery.isError || !data)) {
    return (
      <StatusBanner
        type="error"
        message={overviewQuery.error instanceof Error ? overviewQuery.error.message : "Unable to load overview."}
        onRetry={() => overviewQuery.refetch()}
      />
    );
  }
  if (!data) return null;

  const cards = [
    {
      label: "Total Patients",
      value: data.summary_cards.total_patients,
      sub: `${data.summary_cards.unavailable} unassessed`,
      color: "text-ink dark:text-white",
      icon: Users,
      bg: "bg-primary-soft text-primary-accent",
    },
    {
      label: "High-Risk Patients",
      value: data.summary_cards.high_risk,
      sub: "Urgent clinical review",
      color: "text-[#DC2626]",
      icon: ShieldAlert,
      bg: "bg-red-50 text-[#DC2626] dark:bg-red-950/40",
    },
    {
      label: "Moderate-Risk Patients",
      value: data.summary_cards.medium_risk,
      sub: "Follow-up monitoring",
      color: "text-[#F59E0B]",
      icon: AlertCircle,
      bg: "bg-amber-50 text-[#F59E0B] dark:bg-amber-950/40",
    },
    {
      label: "Low-Risk Patients",
      value: data.summary_cards.low_risk,
      sub: "Routine screening",
      color: "text-[#16A34A]",
      icon: CheckCircle2,
      bg: "bg-green-50 text-[#16A34A] dark:bg-green-950/40",
    },
  ];

  const chartData = data.risk_distribution.filter((d) => d.value > 0);
  const assessedTotal = data.summary_cards.high_risk + data.summary_cards.medium_risk + data.summary_cards.low_risk;

  // Enrich priority rows with roster metadata when available
  const priorityRows = data.priority_patients.slice(0, 5).map((p) => {
    const match = roster.find((r) => r.patient_id === p.patient_id);
    return {
      ...p,
      patient_code: p.patient_code || match?.patient_code || p.patient_id.slice(0, 8),
      age: p.age ?? match?.age ?? null,
      assessment_type: p.assessment_type || match?.assessment_type || match?.prediction_target || "Screening",
      risk_score: p.risk_score ?? match?.risk_score ?? null,
      last_visit: p.last_visit || match?.last_updated || null,
    };
  });

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-ink dark:text-white">Doctor Overview</h1>
            {!isDemo && data.cohort_sources && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  data.cohort_sources.parquet_loaded
                    ? "bg-primary-soft text-primary-accent"
                    : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                }`}
              >
                {data.cohort_sources.parquet_loaded
                  ? `Parquet: ${data.cohort_sources.parquet_patients.toLocaleString()} + Live: ${data.cohort_sources.live_only_patients.toLocaleString()}`
                  : `Parquet not loaded · Live only (${data.cohort_sources.live_only_patients})`}
              </span>
            )}
          </div>
          <p className="text-xs text-muted">Patient monitoring, triage queue &amp; risk summary</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate("/doctor/patients")}
            className="rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-primary hover:text-primary-accent dark:border-slate-800 dark:bg-[#131E30] dark:text-white"
          >
            Select Patient
          </button>
          <button
            type="button"
            onClick={() => navigate("/doctor/patients?add=1")}
            className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover transition"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add New Patient</span>
          </button>
          <button
            type="button"
            onClick={() =>
              priorityRows[0]
                ? navigate(`/doctor/patients/${priorityRows[0].patient_id}`)
                : navigate("/doctor/patients")
            }
            className="rounded-xl border border-primary px-3 py-1.5 text-xs font-semibold text-primary-accent hover:bg-primary-soft transition"
          >
            Generate Assessment
          </button>
          {isDemo && (
            <button
              type="button"
              onClick={() => setExtraDemo((n) => n + 1)}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-200"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Generate Demo Profile</span>
            </button>
          )}
        </div>
      </div>

      {!isDemo && data.cohort_sources && !data.cohort_sources.parquet_loaded && (
        <StatusBanner
          type="error"
          message={
            data.cohort_sources.parquet_error ||
            "Historical Parquet dataset (riskwise_scored_all_records.parquet) is not loaded on the backend server. Only live Supabase patients are shown."
          }
          onRetry={() => overviewQuery.refetch()}
        />
      )}

      {/* First Row: 4 Compact Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="rounded-2xl bg-white p-4 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 flex items-center justify-between"
            >
              <div>
                <p className="text-[11px] font-semibold text-[#64748B]">{c.label}</p>
                <p className={`mt-1 text-2xl font-bold ${c.color}`}>{c.value}</p>
                <p className="mt-0.5 text-[10px] text-[#64748B]">{c.sub}</p>
              </div>
              <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${c.bg}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Second Row: Assessment Bar Chart (Left) + Risk Distribution Donut (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">Patient Assessments by Type</h2>
            <div className="flex items-center gap-2">
              <select
                value={assessFilter}
                onChange={(e) => setAssessFilter(e.target.value)}
                aria-label="Filter assessments"
                className="rounded-xl border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All Assessments</option>
                <option value="cardiac">Cardiac / Heart</option>
                <option value="glycem">Glycemic</option>
                <option value="blood pressure">Blood Pressure</option>
                <option value="renal">Renal / Labs</option>
                <option value="spiro">Spirometry</option>
              </select>
              <select
                value={rangeFilter}
                onChange={(e) => setRangeFilter(e.target.value)}
                aria-label="Date range"
                className="rounded-xl border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="all">All time</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="6m">Last 6 months</option>
              </select>
            </div>
          </div>

          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={assessmentBarData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" name="Total Patients" fill="#1560BD" radius={[6, 6, 0, 0]} />
                <Bar dataKey="high" name="High Risk" fill="#DC2626" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">Risk Distribution</h2>
            <span className="text-[11px] text-[#64748B]">
              Assessed: {assessedTotal} · Unassessed: {data.summary_cards.unavailable}
            </span>
          </div>

          {chartData.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-[#64748B]">
              {data.summary_cards.total_patients > 0
                ? `${data.summary_cards.total_patients} patient(s) on record — none scored yet.`
                : "No patient data yet."}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="h-48 w-44 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={72} paddingAngle={3}>
                      {chartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2 text-xs flex-1">
                {data.risk_distribution.map((item) => (
                  <li key={item.name} className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-[#64748B] dark:text-slate-300">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                      {item.name}
                    </span>
                    <span className="font-bold text-[#0F172A] dark:text-white">{item.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Third Row: Compact Priority Patients Table (Max 5 rows) */}
      <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">Priority Patients</h2>
          <Link to="/doctor/patients" className="inline-flex items-center gap-1 text-xs font-semibold text-primary-accent hover:underline">
            <span>View All Patients</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {priorityRows.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#64748B]">
            {data.summary_cards.total_patients > 0
              ? `${data.summary_cards.total_patients} patient(s) on record — add vitals/labs or load the scored Parquet cohort to populate priority rankings.`
              : "No priority patients to display."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[#64748B] dark:border-slate-800">
                  <th className="pb-2.5 font-semibold">Patient ID</th>
                  <th className="pb-2.5 font-semibold">Patient Name</th>
                  <th className="pb-2.5 font-semibold">Age</th>
                  <th className="pb-2.5 font-semibold">Assessment Type</th>
                  <th className="pb-2.5 font-semibold">Risk Score</th>
                  <th className="pb-2.5 font-semibold">Risk Category</th>
                  <th className="pb-2.5 font-semibold">Last Visit</th>
                  <th className="pb-2.5 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {priorityRows.map((p) => (
                  <tr key={p.patient_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                    <td className="py-2.5 text-[#64748B] font-mono">{p.patient_code}</td>
                    <td className="py-2.5 font-semibold text-[#0F172A] dark:text-white">{p.full_name}</td>
                    <td className="py-2.5 text-[#64748B]">{p.age ?? "—"}</td>
                    <td className="py-2.5 text-[#64748B]">{p.assessment_type}</td>
                    <td className="py-2.5 font-bold">{p.risk_score !== null ? `${p.risk_score}/100` : "—"}</td>
                    <td className="py-2.5"><RiskBadge category={p.risk_category} /></td>
                    <td className="py-2.5 text-[#64748B]">
                      {p.last_visit ? new Date(p.last_visit).toLocaleDateString() : "—"}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/doctor/patients/${p.patient_id}`)}
                        className="rounded-lg bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary-accent hover:bg-primary hover:text-white transition"
                      >
                        View Profile
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </motion.div>
  );
};
