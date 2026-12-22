from __future__ import annotations

from typing import Any
import math

import numpy as np
import pandas as pd
from fastapi import HTTPException

from backend.ml_engine import (
    compute_adt_features,
    compute_carebridge_recommendations,
    compute_shadow_alerts,
    compute_triage,
    compute_trust_assessment,
    score_record_with_adt,
)
from backend.state import state
from backend.utils import (
    LAB_CODE_ALIASES,
    clean_mrd,
    is_nan,
    parse_bool_flag,
    priority_label,
    residence_label,
    risk_category,
    safe_float,
    safe_int,
    sex_label,
    today_str,
)

STANDARD_LAB_SPECS = [
    ("HB", "Hemoglobin", "g/dL", "12.0 - 16.0"),
    ("TLC", "Total Leukocyte Count", "cells/uL", "4000 - 11000"),
    ("PLATELETS", "Platelets", "k/uL", "150 - 450"),
    ("GLUCOSE", "Blood Glucose", "mg/dL", "70 - 140"),
    ("UREA", "Blood Urea", "mg/dL", "15 - 40"),
    ("CREATININE", "Serum Creatinine", "mg/dL", "0.6 - 1.2"),
    ("BNP", "BNP", "pg/mL", "< 100"),
    ("EF", "Ejection Fraction", "%", "55 - 70"),
]


def _classify_assessment_type(row_like: dict[str, Any]) -> str:
    """Categorize a patient into a clinical assessment bucket for overview charts."""
    if parse_bool_flag(row_like.get("HEART FAILURE")) or parse_bool_flag(row_like.get("HFREF")) or parse_bool_flag(row_like.get("HFNEF")) or parse_bool_flag(row_like.get("CAD")) or parse_bool_flag(row_like.get("ACS")) or parse_bool_flag(row_like.get("STEMI")) or safe_float(row_like.get("BNP")) is not None or safe_float(row_like.get("EF")) is not None:
        return "Cardiac / Heart"
    if parse_bool_flag(row_like.get("DM")) or parse_bool_flag(row_like.get("diag_diabetes")) or safe_float(row_like.get("GLUCOSE")) is not None:
        return "Glycemic"
    if parse_bool_flag(row_like.get("HTN")) or parse_bool_flag(row_like.get("diag_hypertension")) or safe_float(row_like.get("systolic_bp_mmhg")) is not None:
        return "Blood Pressure"
    if parse_bool_flag(row_like.get("CKD")) or parse_bool_flag(row_like.get("AKI")) or safe_float(row_like.get("CREATININE")) is not None:
        return "Renal / Labs"
    if parse_bool_flag(row_like.get("CHEST INFECTION")) or parse_bool_flag(row_like.get("PULMONARY EMBOLISM")) or safe_float(row_like.get("spo2_pct")) is not None:
        return "Spirometry"
    return "Cardiac / Other"


def get_parquet_patient_rows(mrd_no: str) -> pd.DataFrame:
    df = state.active_df()
    if df.empty:
        return pd.DataFrame()
    clean_id = clean_mrd(mrd_no)
    group_col = state._parquet_key_col(df)
    if not group_col:
        return pd.DataFrame()
    matched = df[df[group_col].astype(str).map(clean_mrd) == clean_id]
    if matched.empty and "encounter_id" in df.columns:
        enc_hit = df[df["encounter_id"].astype(str).str.upper() == clean_id]
        if not enc_hit.empty:
            matched = df[df[group_col] == enc_hit.iloc[0][group_col]]
    if not matched.empty and "_adm_dt" in matched.columns:
        matched = matched.sort_values("_adm_dt", ascending=True)
    return matched


def build_merged_model_input(
    mrd_no: str,
    overrides: dict[str, Any] | None = None,
    parquet_hist: pd.DataFrame | None = None,
    live_encounters: list[dict[str, Any]] | None = None,
    stored_labs: list[dict[str, Any]] | None = None,
    health_profile: dict[str, Any] | None = None,
    user_record: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Merge Parquet latest row + user demographics + health profile + latest encounter + latest labs."""
    mrd_clean = clean_mrd(mrd_no)
    merged: dict[str, Any] = {"MRD No.": mrd_clean}

    if parquet_hist is not None and not parquet_hist.empty:
        last_row = parquet_hist.iloc[-1].to_dict()
        for k, v in last_row.items():
            if v is None or is_nan(v):
                continue
            if isinstance(v, (int, float, str, bool, np.number)):
                merged[k] = float(v) if isinstance(v, np.number) else v

    if user_record:
        if user_record.get("age") is not None:
            merged.setdefault("AGE", safe_float(user_record["age"]))
        if user_record.get("sex"):
            merged.setdefault("GENDER", user_record["sex"])
        if user_record.get("residence_type"):
            merged.setdefault("RURAL", user_record["residence_type"])

    if health_profile:
        for src_k, dst_k in [
            ("age", "AGE"),
            ("sex", "GENDER"),
            ("residence_type", "RURAL"),
            ("systolic_bp_mmhg", "systolic_bp_mmhg"),
            ("diastolic_bp_mmhg", "diastolic_bp_mmhg"),
            ("heart_rate_bpm", "heart_rate_bpm"),
            ("spo2_pct", "spo2_pct"),
            ("lab_glucose_mgdl", "GLUCOSE"),
            ("lab_hemoglobin_gdl", "HB"),
            ("lab_creatinine_mgdl", "CREATININE"),
            ("lab_urea_mgdl", "UREA"),
            ("lab_platelets", "PLATELETS"),
            ("lab_tlc", "TLC"),
            ("lab_bnp_pgml", "BNP"),
            ("lab_ef_pct", "EF"),
        ]:
            val = health_profile.get(src_k)
            if val is not None and val != "":
                merged[dst_k] = val

        conds = health_profile.get("conditions") if isinstance(health_profile.get("conditions"), dict) else {}
        merged_conds = {**health_profile, **conds}
        for flag_k, col_k in [
            ("diag_hypertension", "HTN"),
            ("diag_diabetes", "DM"),
            ("diag_heart_disease", "CAD"),
            ("diag_stroke", "CVA INFRACT"),
            ("diag_ckd", "CKD"),
        ]:
            if flag_k in merged_conds and merged_conds[flag_k] is not None:
                merged[col_k] = 1.0 if bool(merged_conds[flag_k]) else 0.0

        smoking = str(health_profile.get("smoking_status") or "").lower()
        if smoking:
            merged["SMOKING "] = 1.0 if smoking == "current" else 0.0
        alcohol = str(health_profile.get("alcohol_use") or "").lower()
        if alcohol:
            merged["ALCOHOL"] = 1.0 if alcohol == "regular" else 0.0

    if live_encounters:
        latest_enc = live_encounters[-1]
        merged["D.O.A"] = latest_enc.get("admission_date") or today_str()
        for src_k, dst_k in [
            ("age", "AGE"),
            ("gender", "GENDER"),
            ("rural", "RURAL"),
            ("systolic_bp_mmhg", "systolic_bp_mmhg"),
            ("diastolic_bp_mmhg", "diastolic_bp_mmhg"),
            ("heart_rate_bpm", "heart_rate_bpm"),
            ("spo2_pct", "spo2_pct"),
        ]:
            val = latest_enc.get(src_k)
            if val is not None and val != "":
                merged[dst_k] = val
        raw_feats = latest_enc.get("raw_features") or {}
        if isinstance(raw_feats, dict) and isinstance(raw_feats.get("labs"), dict):
            for lk, lv in raw_feats["labs"].items():
                if lv is not None:
                    merged[LAB_CODE_ALIASES.get(str(lk).upper(), str(lk).upper())] = lv

    if stored_labs:
        for lab in stored_labs:
            code = str(lab.get("test_code") or lab.get("test_name") or "").strip().upper().replace(" ", "_")
            mapped = LAB_CODE_ALIASES.get(code, code)
            val = safe_float(lab.get("value_numeric"))
            if val is not None:
                merged[mapped] = val

    if overrides:
        for k, v in overrides.items():
            if v is not None and v != "":
                merged[k] = v

    return merged


def rescore_patient_and_latest_encounter(mrd_no: str) -> dict[str, Any]:
    """Re-run MOSAIC scoring + TRUST + XAI after labs/vitals/profile change."""
    mrd_clean = clean_mrd(mrd_no)
    parquet_hist = get_parquet_patient_rows(mrd_clean)
    live_encounters = state.list_encounters(mrd_clean)
    stored_labs = state.list_labs(mrd_clean)
    health_profile = state.get_health_profile(mrd_clean)
    user_record = state.find_user(mrd_clean)

    model_input = build_merged_model_input(
        mrd_clean,
        parquet_hist=parquet_hist,
        live_encounters=live_encounters,
        stored_labs=stored_labs,
        health_profile=health_profile,
        user_record=user_record,
    )
    scored = score_record_with_adt(
        model_input,
        parquet_hist=parquet_hist,
        live_encounters=live_encounters,
    )

    if live_encounters:
        latest = dict(live_encounters[-1])
        latest["risk_score"] = scored["risk_score"]
        latest["risk_category"] = scored["risk_category"]
        latest["trust_score"] = scored["confidence_score"]
        latest["trust_level"] = scored["trust"]["tier"]
        latest["age"] = safe_float(model_input.get("AGE"))
        latest["gender"] = str(model_input.get("GENDER") or latest.get("gender") or "")
        latest["rural"] = str(model_input.get("RURAL") or latest.get("rural") or "")
        latest["systolic_bp_mmhg"] = safe_float(model_input.get("systolic_bp_mmhg"))
        latest["diastolic_bp_mmhg"] = safe_float(model_input.get("diastolic_bp_mmhg"))
        latest["heart_rate_bpm"] = safe_float(model_input.get("heart_rate_bpm"))
        latest["spo2_pct"] = safe_float(model_input.get("spo2_pct"))
        state.upsert_encounter(latest)
    elif scored["risk_score"] is not None or any(
        safe_float(model_input.get(k)) is not None
        for k in ("systolic_bp_mmhg", "diastolic_bp_mmhg", "heart_rate_bpm", "spo2_pct")
    ):
        from backend.utils import now_iso

        enc_id = f"SNAP-{mrd_clean}-{today_str().replace('-', '')}"
        state.upsert_encounter({
            "encounter_id": enc_id,
            "mrd_no": mrd_clean,
            "admission_date": today_str(),
            "outcome": "ACTIVE",
            "age": safe_float(model_input.get("AGE")),
            "gender": str(model_input.get("GENDER") or ""),
            "rural": str(model_input.get("RURAL") or ""),
            "systolic_bp_mmhg": safe_float(model_input.get("systolic_bp_mmhg")),
            "diastolic_bp_mmhg": safe_float(model_input.get("diastolic_bp_mmhg")),
            "heart_rate_bpm": safe_float(model_input.get("heart_rate_bpm")),
            "spo2_pct": safe_float(model_input.get("spo2_pct")),
            "risk_score": scored["risk_score"],
            "risk_category": scored["risk_category"],
            "trust_score": scored["confidence_score"],
            "trust_level": scored["trust"]["tier"],
            "raw_features": {},
            "created_at": now_iso(),
        })

    return scored


def get_roster_rows(
    search: str | None = None,
    risk_filter: str | None = None,
    priority_filter: str | None = None,
) -> list[dict[str, Any]]:
    """Build unified patient roster: Parquet (minus deleted) + Supabase patients + live encounters."""
    deleted = state.get_deleted_mrd_set()
    term = (search or "").strip().lower()

    raw_cat = (risk_filter or "").strip().lower()
    target_cat = None
    if raw_cat in {"high", "high risk"}:
        target_cat = "High"
    elif raw_cat in {"medium", "medium risk", "moderate", "moderate risk"}:
        target_cat = "Medium"
    elif raw_cat in {"low", "low risk"}:
        target_cat = "Low"
    elif raw_cat in {"unavailable", "n/a", "none"}:
        target_cat = "Unavailable"

    raw_prio = (priority_filter or "").strip().lower()
    prio_map = {
        "urgent clinical review": "Urgent clinical review",
        "urgent": "Urgent clinical review",
        "critical": "Urgent clinical review",
        "priority review": "Priority review",
        "high": "Priority review",
        "follow-up recommended": "Follow-up recommended",
        "follow up recommended": "Follow-up recommended",
        "medium": "Follow-up recommended",
        "routine review": "Routine review",
        "routine": "Routine review",
        "standard": "Routine review",
        "low": "Routine review",
    }
    target_prio = prio_map.get(raw_prio)

    # Index live encounters by MRD so updated scores & visit counts reflect immediately!
    all_live_encs = state.list_encounters()
    enc_by_mrd: dict[str, list[dict[str, Any]]] = {}
    for enc in all_live_encs:
        m = clean_mrd(enc.get("mrd_no"))
        if m and m not in deleted:
            enc_by_mrd.setdefault(m, []).append(enc)

    # Index registered patient users by MRD (so custom full names show for Parquet patients too)
    supabase_patients = [
        u for u in state.list_users(role="patient")
        if u.get("is_active", True) and clean_mrd(u.get("mrd_no")) not in deleted
    ]
    user_by_mrd: dict[str, dict[str, Any]] = {}
    for u in supabase_patients:
        m = clean_mrd(u.get("mrd_no") or u.get("user_id"))
        if m:
            user_by_mrd[m] = u

    parquet_rows: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    df = state.active_df()
    if not df.empty:
        ordered = df.copy()
        if "_adm_dt" in ordered.columns:
            ordered = ordered.sort_values("_adm_dt", ascending=True)
        group_col = state._parquet_key_col(ordered)
        if group_col:
            visit_counts = ordered.groupby(group_col).size().to_dict()
            latest_df = ordered.groupby(group_col, as_index=False, sort=False).last()
        else:
            latest_df = ordered
            visit_counts = {}

        if "risk_score" in latest_df.columns:
            latest_df = latest_df.copy()
            latest_df["risk_score"] = pd.to_numeric(latest_df["risk_score"], errors="coerce")
            latest_df = latest_df.sort_values("risk_score", ascending=False, na_position="last")

        for _, r in latest_df.iterrows():
            mrd_code = clean_mrd(
                r.get("_patient_key")
                or r.get("MRD No.")
                or r.get("mrd_no")
                or r.get("patient_id")
                or r.get("encounter_id")
                or r.get("row_id")
                or ""
            )
            if not mrd_code or mrd_code in deleted or mrd_code in seen_ids:
                continue
            seen_ids.add(mrd_code)

            live_list = enc_by_mrd.get(mrd_code, [])
            u_rec = user_by_mrd.get(mrd_code)
            latest_live = live_list[-1] if live_list else None

            pq_score = safe_float(r.get("risk_score"))
            if pq_score is None:
                prob_raw = safe_float(r.get("risk_probability") if "risk_probability" in r.index else r.get("risk_prob"))
                if prob_raw is not None:
                    pq_score = round(prob_raw * 100.0 if prob_raw <= 1.0 else prob_raw, 1)
            elif pq_score is not None:
                pq_score = round(pq_score, 1)

            pq_trust = safe_float(r.get("trust_score")) or 0.0
            pq_last_dt = (
                r["_adm_dt"].strftime("%Y-%m-%d")
                if "_adm_dt" in r.index and pd.notna(r["_adm_dt"])
                else None
            )

            live_score = safe_float(latest_live.get("risk_score")) if latest_live else None
            live_trust = safe_float(latest_live.get("trust_score")) if latest_live else None
            live_dt = str(latest_live.get("admission_date") or "").strip()[:10] if latest_live else ""

            if live_score is not None:
                score_val: float | None = round(live_score, 1)
                cat = str(latest_live.get("risk_category") or risk_category(score_val)) if latest_live else risk_category(score_val)
            else:
                score_val = pq_score
                raw_pq_cat = str(r.get("risk_category") or "").strip()
                cat = raw_pq_cat if (score_val is not None and raw_pq_cat in {"High", "Medium", "Low"}) else risk_category(score_val)

            trust_val = live_trust if (live_trust is not None and live_trust > 0) else pq_trust
            last_dt = live_dt or pq_last_dt

            prio_val = priority_label(score_val, r.get("triage_rank"))
            full_name = str(u_rec.get("full_name")) if (u_rec and u_rec.get("full_name")) else f"MRD {mrd_code}"
            email_str = str(u_rec.get("email") or "") if u_rec else ""

            if term and term not in mrd_code.lower() and term not in full_name.lower() and term not in email_str.lower():
                continue
            if target_cat and cat != target_cat:
                continue
            if target_prio and prio_val.lower() != target_prio.lower():
                continue

            grp_val = r[group_col] if group_col else None
            base_visits = int(visit_counts.get(grp_val, 1)) if grp_val is not None else 1
            total_visits = base_visits + len(live_list)
            sex_col = "GENDER" if "GENDER" in r.index else ("sex" if "sex" in r.index else None)
            res_col = "RURAL" if "RURAL" in r.index else ("residence_type" if "residence_type" in r.index else None)

            pq_age = safe_int(r["AGE"]) if "AGE" in r.index and pd.notna(r["AGE"]) else None
            merged_age = safe_int((latest_live or {}).get("age")) or safe_int((u_rec or {}).get("age")) or pq_age

            pq_sex = sex_label(r[sex_col]) if (sex_col and pd.notna(r[sex_col])) else None
            live_sex = sex_label(latest_live["gender"]) if (latest_live and latest_live.get("gender")) else None
            usr_sex = sex_label(u_rec["sex"]) if (u_rec and u_rec.get("sex")) else None
            merged_sex = live_sex or usr_sex or pq_sex or "N/A"

            pq_res = residence_label(r[res_col]) if (res_col and pd.notna(r[res_col])) else None
            live_res = residence_label(latest_live["rural"]) if (latest_live and latest_live.get("rural")) else None
            usr_res = residence_label(u_rec["residence_type"]) if (u_rec and u_rec.get("residence_type")) else None
            merged_res = live_res or usr_res or pq_res or "N/A"

            row_dict = r.to_dict()
            assessment_type = _classify_assessment_type(row_dict)
            has_supabase_overlay = bool(u_rec or live_list)

            parquet_rows.append({
                "patient_id": mrd_code,
                "user_id": u_rec.get("user_id") if u_rec else f"pat-{mrd_code}",
                "patient_code": f"MRD {mrd_code} ({total_visits} {'visit' if total_visits == 1 else 'visits'})",
                "full_name": full_name,
                "age": merged_age,
                "sex": merged_sex,
                "residence_type": merged_res,
                "assessment_type": assessment_type,
                "risk_score": score_val,
                "risk_category": cat,
                "prediction_target": "Latest Encounter Risk (MOSAIC ADT & Clinical History)",
                "priority_status": prio_val,
                "completeness_score": round(float(trust_val), 1),
                "last_updated": last_dt,
                "data_source": "live",
                "record_source": "merged" if has_supabase_overlay else "parquet",
            })

    # Add newly created Supabase / live patients not in Parquet
    extra_rows: list[dict[str, Any]] = []
    extra_mrds = list(user_by_mrd.keys()) + [m for m in enc_by_mrd.keys() if m not in user_by_mrd]
    for mrd_code in extra_mrds:
        if not mrd_code or mrd_code in seen_ids or mrd_code in deleted:
            continue
        seen_ids.add(mrd_code)
        u_rec = user_by_mrd.get(mrd_code) or {}
        live_list = enc_by_mrd.get(mrd_code, [])
        latest_live = live_list[-1] if live_list else {}
        live_score = safe_float(latest_live.get("risk_score"))
        score_val = round(live_score, 1) if live_score is not None else None
        cat = str(latest_live.get("risk_category") or risk_category(score_val)) if score_val is not None else "Unavailable"
        prio_val = priority_label(score_val)
        full_name = str(u_rec.get("full_name") or f"MRD {mrd_code}")
        email_str = str(u_rec.get("email") or "")

        if term and term not in mrd_code.lower() and term not in full_name.lower() and term not in email_str.lower():
            continue
        if target_cat and cat != target_cat:
            continue
        if target_prio and prio_val.lower() != target_prio.lower():
            continue

        trust_val = safe_float(latest_live.get("trust_score")) or 0.0
        assess_type = _classify_assessment_type(latest_live) if latest_live else "Cardiac / Other"
        extra_rows.append({
            "patient_id": mrd_code,
            "user_id": u_rec.get("user_id") or f"pat-{mrd_code}",
            "patient_code": f"MRD {mrd_code} ({len(live_list)} {'visit' if len(live_list) == 1 else 'visits'})",
            "full_name": full_name,
            "age": safe_int(u_rec.get("age") or latest_live.get("age")),
            "sex": sex_label(u_rec.get("sex") or latest_live.get("gender")) if (u_rec.get("sex") or latest_live.get("gender")) else "N/A",
            "residence_type": residence_label(u_rec.get("residence_type") or latest_live.get("rural")) if (u_rec.get("residence_type") or latest_live.get("rural")) else "N/A",
            "assessment_type": assess_type,
            "risk_score": score_val,
            "risk_category": cat,
            "prediction_target": "MOSAIC Live Profile" if score_val is not None else "Add Encounter & Labs to Score",
            "priority_status": prio_val,
            "completeness_score": round(float(trust_val), 1),
            "last_updated": str(latest_live.get("admission_date") or u_rec.get("created_at") or "")[:10] or None,
            "data_source": "live",
            "record_source": "supabase",
        })

    return extra_rows + parquet_rows


def build_doctor_overview(range_days: int | None = None) -> dict[str, Any]:
    """Compute live overview counts, donut chart, and assessments-by-type bar chart dynamically."""
    roster = get_roster_rows()
    high = sum(1 for r in roster if r.get("risk_category") == "High")
    medium = sum(1 for r in roster if r.get("risk_category") == "Medium")
    low = sum(1 for r in roster if r.get("risk_category") == "Low")
    unavailable = sum(1 for r in roster if r.get("risk_category") not in {"High", "Medium", "Low"})

    # Filter chart cohort by date range only when requested (keeps summary cards reflecting full active cohort)
    chart_roster = roster
    if range_days and range_days > 0:
        cutoff = (pd.Timestamp.utcnow().tz_localize(None) - pd.Timedelta(days=range_days)).strftime("%Y-%m-%d")
        windowed = [r for r in roster if r.get("last_updated") and str(r["last_updated"])[:10] >= cutoff]
        if windowed:
            chart_roster = windowed

    # Compute dynamic "Patient Assessments by Type"
    buckets: dict[str, dict[str, Any]] = {
        "Glycemic": {"label": "Glycemic", "count": 0, "high": 0},
        "Blood Pressure": {"label": "Blood Pressure", "count": 0, "high": 0},
        "Spirometry": {"label": "Spirometry", "count": 0, "high": 0},
        "Cardiac / Heart": {"label": "Cardiac / Heart", "count": 0, "high": 0},
        "Renal / Labs": {"label": "Renal / Labs", "count": 0, "high": 0},
        "Cardiac / Other": {"label": "Cardiac / Other", "count": 0, "high": 0},
    }
    for r in chart_roster:
        b = str(r.get("assessment_type") or "Cardiac / Other")
        if b not in buckets:
            buckets[b] = {"label": b, "count": 0, "high": 0}
        buckets[b]["count"] += 1
        if r.get("risk_category") == "High":
            buckets[b]["high"] += 1

    assessments_by_type = [v for v in buckets.values() if v["count"] > 0]
    if not assessments_by_type:
        assessments_by_type = [
            {"label": "Glycemic", "count": 0, "high": 0},
            {"label": "Blood Pressure", "count": 0, "high": 0},
            {"label": "Spirometry", "count": 0, "high": 0},
            {"label": "Cardiac / Heart", "count": 0, "high": 0},
        ]

    # Sort priority patients by highest risk score first
    scored = [r for r in roster if r.get("risk_score") is not None]
    scored.sort(key=lambda r: float(r["risk_score"] or 0), reverse=True)
    priority_patients = [
        {
            "patient_id": r["patient_id"],
            "patient_code": r["patient_id"],
            "full_name": r["full_name"],
            "age": r["age"],
            "assessment_type": r["assessment_type"],
            "risk_score": r["risk_score"],
            "risk_category": r["risk_category"],
            "priority_status": r["priority_status"],
            "last_visit": r["last_updated"],
        }
        for r in scored[:10]
    ]

    parquet_only = sum(1 for r in roster if r.get("record_source") == "parquet")
    merged_count = sum(1 for r in roster if r.get("record_source") == "merged")
    live_only_count = sum(1 for r in roster if r.get("record_source") == "supabase")
    active_df = state.active_df()

    return {
        "summary_cards": {
            "total_patients": len(roster),
            "high_risk": high,
            "medium_risk": medium,
            "low_risk": low,
            "unavailable": unavailable,
        },
        "risk_distribution": [
            {"name": "High Risk", "value": high, "color": "#DC2626"},
            {"name": "Medium Risk", "value": medium, "color": "#D97706"},
            {"name": "Low Risk", "value": low, "color": "#059669"},
        ],
        "assessments_by_type": assessments_by_type,
        "priority_patients": priority_patients,
        "deleted_count": len(state.get_deleted_mrd_set()),
        "cohort_sources": {
            "parquet_loaded": state.parquet_loaded,
            "parquet_rows": int(state.parquet_rows),
            "parquet_active_rows": int(len(active_df)),
            "parquet_patients": parquet_only + merged_count,
            "merged_patients": merged_count,
            "live_only_patients": live_only_count,
            "total_merged_patients": len(roster),
            "parquet_error": state.parquet_error,
            "model_loaded": state.model_loaded,
            "model_error": state.model_error,
        },
    }


def _sanitize_json(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: _sanitize_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_sanitize_json(v) for v in obj]
    if isinstance(obj, float):
        return None if (math.isnan(obj) or math.isinf(obj)) else obj
    if hasattr(obj, "item"):
        val = obj.item()
        if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
            return None
        return val
    if obj is pd.NA or obj is pd.NaT:
        return None
    return obj


def build_patient_detail(patient_id: str) -> dict[str, Any]:
    """Build complete unified patient workspace merging Parquet + Supabase + all 5 solution modules."""
    raw_id = (patient_id or "").strip()
    clean_id = clean_mrd(raw_id)

    if state.is_patient_deleted(clean_id):
        raise HTTPException(status_code=404, detail="Patient record has been deleted or archived.")

    matched = get_parquet_patient_rows(clean_id)
    user_rec = state.find_user(raw_id) or state.find_user(clean_id)
    live_encounters = state.list_encounters(clean_id)
    stored_labs = state.list_labs(clean_id)
    health_profile = state.get_health_profile(clean_id)
    care_plans = state.list_care_plans(clean_id)
    medications = state.list_medications(clean_id)
    override = state.get_latest_triage_override(clean_id)
    stored_docs = state.list_documents(clean_id)

    if matched.empty and user_rec is None and not live_encounters and not stored_labs:
        raise HTTPException(status_code=404, detail="Patient record not found")

    mrd_val = clean_mrd((user_rec or {}).get("mrd_no") or clean_id)
    full_name = str((user_rec or {}).get("full_name") or f"MRD {mrd_val}")

    # Combine Parquet + Live Encounters chronologically for TRACE
    admission_history: list[dict[str, Any]] = []
    vitals_history: list[dict[str, Any]] = []
    risk_trends: list[dict[str, Any]] = []
    prev_score: float | None = None
    parquet_alert_text: str | None = None
    parquet_support_text: str | None = None
    triage_rank = None

    visit_num = 0
    if not matched.empty:
        for _, pr in matched.iterrows():
            visit_num += 1
            dt_str = (
                pr["_adm_dt"].strftime("%Y-%m-%d")
                if "_adm_dt" in pr.index and pd.notna(pr["_adm_dt"])
                else today_str()
            )
            dis_str = (
                pr["_dis_dt"].strftime("%Y-%m-%d")
                if "_dis_dt" in pr.index and pd.notna(pr["_dis_dt"])
                else "Active / N/A"
            )
            p_score = round(float(pr["risk_score"]), 1) if "risk_score" in pr.index and pd.notna(pr.get("risk_score")) else None
            enc_id = str(pr.get("encounter_id", f"HDHI-{visit_num}"))
            outcome_val = str(pr.get("OUTCOME", "UNKNOWN"))

            admission_history.append({
                "visit_number": visit_num,
                "encounter_id": enc_id,
                "admission_date": dt_str,
                "discharge_date": dis_str,
                "outcome": outcome_val,
                "risk_score": p_score,
                "source": "HDHI Parquet",
            })
            vitals_history.append({
                "recorded_at": dt_str,
                "systolic_bp_mmhg": safe_float(pr.get("systolic_bp_mmhg")),
                "diastolic_bp_mmhg": safe_float(pr.get("diastolic_bp_mmhg")),
                "heart_rate_bpm": safe_float(pr.get("heart_rate_bpm")),
                "spo2_pct": safe_float(pr.get("spo2_pct")),
                "blood_glucose_mgdl": safe_float(pr.get("GLUCOSE")),
                "provenance": "HDHI Encounter",
            })
            if p_score is not None:
                delta = round(p_score - prev_score, 1) if prev_score is not None else None
                risk_trends.append({
                    "model_name": state.model_metadata.get("model_name", "MOSAIC_XGBoost_Regularized_ADT"),
                    "trend_status": f"Visit {visit_num} (HDHI)",
                    "delta_score": delta,
                    "risk_score": p_score,
                    "summary": f"Visit {visit_num} ({dt_str} -> {dis_str}): {p_score}/100",
                    "recorded_at": dt_str,
                })
                prev_score = p_score

        last_pq = matched.iloc[-1]
        parquet_alert_text = str(last_pq.get("shadow_alerts", ""))
        parquet_support_text = str(last_pq.get("carebridge_support", ""))
        triage_rank = safe_int(last_pq.get("triage_rank"))

    for enc in live_encounters:
        visit_num += 1
        dt_str = str(enc.get("admission_date") or today_str())[:10]
        dis_str = str(enc.get("discharge_date") or "Active / N/A")
        p_score = round(float(enc["risk_score"]), 1) if enc.get("risk_score") is not None else None
        enc_id = str(enc.get("encounter_id") or f"ENC-{visit_num}")
        admission_history.append({
            "visit_number": visit_num,
            "encounter_id": enc_id,
            "admission_date": dt_str,
            "discharge_date": dis_str,
            "outcome": str(enc.get("outcome") or "ACTIVE"),
            "risk_score": p_score,
            "source": "Live Encounter",
        })
        vitals_history.append({
            "recorded_at": dt_str,
            "systolic_bp_mmhg": safe_float(enc.get("systolic_bp_mmhg")),
            "diastolic_bp_mmhg": safe_float(enc.get("diastolic_bp_mmhg")),
            "heart_rate_bpm": safe_float(enc.get("heart_rate_bpm")),
            "spo2_pct": safe_float(enc.get("spo2_pct")),
            "blood_glucose_mgdl": None,
            "provenance": "Live Encounter",
        })
        if p_score is not None:
            delta = round(p_score - prev_score, 1) if prev_score is not None else None
            risk_trends.append({
                "model_name": state.model_metadata.get("model_name", "MOSAIC_XGBoost_Regularized_ADT"),
                "trend_status": f"Visit {visit_num} (Live)",
                "delta_score": delta,
                "risk_score": p_score,
                "summary": f"Visit {visit_num} ({dt_str} -> {dis_str}): {p_score}/100",
                "recorded_at": dt_str,
            })
            prev_score = p_score

    # Add health profile vitals point if patient entered newer vitals
    if any(health_profile.get(k) is not None for k in ("systolic_bp_mmhg", "diastolic_bp_mmhg", "heart_rate_bpm", "weight_kg", "height_cm")):
        h_cm = safe_float(health_profile.get("height_cm"))
        w_kg = safe_float(health_profile.get("weight_kg"))
        bmi = round(w_kg / ((h_cm / 100.0) ** 2), 1) if (h_cm and w_kg and h_cm > 0) else None
        vitals_history.append({
            "recorded_at": str(health_profile.get("updated_at") or today_str())[:10],
            "systolic_bp_mmhg": safe_float(health_profile.get("systolic_bp_mmhg")),
            "diastolic_bp_mmhg": safe_float(health_profile.get("diastolic_bp_mmhg")),
            "heart_rate_bpm": safe_float(health_profile.get("heart_rate_bpm")),
            "weight_kg": w_kg,
            "bmi": bmi,
            "blood_glucose_mgdl": safe_float(health_profile.get("lab_glucose_mgdl")),
            "provenance": "Health Profile / Verified Vitals",
        })

    # Merge labs (Parquet + Supabase/live labs)
    labs: list[dict[str, Any]] = []
    if not matched.empty:
        r_pq = matched.iloc[-1]
        pq_enc_id = str(r_pq.get("encounter_id", mrd_val))
        pq_dt = r_pq["_adm_dt"].strftime("%Y-%m-%d") if "_adm_dt" in r_pq.index and pd.notna(r_pq["_adm_dt"]) else today_str()
        for col, label, unit, ref in STANDARD_LAB_SPECS:
            if col in r_pq.index and pd.notna(r_pq[col]):
                labs.append({
                    "id": f"{pq_enc_id}-{col}",
                    "test_name": label,
                    "value_numeric": round(float(r_pq[col]), 2),
                    "unit": unit,
                    "reference_range": ref,
                    "measured_at": pq_dt,
                    "provenance": "HDHI Lab",
                })
    for idx, sb_lab in enumerate(stored_labs, start=1):
        val_num = safe_float(sb_lab.get("value_numeric"))
        if val_num is None:
            continue
        labs.append({
            "id": str(sb_lab.get("id") or f"{mrd_val}-lab-{idx}"),
            "test_name": str(sb_lab.get("test_name") or sb_lab.get("test_code") or "Lab"),
            "value_numeric": round(val_num, 2),
            "unit": str(sb_lab.get("unit") or ""),
            "reference_range": "",
            "measured_at": str(sb_lab.get("measured_at") or today_str())[:10],
            "provenance": str(sb_lab.get("provenance") or "Supabase Live Lab"),
        })

    # Build merged model input & score live so risk, TRUST, XAI are always fresh and consistent
    merged_input = build_merged_model_input(
        mrd_val,
        parquet_hist=matched,
        live_encounters=live_encounters,
        stored_labs=stored_labs,
        health_profile=health_profile,
        user_record=user_rec,
    )
    has_live_edits = bool(live_encounters or stored_labs or health_profile)
    latest_enc_id = (
        admission_history[-1]["encounter_id"] if admission_history else f"LIVE-{mrd_val}"
    )
    latest_adm_date = (
        admission_history[-1]["admission_date"] if admission_history else today_str()
    )
    latest_dis_date = (
        admission_history[-1]["discharge_date"] if admission_history else None
    )
    latest_outcome = (
        admission_history[-1]["outcome"] if admission_history else "ACTIVE"
    )

    if state.model_loaded and (has_live_edits or matched.empty):
        scored = score_record_with_adt(merged_input, parquet_hist=matched, live_encounters=live_encounters)
        score_val = scored["risk_score"]
        trust = scored["trust"]
        top_factors = scored["top_factors"]
        exp_type = scored["explanation_type"]
        exp_note = scored["explanation_note"]
        adt_features = scored["adt_features"]
    elif not matched.empty:
        r_pq = matched.iloc[-1]
        pq_score = round(float(r_pq["risk_score"]), 1) if "risk_score" in r_pq.index and pd.notna(r_pq.get("risk_score")) else None
        if state.model_loaded:
            scored = score_record_with_adt(merged_input, parquet_hist=matched, live_encounters=live_encounters)
            score_val = pq_score if pq_score is not None else scored["risk_score"]
            trust = scored["trust"]
            top_factors = scored["top_factors"]
            exp_type = scored["explanation_type"]
            exp_note = scored["explanation_note"]
            adt_features = scored["adt_features"]
        else:
            score_val = pq_score
            trust = compute_trust_assessment(merged_input, model_used=bool(score_val is not None), source_label="HDHI Dataset")
            pq_trust = safe_float(r_pq.get("trust_score"))
            if pq_trust is not None:
                trust["dataset_trust_score"] = round(pq_trust, 1)
            top_factors = []
            exp_type = "unavailable"
            exp_note = "Model pipeline not loaded on server; showing precomputed Parquet risk score."
            adt_features = compute_adt_features(mrd_val, latest_adm_date, matched, live_encounters)
    else:
        stored_live_score = safe_float(live_encounters[-1].get("risk_score")) if live_encounters else None
        score_val = round(stored_live_score, 1) if stored_live_score is not None else None
        trust = compute_trust_assessment(merged_input, model_used=bool(score_val is not None), source_label="Live Record")
        top_factors = []
        exp_type = "unavailable"
        exp_note = (
            "Model pipeline not loaded on server; showing last saved live encounter score."
            if score_val is not None
            else "Add vitals/labs and ensure MOSAIC model pipeline is loaded to compute risk."
        )
        adt_features = compute_adt_features(mrd_val, latest_adm_date, matched, live_encounters)

    # Full solution modules: SHADOW, TRIAGE, CAREBRIDGE, TRACE
    alerts = compute_shadow_alerts(
        mrd_no=mrd_val,
        latest_enc_id=latest_enc_id,
        score_val=score_val,
        record=merged_input,
        trust=trust,
        parquet_alert_text=parquet_alert_text,
        recorded_at=latest_adm_date,
    )
    triage = compute_triage(
        mrd_no=mrd_val,
        score_val=score_val,
        adt_features=adt_features,
        alerts=alerts,
        trust=trust,
        override=override,
    )
    care_support = compute_carebridge_recommendations(
        record=merged_input,
        health_profile=health_profile,
        score_val=score_val,
        parquet_support_text=parquet_support_text,
    )

    # TRACE summary
    if len(risk_trends) >= 2:
        diff = round(float(risk_trends[-1]["risk_score"]) - float(risk_trends[0]["risk_score"]), 1)
        trace_direction = "Worsening" if diff > 3 else ("Improving" if diff < -3 else "Stable")
    elif len(risk_trends) == 1:
        diff = None
        trace_direction = "Single Encounter"
    else:
        diff = None
        trace_direction = "No History"

    # Build documents list (Parquet history ref + uploaded medical reports)
    documents: list[dict[str, Any]] = []
    for d in stored_docs:
        documents.append({
            "id": str(d.get("id")),
            "file_name": str(d.get("file_name")),
            "document_type": str(d.get("document_type") or "report"),
            "extracted_confirmed": bool(d.get("extracted_confirmed", False)),
            "shared_with_doctor_id": d.get("shared_with_doctor_id"),
            "uploaded_at": str(d.get("uploaded_at") or today_str()),
            "storage_provider": d.get("storage_provider") or "local_disk",
        })
    if not matched.empty:
        documents.append({
            "id": f"doc-hdhi-{mrd_val}",
            "file_name": f"HDHI_MRD_{mrd_val}_History.parquet",
            "document_type": "EHR Encounter Record",
            "extracted_confirmed": True,
            "shared_with_doctor_id": None,
            "uploaded_at": latest_adm_date,
            "storage_provider": "parquet_dataset",
        })

    # Demographics resolved cleanly
    age_val = safe_int(merged_input.get("AGE"))
    s_label = sex_label(merged_input.get("GENDER")) if merged_input.get("GENDER") is not None else "Unknown"
    r_label = residence_label(merged_input.get("RURAL")) if merged_input.get("RURAL") is not None else "Unknown"
    latest_vital = vitals_history[-1] if vitals_history else {}

    profile_data = {
        "age": age_val,
        "sex": s_label,
        "residence_type": r_label,
        "mrd_no": mrd_val,
        "latest_encounter_id": latest_enc_id,
        "total_visits": len(admission_history),
        "admission_date": latest_adm_date,
        "discharge_date": latest_dis_date,
        "outcome": latest_outcome,
        "systolic_bp_mmhg": latest_vital.get("systolic_bp_mmhg"),
        "diastolic_bp_mmhg": latest_vital.get("diastolic_bp_mmhg"),
        "heart_rate_bpm": latest_vital.get("heart_rate_bpm"),
        "spo2_pct": latest_vital.get("spo2_pct"),
        "weight_kg": safe_float(health_profile.get("weight_kg")),
        "height_cm": safe_float(health_profile.get("height_cm")),
        "bmi": latest_vital.get("bmi"),
        "previous_admissions": adt_features.get("previous_admissions", 0),
        "previous_completed_encounters": adt_features.get("previous_completed_encounters", 0),
        "previous_total_stay_days": adt_features.get("previous_total_stay_days", 0.0),
        "days_since_previous_discharge": adt_features.get("days_since_previous_discharge"),
        "admissions_last_30_days": adt_features.get("admissions_last_30_days", 0),
        "admissions_last_90_days": adt_features.get("admissions_last_90_days", 0),
        "trust_score": trust["confidence_score"],
        "trust_level": trust["tier"],
        "triage_rank": triage_rank,
        "smoking_status": health_profile.get("smoking_status"),
        "alcohol_use": health_profile.get("alcohol_use"),
        "physically_active_weekly": health_profile.get("physically_active_weekly"),
        "sleep_trouble_score": health_profile.get("sleep_trouble_score"),
        "education_level": health_profile.get("education_level"),
        "mpce_quintile": health_profile.get("mpce_quintile"),
        "currently_working": health_profile.get("currently_working"),
        "solid_cooking_fuel": health_profile.get("solid_cooking_fuel"),
        "has_health_insurance": health_profile.get("has_health_insurance"),
        "barrier_cost": health_profile.get("barrier_cost"),
        "barrier_transport": health_profile.get("barrier_transport"),
        "barrier_facility_access": health_profile.get("barrier_facility_access"),
        "admission_history": admission_history,
    }

    risk_assessments: list[dict[str, Any]] = []
    if score_val is not None:
        risk_assessments.append({
            "id": f"pred-{mrd_val}-{latest_enc_id}",
            "model_name": state.model_metadata.get("model_name", "MOSAIC_XGBoost_Regularized_ADT"),
            "model_version": "1.0.0",
            "prediction_target": "Latest Encounter Risk (MOSAIC ADT & Clinical History)",
            "prediction_timeframe": f"Latest Encounter ({latest_enc_id})",
            "risk_score": score_val,
            "risk_category": risk_category(score_val),
            "confidence_score": trust["confidence_score"],
            "assessed_at": latest_adm_date,
            "limitations": [
                "Supports clinician judgment; not a standalone diagnosis.",
                exp_note,
            ],
            "top_factors": top_factors,
            "explanation_type": exp_type,
            "explanation_note": exp_note,
            "disclaimer": "For clinical decision support only.",
        })

    return _sanitize_json({
        "patient": {
            "patient_id": mrd_val,
            "user_id": (user_rec or {}).get("user_id") or f"pat-{mrd_val}",
            "patient_code": mrd_val,
            "full_name": full_name,
            "email": (user_rec or {}).get("email"),
            "age": age_val,
            "sex": s_label,
            "residence_type": r_label,
        },
        "digital_twin": {
            "profile_data": profile_data,
            "provenance_map": {
                k: ("HDHI Dataset" if not matched.empty else "Live / Supabase")
                for k in profile_data
            },
            "completeness_score": trust["completeness_pct"],
        },
        "data_quality": trust,
        "vitals_history": vitals_history,
        "labs": labs,
        "risk_assessments": risk_assessments,
        "risk_trends": risk_trends,
        "trace": {
            "direction": trace_direction,
            "delta_total": diff,
            "total_encounters": len(admission_history),
            "timeline": risk_trends,
        },
        "alerts": alerts,
        "shadow": {
            "total_alerts": len(alerts),
            "unacknowledged_count": sum(1 for a in alerts if not a.get("is_acknowledged")),
            "alerts": alerts,
        },
        "triage": triage,
        "care_plans": care_plans,
        "documents": documents,
        "care_support": care_support,
        "carebridge": {
            "recommendations": care_support,
        },
        "medications": medications,
    })
def build_patient_bundle(target_mrd: str) -> dict[str, Any]:
    detail = build_patient_detail(target_mrd)
    vitals_list = detail.get("vitals_history") or []
    latest_vital = vitals_list[-1] if vitals_list else {}
    pred_list = detail.get("risk_assessments") or []
    pred = pred_list[0] if pred_list else None
    top_factor_text = (
        ", ".join(f["label"] for f in (pred.get("top_factors") or [])[:3])
        if pred
        else ""
    )

    code_alias_map = {
        "Blood Glucose": "blood_glucose_mgdl",
        "GLUCOSE": "blood_glucose_mgdl",
        "HBA1C": "hba1c_pct",
        "Hemoglobin": "hemoglobin_gdl",
        "HB": "hemoglobin_gdl",
        "Serum Creatinine": "serum_creatinine_mgdl",
        "CREATININE": "serum_creatinine_mgdl",
    }
    normalized_labs = [
        {**item, "test_name": code_alias_map.get(item.get("test_name", ""), code_alias_map.get(str(item.get("test_name", "")).upper(), item.get("test_name", "")))}
        for item in detail.get("labs") or []
    ]

    # Next upcoming appointment
    appts = [
        a for a in state.list_appointments(mrd_no=target_mrd)
        if str(a.get("status", "")).lower() == "scheduled"
    ]
    next_appt = appts[0] if appts else None

    score_num = float(pred["risk_score"]) if pred and pred.get("risk_score") is not None else None
    return {
        "detail": detail,
        "dashboard": {
            "patient_name": detail["patient"]["full_name"],
            "mrd_no": target_mrd,
            "risk_assessment": (
                {
                    "id": pred["id"],
                    "risk_score": round(score_num, 1) if score_num is not None else 0.0,
                    "risk_category": pred["risk_category"],
                    "confidence_score": pred.get("confidence_score"),
                    "prediction_target": pred["prediction_target"],
                    "assessed_at": pred["assessed_at"],
                    "follow_up_message": (
                        f"Top drivers: {top_factor_text}"
                        if top_factor_text
                        else f"Priority: {detail['triage']['priority_level']}"
                    ),
                }
                if pred and score_num is not None
                else None
            ),
            "blood_pressure": {
                "systolic": latest_vital.get("systolic_bp_mmhg"),
                "diastolic": latest_vital.get("diastolic_bp_mmhg"),
                "unit": "mmHg",
            },
            "heart_rate": {
                "bpm": latest_vital.get("heart_rate_bpm"),
                "unit": "bpm",
            },
            "next_appointment": next_appt,
            "data_quality": detail.get("data_quality"),
            "triage": detail.get("triage"),
        },
        "timeline": {
            "vitals": vitals_list,
            "labs": normalized_labs,
            "risk_trends": detail.get("risk_trends") or [],
            "trace": detail.get("trace"),
        },
        "documents": detail.get("documents") or [],
        "risk_assessment_detail": {
            "available": pred is not None and score_num is not None,
            "message": "Complete your measurements in My Health to receive an assessment.",
            "assessments": (
                [
                    {
                        **pred,
                        "risk_score": round(score_num, 1) if score_num is not None else None,
                        "explanation_summary": (
                            f"Estimated {pred['risk_category'].lower()} risk ({round(score_num, 1)}/100) "
                            f"with {pred.get('confidence_score', 0)}% confidence."
                            + (f" Key factors: {top_factor_text}." if top_factor_text else "")
                        ),
                    }
                ]
                if pred
                else []
            ),
            "data_quality": detail.get("data_quality"),
            "trace": detail.get("trace"),
            "triage": detail.get("triage"),
            "alerts": detail.get("alerts") or [],
            "care_support": detail.get("care_support") or [],
        },
    }


