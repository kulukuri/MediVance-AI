import React, { useCallback, useEffect, useState } from "react";
import { Check, Download, FileText, Share2, Upload } from "lucide-react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { usePreferences } from "../../context/PreferencesContext";
import { queryClient } from "../../lib/queryClient";
import { api } from "../../services/api";
import { t } from "../../utils/i18n";

interface DocItem {
  id: string;
  file_name: string;
  document_type: string;
  extracted_confirmed: boolean;
  shared_with_doctor_id: string | null;
  uploaded_at: string;
  storage_provider?: string;
}

interface DoctorOption {
  doctor_id: string;
  full_name: string;
  specialization: string;
}

export const PatientReports: React.FC = () => {
  const { language } = usePreferences();
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [shareDoctorMap, setShareDoctorMap] = useState<Record<string, string>>({});
  const [docType, setDocType] = useState("report");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [list, docList] = await Promise.all([
        api.get<DocItem[]>("/api/v1/patient/documents"),
        api.get<DoctorOption[]>("/api/v1/patient/doctors").catch(() => []),
      ]);
      setDocs(list);
      setDoctors(docList);
      setErr(null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not load reports.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setMsg(null);
    setErr(null);
    setUploading(true);
    const fd = new FormData();
    fd.append("document_type", docType);
    fd.append("file", file);
    try {
      await api.post("/api/v1/patient/documents", fd);
      setMsg("Document uploaded and saved. It now appears in both patient and doctor documents.");
      setFile(null);
      await queryClient.invalidateQueries({ queryKey: ["patient"] });
      await loadAll();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const confirmDoc = async (id: string) => {
    try {
      await api.post(`/api/v1/patient/documents/${id}/confirm`);
      setMsg("Document details confirmed.");
      await loadAll();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Confirmation failed.");
    }
  };

  const shareDoc = async (docId: string) => {
    const selectedDoctorId = shareDoctorMap[docId] || doctors[0]?.doctor_id;
    if (!selectedDoctorId) {
      setErr("No verified doctor selected to share with.");
      return;
    }
    try {
      await api.post(`/api/v1/patient/documents/${docId}/share?doctor_id=${encodeURIComponent(selectedDoctorId)}`);
      setMsg("Document shared with authorized doctor.");
      await loadAll();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not share document.");
    }
  };

  const downloadDoc = async (id: string, fileName: string) => {
    try {
      await api.download(`/api/v1/patient/documents/${id}/download`, fileName);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Download failed.");
    }
  };

  if (loading) return <LoadingSkeleton rows={3} />;

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">{t(language, "reportsTitle")}</h1>

      {msg && <StatusBanner type="success" message={msg} onDismiss={() => setMsg(null)} />}
      {err && <StatusBanner type="error" message={err} onDismiss={() => setErr(null)} onRetry={loadAll} />}

      <form
        onSubmit={handleUpload}
        className="rounded-2xl bg-white p-6 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-4"
      >
        <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">
          Upload Report or Prescription (PDF, PNG, JPG)
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={docType}
            onChange={(e) => setDocType(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="report">Medical Report</option>
            <option value="lab">Lab Report</option>
            <option value="prescription">Prescription</option>
          </select>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="text-xs"
          />
          <button
            type="submit"
            disabled={!file || uploading}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            <span>{uploading ? "Uploading..." : "Upload"}</span>
          </button>
        </div>
      </form>

      {docs.length === 0 ? (
        <EmptyState
          title="No uploaded medical reports"
          subtitle="Upload lab reports or prescriptions to keep them organized."
          icon={<FileText className="h-8 w-8" />}
        />
      ) : (
        <div className="space-y-3">
          {docs.map((d) => {
            const sharedDoc = doctors.find((doc) => doc.doctor_id === d.shared_with_doctor_id);
            return (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800"
              >
                <div>
                  <p className="text-sm font-semibold text-[#0F172A] dark:text-white">{d.file_name}</p>
                  <p className="text-xs text-[#64748B] capitalize">
                    {d.document_type} · {new Date(d.uploaded_at).toLocaleDateString()}
                    {d.storage_provider && (
                      <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold normal-case text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {d.storage_provider === "supabase_storage"
                          ? "Supabase Storage"
                          : d.storage_provider === "parquet_dataset"
                          ? "HDHI Dataset"
                          : "Local Server"}
                      </span>
                    )}
                    {sharedDoc && ` · Shared with ${sharedDoc.full_name}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {d.extracted_confirmed ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-[#16A34A] dark:bg-green-950/40">
                      <Check className="h-3.5 w-3.5" /> Confirmed
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => confirmDoc(d.id)}
                      className="rounded-lg border border-primary px-3 py-1.5 text-xs font-semibold text-primary-accent hover:bg-primary-soft"
                    >
                      Confirm Details
                    </button>
                  )}

                  {doctors.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={shareDoctorMap[d.id] || doctors[0]?.doctor_id || ""}
                        onChange={(e) => setShareDoctorMap({ ...shareDoctorMap, [d.id]: e.target.value })}
                        aria-label={`Select doctor to share ${d.file_name}`}
                        className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                      >
                        {doctors.map((doc) => (
                          <option key={doc.doctor_id} value={doc.doctor_id}>
                            {doc.full_name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => shareDoc(d.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-hover"
                      >
                        <Share2 className="h-3 w-3" />
                        <span>Share</span>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => downloadDoc(d.id, d.file_name)}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
