import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer, Search } from "lucide-react";
import { EmptyState, LoadingSkeleton, RiskBadge, StatusBanner } from "../../components/UIPrimitives";
import { useDataMode } from "../../context/ModeContext";
import { DEMO_PATIENTS } from "../../data/demoPatients";
import { api } from "../../services/api";
import { PatientSummaryRow } from "../../types/api";

export const DoctorReports: React.FC = () => {
  const { isDemo } = useDataMode();
  const [search, setSearch] = useState("");
  const [previewRow, setPreviewRow] = useState<PatientSummaryRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const liveQuery = useQuery({
    queryKey: ["doctor", "patients", isDemo],
    enabled: !isDemo,
    queryFn: () => api.get<PatientSummaryRow[]>("/api/v1/doctor/patients"),
  });

  const patients = useMemo(() => {
    const src = isDemo ? DEMO_PATIENTS.map((d) => d.summary) : liveQuery.data || [];
    const q = search.trim().toLowerCase();
    return q ? src.filter((p) => p.full_name.toLowerCase().includes(q) || p.patient_code.toLowerCase().includes(q)) : src;
  }, [isDemo, liveQuery.data, search]);

  const exportCsv = () => {
    const header = ["Code", "Name", "Age", "Sex", "Risk Score", "Category"];
    const rows = patients.map((p) => [
      p.patient_code,
      `"${p.full_name}"`,
      p.age ?? "",
      p.sex ?? "",
      p.risk_score ?? "",
      p.risk_category,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "medivance_clinical_reports.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isDemo && liveQuery.isLoading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">Healthcare Reports</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#64748B] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter patients..."
              className="rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          <button
            type="button"
            onClick={exportCsv}
            disabled={patients.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV Summary</span>
          </button>
        </div>
      </div>

      {error && <StatusBanner type="error" message={error} onDismiss={() => setError(null)} />}

      {patients.length === 0 ? (
        <EmptyState title="No patients available for export" />
      ) : (
        <div className="space-y-2.5">
          {patients.slice(0, 25).map((p) => (
            <div
              key={p.patient_id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800"
            >
              <div className="flex items-center gap-3">
                <div>
                  <p className="text-sm font-bold text-[#0F172A] dark:text-white">{p.full_name}</p>
                  <p className="text-xs text-[#64748B]">{p.patient_code}</p>
                </div>
                <RiskBadge category={p.risk_category} />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewRow(p)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print Preview</span>
                </button>
                {!isDemo && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.download(`/api/v1/doctor/patients/${p.patient_id}/report-pdf`, `medivance_${p.patient_code}.pdf`);
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "PDF export failed.");
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>PDF</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {previewRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-2xl bg-surface p-6 shadow-xl dark:bg-[#131E30] space-y-4 text-xs">
            <h2 className="text-base font-bold text-ink dark:text-white">MediVance AI Clinical Summary — {previewRow.full_name}</h2>
            <p><strong>Patient Code:</strong> {previewRow.patient_code}</p>
            <p><strong>Age / Sex:</strong> {previewRow.age ?? "—"} / {previewRow.sex ?? "—"}</p>
            <p><strong>Risk Score:</strong> {previewRow.risk_score ?? "—"} ({previewRow.risk_category})</p>
            <p><strong>Priority:</strong> {previewRow.priority_status}</p>
            <p className="text-muted">Disclaimer: MediVance AI clinical decision-support prototype output only.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPreviewRow(null)} className="rounded-xl border px-3 py-1.5 font-semibold">Close</button>
              <button type="button" onClick={() => window.print()} className="rounded-xl bg-primary px-4 py-1.5 font-semibold text-white hover:bg-primary-hover">Print</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
