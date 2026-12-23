from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from backend.state import state
from backend.utils import (
    FIELD_ALIASES,
    clean_mrd,
    is_nan,
    parse_bool_flag,
    priority_label,
    risk_category,
    safe_float,
    safe_int,
    today_str,
)

# Optional SHAP import (native XGBoost pred_contribs works even without shap installed)
try:  # pragma: no cover
    import shap
except Exception:
    shap = None  # type: ignore

try:  # pragma: no cover
    import xgboost as xgb
except Exception:
    xgb = None  # type: ignore


TRUST_FEATURE_GROUPS: list[tuple[str, str, float, str]] = [
    # (column_key, human_label, weight, category)
    ("AGE", "Age", 8.0, "Demographics"),
    ("GENDER", "Sex / Gender", 5.0, "Demographics"),
    ("RURAL", "Residence Type (Urban/Rural)", 4.0, "Demographics"),
    ("systolic_bp_mmhg", "Systolic Blood Pressure", 7.0, "Vitals"),
    ("diastolic_bp_mmhg", "Diastolic Blood Pressure", 6.0, "Vitals"),
    ("heart_rate_bpm", "Heart Rate", 6.0, "Vitals"),
    ("spo2_pct", "SpO2 Oxygen Saturation", 5.0, "Vitals"),
    ("HB", "Hemoglobin (HB)", 6.0, "Labs"),
    ("TLC", "Total Leukocyte Count (TLC)", 4.0, "Labs"),
    ("PLATELETS", "Platelets", 4.0, "Labs"),
    ("GLUCOSE", "Blood Glucose", 7.0, "Labs"),
    ("UREA", "Blood Urea", 5.0, "Labs"),
    ("CREATININE", "Serum Creatinine", 7.0, "Labs"),
    ("BNP", "BNP (Cardiac Biomarker)", 6.0, "Labs"),
    ("EF", "Ejection Fraction (EF)", 6.0, "Labs"),
    ("DM", "Diabetes History", 3.0, "History"),
    ("HTN", "Hypertension History", 3.0, "History"),
    ("CAD", "Heart Disease / CAD History", 3.0, "History"),
    ("CKD", "Chronic Kidney Disease History", 3.0, "History"),
    ("previous_admissions", "Prior Admission Count (ADT)", 2.0, "Utilization"),
]


def _human_feature_label(raw_name: str) -> str:
    clean = raw_name.split("__")[-1].strip()
    label_map = {
        "AGE": "Age",
        "GENDER": "Sex / Gender",
        "RURAL": "Residence Type",
        "HB": "Hemoglobin",
        "TLC": "Total Leukocyte Count",
        "PLATELETS": "Platelets",
        "GLUCOSE": "Blood Glucose",
        "UREA": "Blood Urea",
        "CREATININE": "Serum Creatinine",
        "BNP": "BNP",
        "BNP_is_missing": "BNP Missing Indicator",
        "EF": "Ejection Fraction",
        "DM": "Diabetes Mellitus",
        "HTN": "Hypertension",
        "CAD": "Coronary Artery Disease",
        "CKD": "Chronic Kidney Disease",
        "HFREF": "Heart Failure (HFrEF)",
        "HFNEF": "Heart Failure (HFpEF)",
        "HEART FAILURE": "Heart Failure",
        "DURATION OF STAY": "Length of Stay",
        "duration of intensive unit stay": "ICU Stay Duration",
        "previous_admissions": "Previous Admissions",
        "previous_completed_encounters": "Prior Completed Visits",
        "days_since_previous_discharge": "Days Since Last Discharge",
        "admissions_last_30_days": "Admissions (Last 30d)",
        "admissions_last_90_days": "Admissions (Last 90d)",
        "previous_total_stay_days": "Prior Total Stay Days",
        "systolic_bp_mmhg": "Systolic BP",
        "diastolic_bp_mmhg": "Diastolic BP",
        "heart_rate_bpm": "Heart Rate",
        "spo2_pct": "SpO2",
        "medication_adherence_pct": "Medication Adherence %",
        "distance_to_care_km": "Distance to Care (km)",
        "SMOKING ": "Smoking",
        "SMOKING": "Smoking",
        "ALCOHOL": "Alcohol Use",
    }
    return label_map.get(clean, clean.replace("_", " ").strip().title())


def normalize_record_for_model(raw: dict[str, Any]) -> dict[str, Any]:
    cleaned: dict[str, Any] = {}
    numeric_cols = set(state.model_metadata.get("numeric_cols", []))

    for k, v in raw.items():
        if k is None:
            continue
        key = FIELD_ALIASES.get(k, FIELD_ALIASES.get(str(k).lower(), k))
        if key in numeric_cols:
            parsed = safe_float(v)
            cleaned[key] = parsed if parsed is not None else np.nan
        elif key == "RURAL" and isinstance(v, str):
            upper = v.strip().upper()
            cleaned[key] = "R" if upper.startswith("R") else ("U" if upper.startswith("U") else v)
        elif key == "GENDER" and isinstance(v, str):
            upper = v.strip().upper()
            cleaned[key] = "M" if upper.startswith("M") else ("F" if upper.startswith("F") else v)
        else:
            cleaned[key] = v

    # Derive BNP_is_missing flag consistently
    if "BNP_is_missing" in numeric_cols or "BNP" in cleaned:
        bnp_val = safe_float(cleaned.get("BNP"))
        cleaned["BNP_is_missing"] = 1.0 if bnp_val is None else 0.0

    # Derive DOA_year / DOA_month when admission date is present
    adm_dt = pd.to_datetime(cleaned.get("D.O.A") or cleaned.get("D.O.A_dt"), errors="coerce")
    if pd.notna(adm_dt):
        cleaned.setdefault("DOA_year", float(adm_dt.year))
        cleaned.setdefault("DOA_month", float(adm_dt.month))

    return cleaned


def compute_adt_features(
    mrd_no: str,
    adm_date_str: str | None = None,
    parquet_hist: pd.DataFrame | None = None,
    live_encounters: list[dict[str, Any]] | None = None,
    exclude_encounter_id: str | None = None,
) -> dict[str, Any]:
    """Compute prior-only ADT features combining Parquet history and Supabase live encounters."""
    adm_dt = pd.to_datetime(adm_date_str or today_str(), errors="coerce")
    if pd.isna(adm_dt):
        adm_dt = pd.Timestamp.utcnow().tz_localize(None)

    events: list[tuple[pd.Timestamp, pd.Timestamp | None, float]] = []

    if parquet_hist is not None and not parquet_hist.empty:
        for _, pr in parquet_hist.iterrows():
            enc_id = str(pr.get("encounter_id", ""))
            if exclude_encounter_id and enc_id == exclude_encounter_id:
                continue
            p_adm = pd.to_datetime(pr.get("_adm_dt") or pr.get("D.O.A"), errors="coerce")
            p_dis = pd.to_datetime(pr.get("_dis_dt") or pr.get("D.O.D"), errors="coerce")
            if pd.isna(p_adm):
                continue
            stay = safe_float(pr.get("_stay_days") or pr.get("DURATION OF STAY"))
            if stay is None and pd.notna(p_dis):
                stay = max(0.0, float((p_dis - p_adm).days))
            events.append((p_adm, p_dis if pd.notna(p_dis) else None, stay or 0.0))

    if live_encounters:
        for enc in live_encounters:
            enc_id = str(enc.get("encounter_id", ""))
            if exclude_encounter_id and enc_id == exclude_encounter_id:
                continue
            e_adm = pd.to_datetime(enc.get("admission_date"), errors="coerce")
            e_dis = pd.to_datetime(enc.get("discharge_date"), errors="coerce")
            if pd.isna(e_adm):
                continue
            stay = max(0.0, float((e_dis - e_adm).days)) if pd.notna(e_dis) else 0.0
            events.append((e_adm, e_dis if pd.notna(e_dis) else None, stay))

    prior_adm = [ev for ev in events if ev[0] < adm_dt]
    prior_comp = [ev for ev in events if ev[1] is not None and ev[1] < adm_dt]

    prev_total_stay = sum(ev[2] for ev in prior_comp)
    avg_prev_stay = (prev_total_stay / len(prior_comp)) if prior_comp else np.nan
    days_since_dis = (
        float((adm_dt - max(ev[1] for ev in prior_comp if ev[1] is not None)).days)
        if prior_comp
        else np.nan
    )
    adm_30 = sum(1 for ev in prior_adm if (adm_dt - ev[0]).days <= 30)
    adm_90 = sum(1 for ev in prior_adm if (adm_dt - ev[0]).days <= 90)

    return {
        "previous_admissions": int(len(prior_adm)),
        "previous_completed_encounters": int(len(prior_comp)),
        "previous_total_stay_days": float(prev_total_stay),
        "average_previous_stay_days": avg_prev_stay,
        "days_since_previous_discharge": days_since_dis,
        "admissions_last_30_days": int(adm_30),
        "admissions_last_90_days": int(adm_90),
        "first_recorded_encounter": int(len(prior_adm) == 0),
    }


def _explain_row(
    row_df: pd.DataFrame,
    feature_cols: list[str],
    raw_record: dict[str, Any],
) -> tuple[list[dict[str, Any]], str, str]:
    """Return (top_factors, explanation_type, explanation_note).

    Priority:
    1) Per-patient TreeSHAP via `shap.TreeExplainer` if installed.
    2) Per-patient exact TreeSHAP via XGBoost native `pred_contribs=True`.
    3) Clearly labeled global model `feature_importances_` (NOT mislabeled as directional!).
    """
    pipeline = state.mosaic_pipeline
    if pipeline is None:
        return [], "unavailable", "Model pipeline is not loaded."

    X_input = row_df[feature_cols]
    model_step = None
    prep_step = None
    if hasattr(pipeline, "named_steps"):
        model_step = pipeline.named_steps.get("model") or pipeline.named_steps.get("clf")
        prep_step = pipeline.named_steps.get("prep") or pipeline.named_steps.get("preprocessor")
    else:
        model_step = pipeline

    X_transformed = None
    feat_names: list[str] = list(feature_cols)
    if prep_step is not None:
        try:
            X_transformed = prep_step.transform(X_input)
            if hasattr(prep_step, "get_feature_names_out"):
                feat_names = [str(n) for n in prep_step.get_feature_names_out()]
        except Exception:
            X_transformed = None
    else:
        X_transformed = X_input.values

    # 1) Try SHAP library TreeExplainer
    if shap is not None and model_step is not None and X_transformed is not None:
        try:
            explainer = shap.TreeExplainer(model_step)
            sv = explainer.shap_values(X_transformed)
            if isinstance(sv, list):
                sv = sv[-1]
            row_sv = np.asarray(sv)[0]
            return _format_local_contribs(row_sv, feat_names, raw_record), "local_shap", (
                "Per-patient SHAP feature contributions showing exact risk-increasing (+) and risk-decreasing (-) effects."
            )
        except Exception:
            pass

    # 2) Try XGBoost native pred_contribs (exact TreeSHAP with zero extra packages!)
    if xgb is not None and model_step is not None and X_transformed is not None and hasattr(model_step, "get_booster"):
        try:
            booster = model_step.get_booster()
            # Pass dense float array if sparse matrix
            mat = X_transformed.toarray() if hasattr(X_transformed, "toarray") else np.asarray(X_transformed)
            dmat = xgb.DMatrix(mat, feature_names=feat_names if len(feat_names) == mat.shape[1] else None)
            contribs = booster.predict(dmat, pred_contribs=True)[0][:-1]  # drop bias term
            return _format_local_contribs(contribs, feat_names, raw_record), "local_shap", (
                "Per-patient XGBoost TreeSHAP contributions showing exact risk-increasing (+) and risk-decreasing (-) effects."
            )
        except Exception:
            pass

    # 3) Fallback: Global feature importance (explicitly labeled global!)
    if model_step is not None and hasattr(model_step, "feature_importances_"):
        try:
            importances = np.asarray(model_step.feature_importances_, dtype=float)
            names = feat_names if len(feat_names) == len(importances) else list(feature_cols)
            ranked_idx = np.argsort(importances)[::-1][:8]
            factors: list[dict[str, Any]] = []
            for idx in ranked_idx:
                imp = float(importances[idx])
                if imp <= 0:
                    continue
                fname = str(names[idx])
                raw_key = fname.split("__")[-1]
                val_str = _format_val_suffix(raw_record, raw_key)
                factors.append({
                    "feature": fname,
                    "label": f"{_human_feature_label(fname)}{val_str}",
                    "direction": "global_weight",
                    "shap_value": round(imp, 4),
                    "contribution": round(imp, 4),
                    "scope": "global_importance",
                })
            if factors:
                return factors, "global_importance", (
                    "Global model feature importance shown because per-patient SHAP was unavailable for this row."
                )
        except Exception:
            pass

    return [], "unavailable", "Feature explanations unavailable for this model pipeline."


def _format_val_suffix(raw_record: dict[str, Any], raw_key: str) -> str:
    for candidate in (raw_key, raw_key.strip()):
        if candidate in raw_record and raw_record[candidate] is not None and not is_nan(raw_record[candidate]):
            val = raw_record[candidate]
            if isinstance(val, (int, float, np.number)):
                return f" ({round(float(val), 2)})"
            text = str(val).strip()
            if text and text.lower() not in {"nan", "none"}:
                return f" ({text})"
    return ""


def _format_local_contribs(
    contribs: np.ndarray,
    feat_names: list[str],
    raw_record: dict[str, Any],
) -> list[dict[str, Any]]:
    # Aggregate one-hot encoded categorical columns back to base feature name
    agg: dict[str, float] = {}
    for idx, val in enumerate(contribs):
        c = float(val)
        if abs(c) < 1e-6:
            continue
        fname = feat_names[idx] if idx < len(feat_names) else f"feature_{idx}"
        base = fname.split("__")[-1]
        agg[base] = agg.get(base, 0.0) + c

    ranked = sorted(agg.items(), key=lambda kv: abs(kv[1]), reverse=True)[:8]
    factors = []
    for base, contrib in ranked:
        val_str = _format_val_suffix(raw_record, base)
        factors.append({
            "feature": base,
            "label": f"{_human_feature_label(base)}{val_str}",
            "direction": "increases_risk" if contrib >= 0 else "decreases_risk",
            "shap_value": round(contrib, 4),
            "contribution": round(contrib, 4),
            "scope": "local_shap",
        })
    return factors


def compute_trust_assessment(
    record: dict[str, Any],
    model_used: bool,
    source_label: str = "Live Record",
) -> dict[str, Any]:
    """TRUST: Compute completeness %, confidence score, review flags, and missing features."""
    norm = normalize_record_for_model(record)
    total_weight = sum(w for _, _, w, _ in TRUST_FEATURE_GROUPS)
    present_weight = 0.0
    missing_features: list[dict[str, Any]] = []
    missing_labels: list[str] = []

    for key, label, weight, cat in TRUST_FEATURE_GROUPS:
        val = norm.get(key)
        is_present = val is not None and not is_nan(val) and str(val).strip().lower() not in {"", "nan", "none", "unknown"}
        if is_present:
            present_weight += weight
        else:
            missing_features.append({
                "feature": key,
                "label": label,
                "category": cat,
                "impact_weight": weight,
            })
            missing_labels.append(label)

    missing_features.sort(key=lambda m: m["impact_weight"], reverse=True)
    completeness_pct = round((present_weight / total_weight) * 100, 1) if total_weight > 0 else 0.0

    # Confidence combines feature completeness with model readiness
    confidence = completeness_pct if model_used else round(completeness_pct * 0.5, 1)

    review_flags: list[str] = []
    issues: list[str] = []
    if not model_used:
        review_flags.append("MODEL_UNAVAILABLE")
        issues.append("MOSAIC ML pipeline is not loaded on the server; risk score unavailable.")
    if norm.get("BNP") is None or is_nan(norm.get("BNP")):
        review_flags.append("MISSING_BNP")
    if norm.get("EF") is None or is_nan(norm.get("EF")):
        review_flags.append("MISSING_EF")
    if norm.get("CREATININE") is None or is_nan(norm.get("CREATININE")):
        review_flags.append("MISSING_CREATININE")
    if completeness_pct < 50:
        review_flags.append("LOW_DATA_COMPLETENESS")
        issues.append(f"Only {completeness_pct}% of clinical features are recorded; clinician verification recommended.")
    elif completeness_pct < 75:
        review_flags.append("MODERATE_COMPLETENESS")

    if missing_labels:
        top_missing = ", ".join(missing_labels[:5])
        issues.append(f"Adding missing inputs would improve prediction confidence: {top_missing}.")

    # Flag physiologically extreme values
    glucose = safe_float(norm.get("GLUCOSE"))
    if glucose is not None and (glucose < 30 or glucose > 600):
        review_flags.append("EXTREME_GLUCOSE")
        issues.append(f"Unusual Blood Glucose value ({glucose} mg/dL); please verify measurement.")
    creat = safe_float(norm.get("CREATININE"))
    if creat is not None and creat > 15:
        review_flags.append("EXTREME_CREATININE")
        issues.append(f"Unusual Serum Creatinine value ({creat} mg/dL); please verify measurement.")

    if confidence >= 75:
        tier = "High"
    elif confidence >= 45:
        tier = "Medium"
    else:
        tier = "Low"

    return {
        "tier": tier,
        "completeness_pct": completeness_pct,
        "confidence_score": confidence,
        "review_required": confidence < 60 or any(f.startswith("EXTREME_") for f in review_flags),
        "review_flags": review_flags,
        "missing_features": missing_features,
        "missing_feature_names": missing_labels,
        "issues": issues,
        "source": source_label,
    }


def score_record_with_adt(
    rec: dict[str, Any],
    parquet_hist: pd.DataFrame | None = None,
    live_encounters: list[dict[str, Any]] | None = None,
    exclude_encounter_id: str | None = None,
) -> dict[str, Any]:
    """Run full MOSAIC scoring + TRUST + per-patient XAI for ANY patient (Parquet or new)."""
    norm = normalize_record_for_model(rec)
    mrd = clean_mrd(norm.get("MRD No."))

    adt = compute_adt_features(
        mrd_no=mrd,
        adm_date_str=str(norm.get("D.O.A") or today_str()),
        parquet_hist=parquet_hist,
        live_encounters=live_encounters,
        exclude_encounter_id=exclude_encounter_id,
    )
    for k, v in adt.items():
        norm[k] = v

    feature_cols = state.model_metadata.get("feature_cols")
    if not feature_cols and state.mosaic_pipeline is not None and hasattr(state.mosaic_pipeline, "feature_names_in_"):
        feature_cols = list(state.mosaic_pipeline.feature_names_in_)

    if state.mosaic_pipeline is None or not feature_cols:
        trust = compute_trust_assessment(norm, model_used=False)
        return {
            "risk_probability": None,
            "risk_score": None,
            "risk_category": "Unavailable",
            "confidence_score": trust["confidence_score"],
            "trust": trust,
            "top_factors": [],
            "explanation_type": "unavailable",
            "explanation_note": "MOSAIC model pipeline is not loaded.",
            "adt_features": adt,
        }

    row_df = pd.DataFrame([norm])
    for col in feature_cols:
        if col not in row_df.columns:
            row_df[col] = np.nan

    try:
        prob = float(state.mosaic_pipeline.predict_proba(row_df[feature_cols])[:, 1][0])
        score = round(prob * 100, 1)
        cat = risk_category(score)
        factors, exp_type, exp_note = _explain_row(row_df, feature_cols, norm)
        trust = compute_trust_assessment(norm, model_used=True)
        return {
            "risk_probability": round(prob, 4),
            "risk_score": score,
            "risk_category": cat,
            "confidence_score": trust["confidence_score"],
            "trust": trust,
            "top_factors": factors,
            "explanation_type": exp_type,
            "explanation_note": exp_note,
            "adt_features": adt,
        }
    except Exception as exc:
        print(f"MOSAIC scoring error for {mrd}: {exc}")
        trust = compute_trust_assessment(norm, model_used=False)
        trust["issues"].append(f"Scoring failed: {exc}")
        return {
            "risk_probability": None,
            "risk_score": None,
            "risk_category": "Unavailable",
            "confidence_score": trust["confidence_score"],
            "trust": trust,
            "top_factors": [],
            "explanation_type": "unavailable",
            "explanation_note": f"Scoring error: {exc}",
            "adt_features": adt,
        }


def compute_shadow_alerts(
    mrd_no: str,
    latest_enc_id: str,
    score_val: float | None,
    record: dict[str, Any],
    trust: dict[str, Any],
    parquet_alert_text: str | None = None,
    recorded_at: str | None = None,
) -> list[dict[str, Any]]:
    """SHADOW: Missing-info & clinical alert rule engine merged with Parquet alerts."""
    acked_ids = state.get_acknowledged_alert_ids()
    date_str = recorded_at or today_str()
    alerts: list[dict[str, Any]] = []
    seen_msgs: set[str] = set()

    def _add(rule_code: str, severity: str, message: str, idx: int | None = None) -> None:
        key = message.strip().lower()
        if not key or key in seen_msgs:
            return
        seen_msgs.add(key)
        aid = f"{latest_enc_id}-{rule_code.lower()}" if idx is None else f"{latest_enc_id}-alert-{idx}"
        alerts.append({
            "id": aid,
            "rule_code": rule_code,
            "severity": severity,
            "message": message,
            "is_acknowledged": aid in acked_ids,
            "created_at": date_str,
        })

    # Include original Parquet shadow_alerts when present
    if parquet_alert_text and parquet_alert_text.strip().lower() not in {"none", "nan", ""}:
        for i, msg in enumerate(parquet_alert_text.split(" | ")):
            if msg.strip():
                _add(f"SHADOW_{i + 1}", "high" if (score_val or 0) >= 65 else "medium", msg.strip(), idx=i)

    norm = normalize_record_for_model(record)
    if score_val is not None and score_val >= 80:
        _add("SHADOW_CRITICAL_RISK", "high", f"Critical MOSAIC risk score ({score_val}/100) requires urgent review.")
    elif score_val is not None and score_val >= 65:
        _add("SHADOW_HIGH_RISK", "high", f"Elevated MOSAIC risk score ({score_val}/100) flagged for priority follow-up.")

    sbp = safe_float(norm.get("systolic_bp_mmhg"))
    if sbp is not None and sbp >= 160:
        _add("SHADOW_HYPERTENSION", "high", f"High systolic blood pressure ({sbp} mmHg) detected.")
    spo2 = safe_float(norm.get("spo2_pct"))
    if spo2 is not None and spo2 < 92:
        _add("SHADOW_LOW_SPO2", "high", f"Low oxygen saturation (SpO2 {spo2}%) detected.")
    glucose = safe_float(norm.get("GLUCOSE"))
    if glucose is not None and glucose >= 250:
        _add("SHADOW_HYPERGLYCEMIA", "high", f"Severely elevated blood glucose ({glucose} mg/dL).")
    creat = safe_float(norm.get("CREATININE"))
    if creat is not None and creat >= 2.0:
        _add("SHADOW_RENAL_RISK", "high", f"Elevated serum creatinine ({creat} mg/dL); evaluate renal function.")
    hb = safe_float(norm.get("HB"))
    if hb is not None and hb < 9.0:
        _add("SHADOW_ANEMIA", "medium", f"Low hemoglobin ({hb} g/dL); monitor for anemia.")
    bnp = safe_float(norm.get("BNP"))
    if bnp is not None and bnp >= 400:
        _add("SHADOW_ELEVATED_BNP", "high", f"Elevated BNP ({bnp} pg/mL); cardiac strain risk.")
    adm_30 = safe_int(norm.get("admissions_last_30_days")) or 0
    if adm_30 >= 1:
        _add("SHADOW_READMISSION_30D", "high", f"Recent readmission alert: {adm_30} prior admission(s) within 30 days.")

    # Missing-information alerts from TRUST
    if trust.get("confidence_score", 100) < 55:
        missing_top = ", ".join((trust.get("missing_feature_names") or [])[:4])
        _add(
            "SHADOW_MISSING_INFO",
            "medium",
            f"Low prediction confidence ({trust['confidence_score']}%). Record: {missing_top or 'vitals & labs'}.",
        )
    elif "MISSING_BNP" in (trust.get("review_flags") or []):
        _add("SHADOW_MISSING_BNP", "low", "BNP cardiac biomarker not recorded; adding it improves cardiac risk confidence.")

    return alerts


def compute_triage(
    mrd_no: str,
    score_val: float | None,
    adt_features: dict[str, Any],
    alerts: list[dict[str, Any]],
    trust: dict[str, Any],
    override: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """TRIAGE: Priority ranking across risk score, critical alerts, ADT utilization & TRUST."""
    reasons: list[str] = []
    triage_points = 0.0

    if score_val is not None:
        triage_points += score_val * 0.65
        reasons.append(f"Latest MOSAIC risk score: {score_val}/100")
    else:
        reasons.append("Risk score unavailable — complete vitals and labs.")

    adm_30 = safe_int(adt_features.get("admissions_last_30_days")) or 0
    adm_90 = safe_int(adt_features.get("admissions_last_90_days")) or 0
    prev_adm = safe_int(adt_features.get("previous_admissions")) or 0
    if adm_30 > 0:
        triage_points += 18
        reasons.append(f"{adm_30} admission(s) in the last 30 days")
    elif adm_90 > 0:
        triage_points += 10
        reasons.append(f"{adm_90} admission(s) in the last 90 days")
    elif prev_adm > 0:
        triage_points += min(8, prev_adm * 2)
        reasons.append(f"{prev_adm} prior hospital admission(s)")

    high_alerts = sum(1 for a in alerts if a.get("severity") == "high" and not a.get("is_acknowledged"))
    if high_alerts > 0:
        triage_points += min(15, high_alerts * 5)
        reasons.append(f"{high_alerts} unacknowledged high-severity SHADOW alert(s)")

    if trust.get("review_required"):
        triage_points += 5
        reasons.append(f"TRUST flagged for review (confidence {trust.get('confidence_score', 0)}%)")

    triage_points = round(min(100.0, triage_points), 1)
    if triage_points >= 70 or (score_val is not None and score_val >= 80):
        system_suggested = "Urgent clinical review"
    elif triage_points >= 48 or (score_val is not None and score_val >= 65):
        system_suggested = "Priority review"
    elif triage_points >= 25 or (score_val is not None and score_val >= 30):
        system_suggested = "Follow-up recommended"
    else:
        system_suggested = "Routine review"

    effective_priority = override["priority_level"] if override and override.get("priority_level") else system_suggested
    return {
        "priority_level": effective_priority,
        "system_suggested": system_suggested,
        "triage_score": triage_points,
        "reasons": reasons,
        "override_reason": override.get("override_reason") if override else None,
        "overridden_at": override.get("created_at") if override else None,
    }


def compute_carebridge_recommendations(
    record: dict[str, Any],
    health_profile: dict[str, Any],
    score_val: float | None,
    parquet_support_text: str | None = None,
) -> list[dict[str, Any]]:
    """CAREBRIDGE: Actionable support using SDOH, income, travel, insurance, and lifestyle context."""
    recs: list[dict[str, Any]] = []
    seen: set[str] = set()

    def _add(barrier_type: str, title: str, details: str, verify: bool = False) -> None:
        key = title.strip().lower()
        if key in seen:
            return
        seen.add(key)
        recs.append({
            "barrier_type": barrier_type,
            "resource_title": title,
            "resource_details": details,
            "verification_required": verify,
        })

    if parquet_support_text and parquet_support_text.strip().lower() not in {"none", "nan", ""}:
        for tag in parquet_support_text.split(" | "):
            if tag.strip():
                _add("Clinical Program", tag.strip(), "Recommended from encounter risk profile.", False)

    residence = str(health_profile.get("residence_type") or record.get("RURAL") or "").lower()
    distance_km = safe_float(record.get("distance_to_care_km"))
    if residence.startswith("r") or health_profile.get("barrier_transport") or (distance_km is not None and distance_km > 25):
        _add(
            "Travel & Access",
            "Teleconsultation & Rural Care Navigation",
            "Schedule virtual follow-ups and connect with nearby PHC/ASHAs to reduce travel burden.",
            False,
        )

    mpce = safe_int(health_profile.get("mpce_quintile"))
    income_tier = str(record.get("income_tier") or "").lower()
    has_insurance = health_profile.get("has_health_insurance")
    if health_profile.get("barrier_cost") or (mpce is not None and mpce <= 2) or income_tier in {"low", "bpl"} or has_insurance is False:
        _add(
            "Financial / SDOH",
            "Ayushman Bharat / Subsidized Medication Support",
            "Screen eligibility for PM-JAY/state schemes and Jan Aushadhi generic prescriptions to lower out-of-pocket costs.",
            True,
        )

    if health_profile.get("barrier_facility_access"):
        _add(
            "Facility Access",
            "Community Health Worker Follow-up",
            "Arrange home BP/glucose checks through local community health clinics between hospital visits.",
            False,
        )

    if health_profile.get("solid_cooking_fuel"):
        _add(
            "Housing & Environment",
            "Indoor Air Quality & Clean Fuel Counseling",
            "Evaluate LPG/PMUY clean fuel options and ventilation support to reduce cardiopulmonary irritation.",
            False,
        )

    smoking = str(health_profile.get("smoking_status") or "").lower()
    if smoking == "current" or parse_bool_flag(record.get("SMOKING ")):
        _add(
            "Lifestyle",
            "Tobacco Cessation Program",
            "Offer structured smoking cessation counseling and nicotine-replacement guidance during discharge.",
            False,
        )

    alcohol = str(health_profile.get("alcohol_use") or "").lower()
    if alcohol == "regular" or parse_bool_flag(record.get("ALCOHOL")):
        _add(
            "Lifestyle",
            "Alcohol Reduction & Liver/Cardiac Counseling",
            "Provide brief intervention counseling to lower blood pressure and readmission risk.",
            False,
        )

    if health_profile.get("physically_active_weekly") is False:
        _add(
            "Lifestyle",
            "Guided Activity & Cardiac Rehab Plan",
            "Recommend clinician-cleared walking or cardiac rehabilitation exercises tailored to baseline capacity.",
            False,
        )

    adherence = safe_float(record.get("medication_adherence_pct"))
    if adherence is not None and adherence < 80:
        _add(
            "Adherence",
            "Medication Reminder & Caregiver Support",
            f"Recorded adherence is {round(adherence, 1)}%. Enable daily schedule tracking and simplify dosing if possible.",
            False,
        )

    if score_val is not None and score_val >= 65:
        _add(
            "Post-Discharge Care",
            "7-Day Early Post-Discharge Check-in",
            "High-risk score warrants proactive nurse/doctor phone follow-up within 7 days to prevent readmission.",
            True,
        )

    if not recs:
        _add(
            "Routine Care",
            "Standard Preventive Follow-up",
            "Maintain periodic vitals monitoring, balanced nutrition, and scheduled clinical check-ups.",
            False,
        )

    return recs
