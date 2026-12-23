from __future__ import annotations

import math
import re
from datetime import datetime, timezone
from typing import Any


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def is_nan(val: Any) -> bool:
    if val is None:
        return True
    try:
        return bool(isinstance(val, float) and math.isnan(val))
    except Exception:
        return False


def safe_float(val: Any) -> float | None:
    if val is None or is_nan(val):
        return None
    if isinstance(val, bool):
        return 1.0 if val else 0.0
    if isinstance(val, (int, float)):
        f = float(val)
        return None if (math.isnan(f) or math.isinf(f)) else f
    text = str(val).strip()
    if not text or text.lower() in {"na", "n/a", "null", "none", "nan", "-"}:
        return None
    match = re.search(r"-?\d+(\.\d+)?", text.replace(",", ""))
    if not match:
        return None
    f = float(match.group(0))
    return None if (math.isnan(f) or math.isinf(f)) else f


def safe_int(val: Any) -> int | None:
    f = safe_float(val)
    return int(round(f)) if f is not None else None


def clean_mrd(val: Any) -> str:
    if val is None:
        return ""
    cleaned = re.sub(
        r"^mrd\s*[:#-]?\s*", "", str(val).strip(), flags=re.IGNORECASE
    ).strip().upper()
    if cleaned.endswith(".0"):
        cleaned = cleaned[:-2]
    return cleaned


def risk_category(score: float | None) -> str:
    if score is None or is_nan(score):
        return "Unavailable"
    if score >= 65:
        return "High"
    if score >= 30:
        return "Medium"
    return "Low"


def priority_label(score: float | None, triage_rank: Any = None) -> str:
    if score is None or is_nan(score):
        return "Routine review"
    rank_val = safe_float(triage_rank)
    if score >= 80 or (rank_val is not None and rank_val <= 25):
        return "Urgent clinical review"
    if score >= 65:
        return "Priority review"
    if score >= 30:
        return "Follow-up recommended"
    return "Routine review"


def sex_label(raw_val: Any) -> str:
    if raw_val is None or is_nan(raw_val):
        return "Unknown"
    upper = str(raw_val).strip().upper()
    if upper in {"M", "MALE", "1"}:
        return "Male"
    if upper in {"F", "FEMALE", "0", "2"}:
        return "Female"
    return str(raw_val).strip() or "Unknown"


def residence_label(raw_val: Any) -> str:
    if raw_val is None or is_nan(raw_val):
        return "Unknown"
    upper = str(raw_val).strip().upper()
    if upper.startswith("R") or upper == "1":
        return "Rural"
    if upper.startswith("U") or upper == "0":
        return "Urban"
    return str(raw_val).strip() or "Unknown"


def parse_bool_flag(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    num = safe_float(val)
    if num is not None:
        return num > 0
    return str(val or "").strip().lower() in {"1", "true", "yes", "y", "present", "current"}


def sanitize_filename(name: str) -> str:
    base = re.sub(r"[^A-Za-z0-9._-]+", "_", name or "document.pdf").strip("._")
    return base or "document.pdf"


FIELD_ALIASES = {
    "age": "AGE",
    "sex": "GENDER",
    "gender": "GENDER",
    "residence_type": "RURAL",
    "lab_glucose_mgdl": "GLUCOSE",
    "blood_glucose_mgdl": "GLUCOSE",
    "glucose": "GLUCOSE",
    "creatinine": "CREATININE",
    "serum_creatinine": "CREATININE",
    "lab_creatinine_mgdl": "CREATININE",
    "hemoglobin": "HB",
    "lab_hemoglobin_gdl": "HB",
    "hb": "HB",
    "hgb": "HB",
    "platelets": "PLATELETS",
    "lab_platelets": "PLATELETS",
    "tlc": "TLC",
    "lab_tlc": "TLC",
    "urea": "UREA",
    "lab_urea_mgdl": "UREA",
    "bnp": "BNP",
    "lab_bnp_pgml": "BNP",
    "ef": "EF",
    "lab_ef_pct": "EF",
    "spo2": "spo2_pct",
    "heart_rate": "heart_rate_bpm",
    "systolic_bp": "systolic_bp_mmhg",
    "sbp_mmhg": "systolic_bp_mmhg",
    "diastolic_bp": "diastolic_bp_mmhg",
    "dbp_mmhg": "diastolic_bp_mmhg",
    "admission_date": "D.O.A",
    "mrd_no": "MRD No.",
    "diag_hypertension": "HTN",
    "diag_diabetes": "DM",
    "diag_heart_disease": "CAD",
    "diag_stroke": "CVA INFRACT",
    "diag_ckd": "CKD",
}

LAB_CODE_ALIASES = {
    "BLOOD_GLUCOSE": "GLUCOSE",
    "BLOOD_GLUCOSE_MGDL": "GLUCOSE",
    "LAB_GLUCOSE_MGDL": "GLUCOSE",
    "GLUCOSE": "GLUCOSE",
    "HEMOGLOBIN": "HB",
    "HEMOGLOBIN_GDL": "HB",
    "LAB_HEMOGLOBIN_GDL": "HB",
    "HGB": "HB",
    "HB": "HB",
    "SERUM_CREATININE": "CREATININE",
    "SERUM_CREATININE_MGDL": "CREATININE",
    "LAB_CREATININE_MGDL": "CREATININE",
    "CREATININE": "CREATININE",
    "BLOOD_UREA": "UREA",
    "LAB_UREA_MGDL": "UREA",
    "UREA": "UREA",
    "EJECTION_FRACTION": "EF",
    "LAB_EF_PCT": "EF",
    "LVEF": "EF",
    "EF": "EF",
    "TOTAL_LEUKOCYTE_COUNT": "TLC",
    "LAB_TLC": "TLC",
    "WBC": "TLC",
    "TLC": "TLC",
    "PLT": "PLATELETS",
    "LAB_PLATELETS": "PLATELETS",
    "PLATELETS": "PLATELETS",
    "BNP": "BNP",
    "LAB_BNP_PGML": "BNP",
    "HBA1C_PCT": "HBA1C",
    "HBA1C": "HBA1C",
    "CHOLESTEROL_TOTAL": "CHOLESTEROL_TOTAL",
    "FEV1_FVC_RATIO": "FEV1_FVC_RATIO",
}
