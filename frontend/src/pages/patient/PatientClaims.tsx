import React, { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, LoadingSkeleton, StatusBanner } from "../../components/UIPrimitives";
import { api } from "../../services/api";

interface BackendClaim {
  id: string;
  claim_number: string;
  encounter_id?: string;
  admission_date?: string;
  discharge_date?: string;
  outcome?: string;
  patient_name?: string;
  status: string;
  billed_amount_inr?: number | null;
  paid_amount_inr?: number | null;
  provider?: string;
  claim_type?: string;
  service_date?: string;
}

interface NormalizedClaim {
  id: string;
  claim_id: string;
  provider: string;
  claim_type: string;
  service_date: string;
  billed_amount_inr: number | null;
  paid_amount_inr: number | null;
  status: string;
}

const formatAmount = (n: number | null | undefined) => {
  if (n === null || n === undefined || Number.isNaN(n)) return "N/A";
  return `Rs ${n.toLocaleString("en-IN")}`;
};

export const PatientClaims: React.FC = () => {
  const claimsQuery = useQuery({
    queryKey: ["patient", "claims"],
    queryFn: () => api.get<BackendClaim[]>("/api/v1/patient/claims"),
  });

  const claims = useMemo<NormalizedClaim[]>(() => {
    const rows = claimsQuery.data || [];
    return rows.map((c) => {
      const billed =
        c.billed_amount_inr !== undefined && c.billed_amount_inr !== null
          ? Number(c.billed_amount_inr)
          : null;
      const paid =
        c.paid_amount_inr !== undefined && c.paid_amount_inr !== null
          ? Number(c.paid_amount_inr)
          : null;
      return {
        id: c.id,
        claim_id: c.claim_number || c.id,
        provider: c.provider || `MediVance Hospital · ${c.encounter_id || "Encounter"}`,
        claim_type: c.claim_type || (c.outcome ? `Inpatient (${c.outcome})` : "Hospital Encounter"),
        service_date: c.service_date || c.admission_date || new Date().toISOString(),
        billed_amount_inr: billed !== null && !Number.isNaN(billed) ? billed : null,
        paid_amount_inr: paid !== null && !Number.isNaN(paid) ? paid : null,
        status: c.status || "N/A",
      };
    });
  }, [claimsQuery.data]);

  const summary = useMemo(() => {
    const priced = claims.filter(
      (c) => typeof c.billed_amount_inr === "number" && !Number.isNaN(c.billed_amount_inr)
    );
    const hasBilling = priced.some(
      (c) => (c.billed_amount_inr ?? 0) > 0 || (c.paid_amount_inr ?? 0) > 0
    );
    const totalBilled = priced.reduce((s, c) => s + (c.billed_amount_inr ?? 0), 0);
    const totalPaid = claims.reduce(
      (s, c) =>
        s +
        (typeof c.paid_amount_inr === "number" && !Number.isNaN(c.paid_amount_inr)
          ? c.paid_amount_inr
          : 0),
      0
    );
    return {
      count: claims.length,
      hasBilling,
      totalBilled,
      totalPaid,
      yourShare: totalBilled - totalPaid,
      pending: claims.filter((c) => c.status === "Pending").length,
    };
  }, [claims]);

  const monthly = useMemo(() => {
    const map = new Map<string, { month: string; Billed: number; "Insurance Paid": number }>();
    claims.forEach((c) => {
      if (typeof c.billed_amount_inr !== "number" || c.billed_amount_inr <= 0) return;
      const m = new Date(c.service_date).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
      const entry = map.get(m) || { month: m, Billed: 0, "Insurance Paid": 0 };
      entry.Billed += c.billed_amount_inr;
      entry["Insurance Paid"] += c.paid_amount_inr ?? 0;
      map.set(m, entry);
    });
    return [...map.values()].sort(
      (a, b) => new Date(`01 ${a.month}`).getTime() - new Date(`01 ${b.month}`).getTime()
    );
  }, [claims]);

  if (claimsQuery.isLoading) return <LoadingSkeleton rows={4} />;
  if (claimsQuery.isError) {
    return (
      <div className="space-y-6">
        <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">My Claims</h1>
        <StatusBanner
          type="error"
          message={claimsQuery.error instanceof Error ? claimsQuery.error.message : "Could not load claims."}
          onRetry={() => claimsQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] dark:text-white">My Claims</h1>
        <p className="text-xs text-[#64748B]">
          Encounter-linked claim records from your clinical dataset.
        </p>
      </div>

      {claims.length === 0 ? (
        <EmptyState
          title="No claim statements yet"
          subtitle="Claims will appear here once encounter billing records are added for your MRD."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Claims Submitted", value: String(summary.count) },
              {
                label: "Total Billed",
                value: summary.hasBilling ? formatAmount(summary.totalBilled) : "N/A",
              },
              {
                label: "Insurance Covered",
                value: summary.hasBilling ? formatAmount(summary.totalPaid) : "N/A",
              },
              {
                label: "Your Share",
                value: summary.hasBilling ? formatAmount(summary.yourShare) : "N/A",
                sub: summary.pending ? `${summary.pending} claim(s) pending` : undefined,
              },
            ].map((c) => (
              <div
                key={c.label}
                className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800"
              >
                <p className="text-xs text-[#64748B]">{c.label}</p>
                <p className="mt-1 text-xl font-bold text-ink dark:text-white">{c.value}</p>
                {c.sub && <p className="mt-0.5 text-[11px] text-[#64748B]">{c.sub}</p>}
              </div>
            ))}
          </div>

          {monthly.some((m) => m.Billed > 0 || m["Insurance Paid"] > 0) && (
            <div className="rounded-2xl bg-white p-5 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800 space-y-2">
              <h2 className="text-sm font-bold">Billed vs Insurance Covered by Month</h2>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthly}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                    <Tooltip formatter={(v: number | string) => formatAmount(Number(v))} />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                    <Bar dataKey="Billed" fill="#1560BD" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Insurance Paid" fill="#16A34A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="space-y-3">
            <h2 className="text-sm font-bold text-[#0F172A] dark:text-white">Claim Statements</h2>
            {claims.map((c) => {
              const hasRowBilling =
                typeof c.billed_amount_inr === "number" &&
                !Number.isNaN(c.billed_amount_inr) &&
                c.billed_amount_inr > 0;
              const coveredPct = hasRowBilling
                ? Math.round(((c.paid_amount_inr ?? 0) / (c.billed_amount_inr as number)) * 100)
                : 0;
              return (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-sm border border-slate-100 dark:bg-slate-900 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                      {c.provider} · {c.claim_type}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      {new Date(c.service_date).toLocaleDateString()} · {c.claim_id}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="text-xs font-semibold text-ink dark:text-white">
                        {hasRowBilling ? formatAmount(c.billed_amount_inr) : "N/A"}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {hasRowBilling ? `${coveredPct}% covered` : "No billing in dataset"}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        c.status === "Pending"
                          ? "bg-amber-100 text-amber-700"
                          : c.status === "Denied"
                          ? "bg-red-100 text-red-700"
                          : c.status === "N/A"
                          ? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          : "bg-green-100 text-green-700"
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};