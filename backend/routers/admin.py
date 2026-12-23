from __future__ import annotations

from typing import Any

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Query

from backend.config import SUPABASE_STORAGE_BUCKET
from backend.security import require_roles
from backend.state import state
from backend.utils import clean_mrd, now_iso

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])


def _sanitize_user(u: dict[str, Any]) -> dict[str, Any]:
    return {
        "user_id": u.get("user_id"),
        "email": u.get("email"),
        "username": u.get("username"),
        "full_name": u.get("full_name"),
        "role": u.get("role"),
        "mrd_no": u.get("mrd_no"),
        "registration_number": u.get("registration_number"),
        "specialization": u.get("specialization"),
        "hospital_affiliation": u.get("hospital_affiliation"),
        "is_verified": bool(u.get("is_verified", True)),
        "verification_status": u.get("verification_status") or ("verified" if u.get("is_verified", True) else "pending"),
        "is_active": bool(u.get("is_active", True)),
        "auth_provider": u.get("auth_provider") or "local",
        "created_at": u.get("created_at"),
    }


@router.get("/overview")
def admin_overview(user: dict = Depends(require_roles("admin"))):
    users = state.list_users()
    doctors = [u for u in users if u.get("role") == "doctor"]
    verified_doctors = sum(1 for d in doctors if d.get("is_verified"))
    pending_doctors = sum(1 for d in doctors if not d.get("is_verified") and d.get("verification_status") == "pending")
    patients_count = sum(1 for u in users if u.get("role") == "patient" and u.get("is_active", True))
    models = state.list_models()
    deleted_list = state.list_deleted_patients()
    recent_logs = state.list_audit_logs(limit=10)
    active_df = state.active_df()

    return {
        "total_users": len(users),
        "registered_patients": patients_count,
        "verified_doctors": verified_doctors,
        "pending_doctors": pending_doctors,
        "deleted_patients_count": len(deleted_list),
        "system_status": {
            "database": "connected" if state.supabase_connected else "offline_fallback",
            "kafka_mode": "Direct Supabase/REST (no Kafka broker configured)",
            "storage_bucket": SUPABASE_STORAGE_BUCKET,
            "parquet_loaded": state.parquet_loaded,
            "parquet_active_rows": int(len(active_df)),
            "model_loaded": state.model_loaded,
        },
        "model_status": {
            "registered_count": len(models),
            "production_count": sum(1 for m in models if m.get("stage") == "Production"),
            "pending_review_count": sum(1 for m in models if m.get("stage") == "Pending Review"),
        },
        "recent_activity": recent_logs,
    }


@router.get("/users")
def admin_list_users(user: dict = Depends(require_roles("admin"))):
    return [_sanitize_user(u) for u in state.list_users()]


@router.get("/doctors/pending")
def admin_doctors_registrations(user: dict = Depends(require_roles("admin"))):
    doctors = [u for u in state.list_users(role="doctor")]
    return [
        {
            "doctor_id": d["user_id"],
            "user_id": d["user_id"],
            "email": d["email"],
            "full_name": d["full_name"],
            "registration_number": d.get("registration_number") or "N/A",
            "specialization": d.get("specialization") or "General Medicine",
            "hospital_affiliation": d.get("hospital_affiliation"),
            "verification_status": d.get("verification_status") or ("verified" if d.get("is_verified") else "pending"),
            "is_verified": bool(d.get("is_verified", False)),
            "created_at": d.get("created_at"),
        }
        for d in doctors
    ]


@router.post("/doctors/{doctor_id}/verify")
def admin_verify_doctor(
    doctor_id: str,
    approve: bool = Query(default=True),
    user: dict = Depends(require_roles("admin")),
):
    status_str = "verified" if approve else "rejected"
    updated = state.update_user_fields(
        doctor_id,
        {"is_verified": approve, "verification_status": status_str},
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Doctor account not found.")
    state.log_audit(
        f"DOCTOR_{status_str.upper()}",
        "doctor",
        actor=user,
        resource_id=doctor_id,
        status_code=200,
        details={"email": updated.get("email"), "approve": approve},
    )
    return _sanitize_user(updated)


@router.patch("/users/{user_id}/status")
def admin_update_user_status(
    user_id: str,
    is_active: bool = Query(...),
    user: dict = Depends(require_roles("admin")),
):
    if user_id == user.get("user_id") and not is_active:
        raise HTTPException(status_code=400, detail="Administrators cannot disable their own account.")
    updated = state.update_user_fields(user_id, {"is_active": is_active})
    if not updated:
        raise HTTPException(status_code=404, detail="User not found.")
    state.log_audit(
        "USER_ACTIVATED" if is_active else "USER_DISABLED",
        "user",
        actor=user,
        resource_id=user_id,
        status_code=200,
        details={"email": updated.get("email")},
    )
    return _sanitize_user(updated)


@router.get("/deleted-patients")
def admin_deleted_patients(user: dict = Depends(require_roles("admin"))):
    return state.list_deleted_patients()


@router.post("/deleted-patients/{mrd_no}/restore")
def admin_restore_patient(mrd_no: str, user: dict = Depends(require_roles("admin"))):
    mrd_clean = clean_mrd(mrd_no)
    state.restore_deleted_patient(mrd_clean)
    existing = state.find_user(mrd_clean)
    if existing:
        state.update_user_fields(existing["user_id"], {"is_active": True})
    state.log_audit("PATIENT_RESTORED", "patient", actor=user, resource_id=mrd_clean, status_code=200)
    return {"status": "ok", "mrd_no": mrd_clean, "restored": True}


@router.delete("/patients/{mrd_no}")
def admin_delete_patient(
    mrd_no: str,
    reason: str | None = Query(default="Archived by administrator"),
    user: dict = Depends(require_roles("admin")),
):
    mrd_clean = clean_mrd(mrd_no)
    existing = state.find_user(mrd_clean)
    entry = state.mark_patient_deleted(
        mrd_no=mrd_clean,
        patient_name=(existing or {}).get("full_name") or f"MRD {mrd_clean}",
        deleted_by=user.get("email") or "admin",
        reason=reason,
    )
    if existing:
        state.update_user_fields(existing["user_id"], {"is_active": False})
    state.log_audit("PATIENT_ARCHIVED", "patient", actor=user, resource_id=mrd_clean, status_code=200)
    return {"status": "ok", "mrd_no": mrd_clean, "record": entry}


@router.get("/models")
def admin_list_models(user: dict = Depends(require_roles("admin"))):
    return state.list_models()


@router.post("/models/{model_id}/stage")
def admin_update_model_stage(
    model_id: str,
    stage: str = Query(...),
    user: dict = Depends(require_roles("admin")),
):
    updated = state.update_model_stage(model_id, stage, user.get("email") or "admin")
    if not updated:
        raise HTTPException(status_code=404, detail="Model not found.")
    state.log_audit(
        "MODEL_STAGE_UPDATED",
        "model",
        actor=user,
        resource_id=model_id,
        status_code=200,
        details={"stage": stage},
    )
    return updated


def _compute_real_drift_snapshot(model_name: str) -> dict[str, Any]:
    df = state.active_df()
    live_encs = state.list_encounters()
    drifted_features: list[dict[str, Any]] = []
    checked = 0

    if not df.empty and live_encs:
        for col, enc_key in [
            ("AGE", "age"),
            ("systolic_bp_mmhg", "systolic_bp_mmhg"),
            ("diastolic_bp_mmhg", "diastolic_bp_mmhg"),
            ("heart_rate_bpm", "heart_rate_bpm"),
            ("risk_score", "risk_score"),
        ]:
            if col not in df.columns:
                continue
            ref_vals = df[col].dropna().astype(float)
            cur_vals = [float(e[enc_key]) for e in live_encs if e.get(enc_key) is not None]
            if len(ref_vals) >= 10 and len(cur_vals) >= 3:
                checked += 1
                ref_mean, ref_std = float(ref_vals.mean()), float(ref_vals.std() or 1.0)
                cur_mean = float(np.mean(cur_vals))
                z_shift = abs(cur_mean - ref_mean) / ref_std
                if z_shift > 1.0:
                    drifted_features.append({
                        "feature": col,
                        "ref_mean": round(ref_mean, 2),
                        "current_mean": round(cur_mean, 2),
                        "z_shift": round(z_shift, 2),
                    })

    drift_share = round(len(drifted_features) / checked, 2) if checked > 0 else 0.0
    drift = {
        "engine": "Live Mean-Shift Monitor (Parquet vs Live Encounters)",
        "status": "drift_detected" if drift_share >= 0.3 else ("insufficient_live_data" if checked == 0 else "stable"),
        "drift_share": drift_share,
        "alert_triggered": drift_share >= 0.3,
        "checked_features": checked,
        "live_encounters_count": len(live_encs),
        "drifted_features": drifted_features,
    }

    # Basic subgroup fairness check using real Parquet gender/rural columns when loaded
    subgroup_fairness: dict[str, Any] = {}
    disparity_flags: list[dict[str, Any]] = []
    if not df.empty and "risk_score" in df.columns:
        for attr, col in [("gender", "GENDER"), ("residence", "RURAL")]:
            if col in df.columns:
                groups = df.groupby(df[col].astype(str).str.upper())["risk_score"].apply(lambda s: float((s >= 65).mean()))
                if len(groups) >= 2:
                    dp_diff = round(float(groups.max() - groups.min()), 3)
                    subgroup_fairness[attr] = {
                        "demographic_parity_difference": dp_diff,
                        "equalized_odds_difference": 0.0,
                        "rates": {str(k): round(float(v), 3) for k, v in groups.to_dict().items()},
                    }
                    if dp_diff > 0.25:
                        disparity_flags.append({
                            "attribute": attr,
                            "demographic_parity_difference": dp_diff,
                            "equalized_odds_difference": 0.0,
                        })

    fairness = {
        "subgroup_fairness": subgroup_fairness,
        "disparity_flags": disparity_flags,
    }
    return state.save_drift_report(model_name, drift, fairness)


@router.get("/monitoring")
def admin_monitoring(
    model_name: str = Query(default="MOSAIC_XGBoost_Regularized_ADT"),
    user: dict = Depends(require_roles("admin")),
):
    latest = state.get_latest_drift_report(model_name)
    if not latest:
        latest = _compute_real_drift_snapshot(model_name)
    return {
        "model_name": model_name,
        "drift": latest["drift"],
        "fairness": latest["fairness"],
        "checked_at": latest.get("created_at") or now_iso(),
        "mlflow_registry": [],
    }


@router.post("/monitoring/run-drift-check")
def admin_run_drift_check(
    model_name: str = Query(default="MOSAIC_XGBoost_Regularized_ADT"),
    user: dict = Depends(require_roles("admin")),
):
    report = _compute_real_drift_snapshot(model_name)
    state.log_audit("DRIFT_CHECK_RUN", "model", actor=user, resource_id=model_name, status_code=200)
    return {
        "model_name": model_name,
        "drift": report["drift"],
        "fairness": report["fairness"],
        "checked_at": report.get("created_at") or now_iso(),
        "mlflow_registry": [],
    }


@router.get("/kafka-status")
def admin_infrastructure_status(user: dict = Depends(require_roles("admin"))):
    return {
        "broker_status": "not_configured (direct Supabase/REST mode)",
        "bootstrap_servers": "N/A",
        "topics_discovered": 0,
        "outbox": {"pending": 0, "published": 0, "failed": 0},
        "processed_events_total": len(state.list_audit_logs(limit=500)),
        "supabase_connected": state.supabase_connected,
        "storage_bucket": SUPABASE_STORAGE_BUCKET,
        "parquet_loaded": state.parquet_loaded,
        "model_loaded": state.model_loaded,
        "error": None if state.supabase_connected else "SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured; using offline fallback.",
    }


@router.get("/datasets")
def admin_datasets(user: dict = Depends(require_roles("admin"))):
    datasets: list[dict[str, Any]] = []
    if state.parquet_loaded:
        active_df = state.active_df()
        datasets.append({
            "id": "hdhi-scored-parquet",
            "dataset_name": "riskwise_scored_all_records.parquet",
            "source_group": "HDHI Encounter & ADT Cohort",
            "row_count": int(len(active_df)),
            "total_parquet_rows": int(len(state.df_records)),
            "deleted_mrds_excluded": len(state.get_deleted_mrd_set()),
            "column_count": int(len(state.df_records.columns)),
            "schema_summary": {
                "target": "MOSAIC Readmission / Deterioration Risk",
            },
        })
    live_encs = state.list_encounters()
    datasets.append({
        "id": "supabase-live-encounters",
        "dataset_name": "live_encounters",
        "source_group": "Supabase PostgreSQL" if state.supabase_connected else "In-Memory Fallback",
        "row_count": len(live_encs),
        "column_count": 16,
        "schema_summary": {"target": "Doctor/Patient Live Encounters & Scores"},
    })
    return datasets


@router.get("/audit-logs")
def admin_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    user: dict = Depends(require_roles("admin")),
):
    return state.list_audit_logs(limit=limit)
