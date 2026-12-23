import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ColumnDef } from "@tanstack/react-table";
import { Download, Search, Trash2, UserPlus, X } from "lucide-react";
import { DoctorDatasetAnalytics, DoctorDatasetAnalyticsData } from "../../components/DoctorDatasetAnalytics";
import { DataTable } from "../../components/ui/DataTable";
import { ConfirmDialog, EmptyState, LoadingSkeleton, RiskBadge, StatusBanner } from "../../components/UIPrimitives";
import { queryClient } from "../../lib/queryClient";
import { api } from "../../services/api";
import { PatientSummaryRow } from "../../types/api";

function conditionFor(row: PatientSummaryRow): string {
  if (row.risk_category === "Unavailable" || row.risk_score === null) return "Needs More Information";
  const key = (row.assessment_type || "").toLowerCase();
  if (key.includes("glycemic") || key.includes("diabet")) return "Blood Sugar Concern";
  if (key.includes("blood pressure") || key.includes("bp")) return "Blood Pressure Concern";
  if (key.includes("spirometry") || key.includes("airflow") || key.includes("lung")) return "Breathing / Lung Concern";
  if (key.includes("renal") || key.includes("kidney")) return "Kidney / Lab Concern";
  if (key.includes("cardiac") || key.includes("heart")) return "Heart Condition Concern";
  const target = (row.prediction_target || "").toLowerCase();
  if (target.includes("hba1c") || target.includes("glycemic")) return "Blood Sugar Concern";
  if (target.includes("blood pressure")) return "Blood Pressure Concern";
  if (target.includes("airflow") || target.includes("fev1")) return "Breathing / Lung Concern";
  if (target.includes("cardiac") || target.includes("deterioration")) return "Heart Condition Concern";
  return "General Health Check";
}

function priorityBadgeClass(priority?: string | null): string {
  const p = (priority || "").toLowerCase();
  if (p.includes("urgent")) return "bg-red-50 text-[#DC2626] dark:bg-red-950/40 dark:text-red-300";
  if (p.includes("priority")) return "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300";
  if (p.includes("follow-up") || p.includes("follow up")) return "bg-blue-50 text-[#2563EB] dark:bg-blue-950/40 dark:text-blue-300";
  return "bg-emerald-50 text-[#059669] dark:bg-emerald-950/40 dark:text-emerald-300";
}

export const DoctorPatients: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<"patients" | "research_demo">("patients");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [addOpen, setAddOpen] = useState(searchParams.get("add") === "1");
  const [newMrd, setNewMrd] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newAge, setNewAge] = useState("");
  const [newSex, setNewSex] = useState("Female");
  const [newArea, setNewArea] = useState("Urban");
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 200);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (searchParams.get("add") === "1") setAddOpen(true);
  }, [searchParams]);

  const liveQuery = useQuery({
    queryKey: ["doctor", "patients", debouncedSearch, riskFilter, priorityFilter],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () => {
      const qs = new URLSearchParams();
      if (debouncedSearch) qs.set("search", debouncedSearch);
      if (riskFilter !== "All") qs.set("risk_category", riskFilter);
      if (priorityFilter !== "All") qs.set("priority", priorityFilter);
      qs.set("limit", "100");
      return api.get<PatientSummaryRow[]>(`/api/v1/doctor/patients?${qs.toString()}`);
    },
  });

  const overviewSourcesQuery = useQuery({
    queryKey: ["doctor", "overview", "sources"],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () => api.get<{ cohort_sources?: { parquet_loaded: boolean; parquet_patients: number; live_only_patients: number; parquet_error?: string | null } }>("/api/v1/doctor/overview"),
  });

  const cohortSources = overviewSourcesQuery.data?.cohort_sources;

  const researchQuery = useQuery({
    queryKey: ["doctor", "dataset-analytics"],
    enabled: tab === "research_demo",
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () => api.get<DoctorDatasetAnalyticsData>("/api/v1/doctor/dataset-analytics"),
  });

  const rows = useMemo(() => {
    return liveQuery.data || [];
  }, [liveQuery.data]);

  const handleRegisterNewPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    setSubmitting(true);

    try {
      const created = await api.post<{ mrd_no?: string; patient_id?: string; persisted_to?: string }>(
        "/api/v1/doctor/patients",
        {
          mrd_no: newMrd.trim() || null,
          full_name: newName.trim(),
          email: newEmail.trim() || null,
          password: newPass.trim() || null,
          age: newAge ? Number(newAge) : null,
          sex: newSex,
          residence_type: newArea,
          preferred_language: "en",
          consent_clinical_monitoring: true,
        }
      );
      const createdId = created?.mrd_no || created?.patient_id;
      const storeLabel = created?.persisted_to === "supabase" ? "Supabase" : "local server memory (offline fallback)";
      setAddOpen(false);
      setSearchParams({});
      setNewMrd("");
      setNewName("");
      setNewEmail("");
      setNewPass("");
      setNewAge("");
      setMsg(
        createdId
          ? `Patient account saved to ${storeLabel} (${createdId}). Default password is their MRD No. unless specified.`
          : `Patient account saved to ${storeLabel}. Open their record to add lab results and encounters.`
      );
      await queryClient.invalidateQueries({ queryKey: ["doctor"] });
      await liveQuery.refetch();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not register patient.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeletePatient = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setErr(null);
    setMsg(null);
    try {
      await api.delete(`/api/v1/doctor/patients/${encodeURIComponent(target.id)}`);
      setMsg(`Deleted patient ${target.name} (${target.id}). They are now excluded from patient lists and counts.`);
      await queryClient.invalidateQueries({ queryKey: ["doctor"] });
      await liveQuery.refetch();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not delete patient.");
    }
  };

  const exportCsv = () => {
    const header = ["Patient Code", "Name", "Age", "Sex", "Priority", "Health Focus", "Risk Score", "Risk Category"];
    const lines = rows.map((r) => [
      r.patient_code,
      `"${r.full_name.replace(/"/g, '""')}"`,
      r.age ?? "",
      r.sex ?? "",
      `"${r.priority_status ?? ""}"`,
      `"${conditionFor(r)}"`,
      r.risk_score ?? "",
      r.risk_category,
    ]);
    const csv = [header.join(","), ...lines.map((l) => l.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "medivance_patients_live.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnDef<PatientSummaryRow>[] = [
    {
      accessorKey: "patient_code",
      header: "Patient ID",
      cell: ({ row }) => {
        const src = row.original.record_source;
        const badgeLabel = src === "merged" ? "HDHI + Live" : src === "parquet" ? "HDHI" : src === "supabase" ? "Live" : null;
        const badgeClass =
          src === "merged"
            ? "bg-blue-50 text-[#1560BD] dark:bg-blue-950/40 dark:text-blue-300"
            : src === "parquet"
            ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            : "bg-emerald-50 text-[#059669] dark:bg-emerald-950/40 dark:text-emerald-300";
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span>{row.original.patient_code}</span>
            {badgeLabel && (
              <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${badgeClass}`}>
                {badgeLabel}
              </span>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: "full_name",
      header: "Name",
      cell: ({ row }) => <span className="font-semibold text-[#0F172A] dark:text-white">{row.original.full_name}</span>,
    },
    { accessorKey: "age", header: "Age", cell: ({ row }) => row.original.age ?? "N/A" },
    { accessorKey: "sex", header: "Gender", cell: ({ row }) => row.original.sex ?? "N/A" },
    {
      id: "assessment",
      header: "Assessment Type",
      accessorFn: (r) => r.assessment_type || r.prediction_target || "Screening",
    },
    {
      accessorKey: "risk_score",
      header: "Risk Score",
      cell: ({ row }) => (
        <span className="font-bold">
          {row.original.risk_score !== null && row.original.risk_score !== undefined
            ? `${row.original.risk_score}/100`
            : "N/A"}
        </span>
      ),
    },
    {
      accessorKey: "priority_status",
      header: "Priority",
      cell: ({ row }) => (
        <span
          className={`rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${priorityBadgeClass(
            row.original.priority_status
          )}`}
        >
          {row.original.priority_status || "Routine review"}
        </span>
      ),
    },
    {
      id: "condition",
      header: "Condition Driving Risk",
      accessorFn: (r) => conditionFor(r),
      cell: ({ row }) => (
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] dark:bg-slate-800 dark:text-slate-200">
          {conditionFor(row.original)}
        </span>
      ),
    },
    {
      accessorKey: "risk_category",
      header: "Risk Category",
      cell: ({ row }) => <RiskBadge category={row.original.risk_category} />,
    },
    {
      id: "action",
      header: "Actions",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/doctor/patients/${row.original.patient_id}`);
            }}
            className="rounded-lg bg-primary-soft px-2.5 py-1 text-[11px] font-semibold text-primary-accent hover:bg-primary hover:text-white transition"
          >
            View
          </button>
          <button
            type="button"
            aria-label={`Delete ${row.original.full_name}`}
            onClick={(e) => {
              e.stopPropagation();
              setDeleteTarget({ id: row.original.patient_id, name: row.original.full_name });
            }}
            className="rounded-lg bg-red-50 p-1.5 text-[#DC2626] hover:bg-red-100 dark:bg-red-950/40 transition"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">Patient Management</h1>
            {cohortSources && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  cohortSources.parquet_loaded
                    ? "bg-primary-soft text-primary-accent"
                    : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                }`}
              >
                {cohortSources.parquet_loaded
                  ? `Parquet: ${cohortSources.parquet_patients.toLocaleString()} + Live: ${cohortSources.live_only_patients.toLocaleString()}`
                  : `Parquet not loaded · Live only (${cohortSources.live_only_patients})`}
              </span>
            )}
          </div>
          <p className="text-xs text-[#64748B]">
            Select a patient to review their full HDHI record, add labs/encounters, or view cohort summaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-white p-1 border border-slate-100 dark:bg-slate-900 dark:border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setTab("patients")}
              className={`rounded-lg px-3 py-1.5 font-semibold ${tab === "patients" ? "bg-primary text-white" : "text-muted"}`}
            >
              Operational Patients
            </button>
            <button
              type="button"
              onClick={() => setTab("research_demo")}
              className={`rounded-lg px-3 py-1.5 font-semibold ${tab === "research_demo" ? "bg-secondary text-white" : "text-muted"}`}
            >
              Research Summaries
            </button>
          </div>
        </div>
      </div>

      {cohortSources && !cohortSources.parquet_loaded && (
        <StatusBanner
          type="error"
          message={
            cohortSources.parquet_error ||
            "Historical Parquet dataset (riskwise_scored_all_records.parquet) is not loaded on the backend server. Only live Supabase patients are shown."
          }
          onRetry={() => {
            overviewSourcesQuery.refetch();
            liveQuery.refetch();
          }}
        />
      )}

      {msg && <StatusBanner type="success" message={msg} onDismiss={() => setMsg(null)} />}
      {err && <StatusBanner type="error" message={err} onDismiss={() => setErr(null)} />}

      {tab === "research_demo" ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-blue-50/70 p-4 text-xs text-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
            <strong>Research Summaries:</strong> De-identified cohort-level analytics from the verified HDHI dataset and MOSAIC model.
          </div>
          {researchQuery.isLoading ? (
            <LoadingSkeleton rows={4} />
          ) : researchQuery.data ? (
            <DoctorDatasetAnalytics data={researchQuery.data} />
          ) : (
            <EmptyState title="Research summaries unavailable" subtitle="Connect the backend server to view cohort analytics." />
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search Patient ID, code, or MRD..."
                  className="w-60 rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
                aria-label="Filter by risk category"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="All">All Risks</option>
                <option value="High">High Risk</option>
                <option value="Medium">Medium Risk</option>
                <option value="Low">Low Risk</option>
                <option value="Unavailable">Unavailable</option>
              </select>
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                aria-label="Filter by review priority"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="All">All Priorities</option>
                <option value="Urgent clinical review">Urgent clinical review</option>
                <option value="Priority review">Priority review</option>
                <option value="Follow-up recommended">Follow-up recommended</option>
                <option value="Routine review">Routine review</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={exportCsv}
                disabled={rows.length === 0}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Add New Patient</span>
              </button>
            </div>
          </div>

          {liveQuery.isLoading ? (
            <LoadingSkeleton rows={5} />
          ) : liveQuery.isError ? (
            <StatusBanner
              type="error"
              message={liveQuery.error instanceof Error ? liveQuery.error.message : "Failed to load patients."}
              onRetry={() => liveQuery.refetch()}
            />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No matching patients found"
              subtitle="Adjust your search, risk category, or priority filter to view matching HDHI records."
            />
          ) : (
            <DataTable
              data={rows}
              columns={columns}
              pageSize={10}
              onRowClick={(r) => navigate(`/doctor/patients/${r.patient_id}`)}
            />
          )}
        </>
      )}

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900 dark:border dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Register New Patient</h2>
              <button type="button" onClick={() => { setAddOpen(false); setSearchParams({}); }} aria-label="Close">
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleRegisterNewPatient} className="space-y-3 text-xs">
              <input type="text" value={newMrd} onChange={(e) => setNewMrd(e.target.value)} placeholder="MRD No. (optional — auto-generated if blank)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              <input type="text" required minLength={2} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Patient Full Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Patient Email Address (optional)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              <input type="password" value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="Custom Password (blank = Patient MRD No.)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
              <div className="grid grid-cols-3 gap-2">
                <input type="number" min={1} max={120} value={newAge} onChange={(e) => setNewAge(e.target.value)} placeholder="Age" className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
                <select value={newSex} onChange={(e) => setNewSex(e.target.value)} className="rounded-xl border border-slate-200 px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </select>
                <select value={newArea} onChange={(e) => setNewArea(e.target.value)} className="rounded-xl border border-slate-200 px-2 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
                  <option value="Urban">Urban</option>
                  <option value="Rural">Rural</option>
                </select>
              </div>
              <button type="submit" disabled={submitting} className="w-full rounded-xl bg-primary py-2.5 font-semibold text-white hover:bg-primary-hover disabled:opacity-50">
                {submitting ? "Registering..." : "Register Patient"}
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Patient Record?"
        description={`Are you sure you want to remove ${deleteTarget?.name || "this patient"} (${deleteTarget?.id || ""})? They will be added to the deleted_patients exclusion list and removed from counts and rosters. An administrator can restore archived MRDs later.`}
        confirmLabel="Delete Patient"
        variant="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeletePatient}
      />
    </div>
  );
};