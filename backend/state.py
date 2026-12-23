from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

from backend.config import (
    ADMIN_BOOTSTRAP_EMAIL,
    ADMIN_BOOTSTRAP_NAME,
    ADMIN_BOOTSTRAP_PASSWORD,
    ALLOW_OFFLINE_SEED,
    AUTH_SECRET_IS_DEFAULT,
    METADATA_PATH,
    PIPELINE_CANDIDATES,
    PIPELINE_PATH,
    SCORED_PARQUET,
    SCORED_PARQUET_CANDIDATES,
    SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_STORAGE_BUCKET,
    SUPABASE_URL,
    UPLOAD_DIR,
)
from backend.security import hash_password
from backend.utils import clean_mrd, now_iso, safe_float

try:
    from supabase import Client, create_client
except Exception:  # pragma: no cover - optional in bare test env
    Client = Any  # type: ignore
    create_client = None  # type: ignore


def _normalize_user_row(row: dict[str, Any]) -> dict[str, Any]:
    email = str(row.get("email") or "").strip().lower()
    mrd_val = clean_mrd(row.get("mrd_no")) if row.get("mrd_no") else None
    role = str(row.get("role") or "patient").strip().lower()
    is_verified = bool(row.get("is_verified", True))
    v_status = row.get("verification_status")
    if not v_status:
        v_status = "verified" if is_verified else "pending"
    return {
        "user_id": str(row.get("id") or row.get("user_id") or f"usr-{uuid.uuid4().hex[:8]}"),
        "email": email,
        "username": str(row.get("username") or (email.split("@")[0] if email else (mrd_val or ""))),
        "full_name": str(row.get("full_name") or (f"MRD {mrd_val}" if mrd_val else email.split("@")[0].title())),
        "role": role,
        "mrd_no": mrd_val,
        "age": row.get("age"),
        "sex": row.get("sex"),
        "residence_type": row.get("residence_type"),
        "password_hash": row.get("password_hash"),
        "registration_number": row.get("registration_number"),
        "specialization": row.get("specialization"),
        "hospital_affiliation": row.get("hospital_affiliation"),
        "is_verified": is_verified,
        "verification_status": str(v_status).lower(),
        "is_active": bool(row.get("is_active", True)),
        "preferred_language": str(row.get("preferred_language") or "en"),
        "auth_provider": str(row.get("auth_provider") or "local"),
        "supabase_auth_id": row.get("supabase_auth_id"),
        "created_at": str(row.get("created_at") or now_iso()),
        "updated_at": str(row.get("updated_at") or now_iso()),
    }


class AppState:
    def __init__(self) -> None:
        self.df_records: pd.DataFrame = pd.DataFrame()
        self.mosaic_pipeline: Any = None
        self.model_metadata: dict[str, Any] = {}
        self.parquet_loaded: bool = False
        self.parquet_rows: int = 0
        self.parquet_unique_patients: int = 0
        self.parquet_path: str = str(SCORED_PARQUET)
        self.parquet_error: str | None = None
        self.model_loaded: bool = False
        self.model_path: str = str(PIPELINE_PATH)
        self.model_error: str | None = None
        self.load_warnings: list[str] = []

        self.supabase: Any = None
        self.supabase_connected: bool = False
        self.uploads_dir: Path = UPLOAD_DIR
        self.uploads_dir.mkdir(parents=True, exist_ok=True)

        # Offline / cache stores
        self.users_by_email: dict[str, dict[str, Any]] = {}
        self.deleted_mrds: dict[str, dict[str, Any]] = {}
        self.mem_encounters: list[dict[str, Any]] = []
        self.mem_labs: list[dict[str, Any]] = []
        self.mem_health_profiles: dict[str, dict[str, Any]] = {}
        self.mem_care_plans: list[dict[str, Any]] = []
        self.mem_medications: list[dict[str, Any]] = []
        self.mem_medication_logs: list[dict[str, Any]] = []
        self.mem_overrides: list[dict[str, Any]] = []
        self.mem_appointments: list[dict[str, Any]] = []
        self.mem_documents: list[dict[str, Any]] = []
        self.mem_consents: list[dict[str, Any]] = []
        self.mem_messages: list[dict[str, Any]] = []
        self.mem_notifications: list[dict[str, Any]] = []
        self.mem_audit_logs: list[dict[str, Any]] = []
        self.mem_models: list[dict[str, Any]] = []
        self.mem_drift_reports: list[dict[str, Any]] = []
        self.acknowledged_alerts: set[str] = set()

    @staticmethod
    def _normalize_parquet_dataframe(raw_df: pd.DataFrame) -> pd.DataFrame:
        """Normalize Parquet column aliases so patient keys, dates, and scores merge reliably."""
        df = raw_df.copy()

        # Normalize admission / discharge date columns
        if "_adm_dt" in df.columns:
            df["_adm_dt"] = pd.to_datetime(df["_adm_dt"], errors="coerce")
        else:
            for col in ("D.O.A", "D.O.A_dt", "admission_date", "recorded_at"):
                if col in df.columns:
                    df["_adm_dt"] = pd.to_datetime(df[col], errors="coerce")
                    break

        if "_dis_dt" in df.columns:
            df["_dis_dt"] = pd.to_datetime(df["_dis_dt"], errors="coerce")
        else:
            for col in ("D.O.D", "D.O.D_dt", "discharge_date"):
                if col in df.columns:
                    df["_dis_dt"] = pd.to_datetime(df[col], errors="coerce")
                    break

        # Ensure _patient_key and MRD No. exist from any common identifier column
        key_source = None
        for col in ("_patient_key", "MRD No.", "mrd_no", "MRD_NO", "MRD", "patient_id", "encounter_id", "row_id"):
            if col in df.columns:
                key_source = col
                break
        if key_source is not None:
            df["_patient_key"] = df[key_source].astype(str).map(clean_mrd)
            # Fall back row-by-row to encounter_id/row_id if MRD is blank
            blank_mask = df["_patient_key"] == ""
            if blank_mask.any():
                for fallback_col in ("encounter_id", "row_id", "patient_id"):
                    if fallback_col in df.columns:
                        df.loc[blank_mask, "_patient_key"] = df.loc[blank_mask, fallback_col].astype(str).map(clean_mrd)
                        blank_mask = df["_patient_key"] == ""
                        if not blank_mask.any():
                            break
            if "MRD No." not in df.columns:
                df["MRD No."] = df["_patient_key"]
        else:
            df["_patient_key"] = [f"PQ-{i + 1}" for i in range(len(df))]
            df["MRD No."] = df["_patient_key"]

        # Normalize numeric risk_score (or derive from probability column if needed)
        if "risk_score" in df.columns:
            df["risk_score"] = df["risk_score"].map(safe_float)
        else:
            for pcol in ("risk_probability", "risk_prob", "pred_proba", "probability", "score"):
                if pcol in df.columns:
                    series_num = df[pcol].map(safe_float)
                    non_null = series_num.dropna()
                    if not non_null.empty and float(non_null.max()) <= 1.0:
                        df["risk_score"] = (series_num * 100.0).round(1)
                    else:
                        df["risk_score"] = series_num.round(1)
                    break

        # Harmonize demographic aliases when canonical names are missing
        if "AGE" not in df.columns and "age" in df.columns:
            df["AGE"] = df["age"].map(safe_float)
        if "GENDER" not in df.columns:
            for col in ("gender", "sex"):
                if col in df.columns:
                    df["GENDER"] = df[col]
                    break
        if "RURAL" not in df.columns:
            for col in ("rural", "residence_type"):
                if col in df.columns:
                    df["RURAL"] = df[col]
                    break

        return df

    # ---------- Initialization ----------
    def init_supabase(self) -> None:
        self.supabase = None
        self.supabase_connected = False
        if SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY and create_client is not None:
            try:
                client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
                # Lightweight connectivity & schema probe so status never falsely reports connected
                client.table("app_users").select("email").limit(1).execute()
                self.supabase = client
                self.supabase_connected = True
            except Exception as exc:
                msg = f"Supabase connectivity/schema check failed (using offline fallback): {exc}"
                print(msg)
                self.load_warnings.append(msg)

    def load_assets(self) -> None:
        self.load_warnings = []
        self.parquet_loaded = False
        self.parquet_rows = 0
        self.parquet_unique_patients = 0
        self.parquet_path = str(SCORED_PARQUET)
        self.parquet_error = None
        self.model_loaded = False
        self.model_path = str(PIPELINE_PATH)
        self.model_error = None

        if AUTH_SECRET_IS_DEFAULT:
            self.load_warnings.append(
                "AUTH_SECRET_KEY is using the default dev secret. Set a strong random AUTH_SECRET_KEY in production."
            )
        self.init_supabase()
        self.uploads_dir.mkdir(parents=True, exist_ok=True)

        if METADATA_PATH.is_file():
            try:
                with open(METADATA_PATH, "r", encoding="utf-8") as f:
                    self.model_metadata = json.load(f)
            except Exception as exc:
                self.load_warnings.append(f"Failed loading metadata at {METADATA_PATH}: {exc}")

        if SCORED_PARQUET.is_file():
            try:
                raw_df = pd.read_parquet(SCORED_PARQUET)
                df = self._normalize_parquet_dataframe(raw_df)
                self.df_records = df
                self.parquet_loaded = True
                self.parquet_rows = int(len(df))
                self.parquet_unique_patients = int(df["_patient_key"].replace("", pd.NA).dropna().nunique())
            except Exception as exc:
                msg = f"Failed loading Parquet dataset at {SCORED_PARQUET}: {exc}"
                self.parquet_error = msg
                print(msg)
                self.load_warnings.append(msg)
        else:
            searched_txt = ", ".join(str(p) for p in SCORED_PARQUET_CANDIDATES[:6])
            msg = f"Scored Parquet dataset not found at {SCORED_PARQUET}. Searched: {searched_txt}"
            self.parquet_error = msg
            print(msg)
            self.load_warnings.append(msg)

        if PIPELINE_PATH.is_file():
            try:
                self.mosaic_pipeline = joblib.load(PIPELINE_PATH)
                self.model_loaded = True
            except Exception as exc:
                msg = f"Failed loading model pipeline at {PIPELINE_PATH}: {exc}"
                self.model_error = msg
                print(msg)
                self.load_warnings.append(msg)
        else:
            searched_txt = ", ".join(str(p) for p in PIPELINE_CANDIDATES[:6])
            msg = f"Model pipeline not found at {PIPELINE_PATH}. Searched: {searched_txt}"
            self.model_error = msg
            print(msg)
            self.load_warnings.append(msg)

        # Ensure default model registry entry reflects actual loaded model metadata
        self._init_default_model_registry()

        # Load Supabase state caches
        self._sync_deleted_mrds_from_supabase()
        self._sync_acknowledged_alerts_from_supabase()

        # Explicit bootstrap admin only (never silently seed hardcoded passwords in production)
        if ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD:
            existing = self.find_user(ADMIN_BOOTSTRAP_EMAIL)
            if existing is None:
                self.upsert_user({
                    "email": ADMIN_BOOTSTRAP_EMAIL,
                    "username": ADMIN_BOOTSTRAP_EMAIL.split("@")[0],
                    "full_name": ADMIN_BOOTSTRAP_NAME,
                    "role": "admin",
                    "password_hash": hash_password(ADMIN_BOOTSTRAP_PASSWORD),
                    "is_verified": True,
                    "verification_status": "verified",
                    "is_active": True,
                    "preferred_language": "en",
                    "auth_provider": "local",
                })
        elif ALLOW_OFFLINE_SEED and not self.supabase_connected and not self.users_by_email:
            self.load_warnings.append("ALLOW_OFFLINE_SEED=true: seeded local dev accounts (offline mode).")
            for u in [
                {
                    "user_id": "adm-local-001",
                    "email": "admin@medivance.ai",
                    "username": "admin",
                    "full_name": "System Admin",
                    "role": "admin",
                    "password_hash": hash_password("Admin@123"),
                    "is_verified": True,
                    "verification_status": "verified",
                    "is_active": True,
                },
                {
                    "user_id": "doc-local-001",
                    "email": "doctor@medivance.ai",
                    "username": "doctor",
                    "full_name": "Dr. Ananya Rao",
                    "role": "doctor",
                    "registration_number": "NMC-LOCAL-001",
                    "specialization": "Cardiology",
                    "hospital_affiliation": "MediVance Clinical Center",
                    "password_hash": hash_password("Doctor@123"),
                    "is_verified": True,
                    "verification_status": "verified",
                    "is_active": True,
                },
            ]:
                self.upsert_user(u)

    def _init_default_model_registry(self) -> None:
        model_name = self.model_metadata.get("model_name", "MOSAIC_XGBoost_Regularized_ADT")
        metrics = {
            "val_accuracy": self.model_metadata.get("val_accuracy"),
            "train_accuracy": self.model_metadata.get("train_accuracy"),
            "val_roc_auc": self.model_metadata.get("val_roc_auc"),
            "val_pr_auc": self.model_metadata.get("val_pr_auc"),
            "val_brier": self.model_metadata.get("val_brier"),
        }
        metrics = {k: v for k, v in metrics.items() if v is not None}
        default_entry = {
            "id": "mosaic-xgb-v1",
            "model_name": model_name,
            "version": "1.0.0",
            "stage": "Production" if self.model_loaded else "Unavailable",
            "metrics": metrics,
            "mlflow_run_id": "local-joblib-artifact",
            "updated_at": now_iso(),
        }
        if not self.mem_models:
            self.mem_models.append(default_entry)
        if self.supabase is not None:
            try:
                existing = self.supabase.table("model_registry").select("id").eq("id", default_entry["id"]).limit(1).execute()
                if not existing.data:
                    self.supabase.table("model_registry").insert(default_entry).execute()
            except Exception:
                pass

    def _sync_deleted_mrds_from_supabase(self) -> None:
        if self.supabase is None:
            return
        try:
            resp = self.supabase.table("deleted_patients").select("*").execute()
            for row in resp.data or []:
                mrd = clean_mrd(row.get("mrd_no"))
                if mrd:
                    self.deleted_mrds[mrd] = row
        except Exception as exc:
            self.load_warnings.append(f"Supabase deleted_patients load warning: {exc}")

    def _sync_acknowledged_alerts_from_supabase(self) -> None:
        if self.supabase is None:
            return
        try:
            resp = self.supabase.table("acknowledged_alerts").select("alert_id").execute()
            for item in resp.data or []:
                if item.get("alert_id"):
                    self.acknowledged_alerts.add(str(item["alert_id"]))
        except Exception as exc:
            self.load_warnings.append(f"Supabase acknowledged_alerts load warning: {exc}")

    # ---------- Parquet helpers ----------
    def _parquet_key_col(self, df: pd.DataFrame) -> str | None:
        for col in ("_patient_key", "MRD No.", "mrd_no", "MRD_NO", "patient_id", "encounter_id"):
            if col in df.columns:
                return col
        return None

    def active_df(self) -> pd.DataFrame:
        """Return Parquet DataFrame excluding all deleted MRDs."""
        if self.df_records.empty:
            return self.df_records
        deleted = self.get_deleted_mrd_set()
        if not deleted:
            return self.df_records
        key_col = self._parquet_key_col(self.df_records)
        if not key_col:
            return self.df_records
        mask = ~self.df_records[key_col].astype(str).map(clean_mrd).isin(deleted)
        return self.df_records[mask]

    def parquet_mrd_set(self, active_only: bool = True) -> set[str]:
        df = self.active_df() if active_only else self.df_records
        if df.empty:
            return set()
        key_col = self._parquet_key_col(df)
        if not key_col:
            return set()
        return {m for m in df[key_col].astype(str).map(clean_mrd).tolist() if m}

    def mrd_exists_in_parquet(self, identifier: str) -> str | None:
        clean = clean_mrd(identifier)
        if not clean or self.df_records.empty:
            return None
        key_col = self._parquet_key_col(self.df_records)
        if not key_col:
            return None
        series_clean = self.df_records[key_col].astype(str).map(clean_mrd)
        if (series_clean == clean).any():
            return clean
        return None

    # ---------- Deleted Patients ----------
    def get_deleted_mrd_set(self) -> set[str]:
        result = set(self.deleted_mrds.keys())
        if self.supabase is not None:
            try:
                resp = self.supabase.table("deleted_patients").select("*").execute()
                for row in resp.data or []:
                    mrd = clean_mrd(row.get("mrd_no"))
                    if mrd:
                        self.deleted_mrds[mrd] = row
                        result.add(mrd)
            except Exception:
                pass
        return result

    def list_deleted_patients(self) -> list[dict[str, Any]]:
        if self.supabase is not None:
            try:
                resp = self.supabase.table("deleted_patients").select("*").order("deleted_at", desc=True).execute()
                rows = list(resp.data or [])
                self.deleted_mrds = {clean_mrd(r.get("mrd_no")): r for r in rows if r.get("mrd_no")}
                return rows
            except Exception:
                pass
        return sorted(self.deleted_mrds.values(), key=lambda r: str(r.get("deleted_at", "")), reverse=True)

    def is_patient_deleted(self, mrd_no: str) -> bool:
        mrd = clean_mrd(mrd_no)
        if not mrd:
            return False
        if mrd in self.deleted_mrds:
            return True
        if self.supabase is not None:
            try:
                resp = self.supabase.table("deleted_patients").select("mrd_no").eq("mrd_no", mrd).limit(1).execute()
                if resp.data:
                    self.deleted_mrds[mrd] = {"mrd_no": mrd}
                    return True
            except Exception:
                pass
        return False

    def mark_patient_deleted(
        self, mrd_no: str, patient_name: str | None, deleted_by: str, reason: str | None = None
    ) -> dict[str, Any]:
        mrd = clean_mrd(mrd_no)
        entry = {
            "mrd_no": mrd,
            "patient_name": patient_name or f"MRD {mrd}",
            "deleted_by": deleted_by,
            "reason": reason or "Deleted by clinician/admin",
            "deleted_at": now_iso(),
            "metadata": {},
        }
        self.deleted_mrds[mrd] = entry
        if self.supabase is not None:
            try:
                self.supabase.table("deleted_patients").upsert(entry, on_conflict="mrd_no").execute()
            except Exception as exc:
                print(f"Supabase deleted_patients upsert warning: {exc}")
        return entry

    def restore_deleted_patient(self, mrd_no: str) -> bool:
        mrd = clean_mrd(mrd_no)
        existed = mrd in self.deleted_mrds
        self.deleted_mrds.pop(mrd, None)
        if self.supabase is not None:
            try:
                self.supabase.table("deleted_patients").delete().eq("mrd_no", mrd).execute()
                existed = True
            except Exception as exc:
                print(f"Supabase deleted_patients delete warning: {exc}")
        return existed

    # ---------- Users ----------
    def upsert_user_with_status(self, user: dict[str, Any]) -> tuple[dict[str, Any], str]:
        norm = _normalize_user_row(user)
        if not norm["email"]:
            if norm["mrd_no"]:
                norm["email"] = f"mrd.{norm['mrd_no'].lower()}@patients.medivance.local"
            else:
                norm["email"] = f"{norm['username'].lower()}@users.medivance.local"
        norm["updated_at"] = now_iso()

        db_row = {
            "email": norm["email"],
            "username": norm["username"],
            "full_name": norm["full_name"],
            "role": norm["role"],
            "mrd_no": norm["mrd_no"],
            "age": norm["age"],
            "sex": norm["sex"],
            "residence_type": norm["residence_type"],
            "password_hash": norm["password_hash"],
            "registration_number": norm["registration_number"],
            "specialization": norm["specialization"],
            "hospital_affiliation": norm["hospital_affiliation"],
            "is_verified": norm["is_verified"],
            "verification_status": norm["verification_status"],
            "is_active": norm["is_active"],
            "preferred_language": norm["preferred_language"],
            "auth_provider": norm["auth_provider"],
            "supabase_auth_id": norm["supabase_auth_id"],
            "updated_at": norm["updated_at"],
        }
        persisted_to = "memory"
        if self.supabase is not None:
            try:
                resp = self.supabase.table("app_users").upsert(db_row, on_conflict="email").execute()
                if resp.data:
                    norm = _normalize_user_row(resp.data[0])
                persisted_to = "supabase"
            except Exception as exc:
                # Retry with minimal legacy column set if migration hasn't added new columns yet
                try:
                    legacy_row = {
                        k: v
                        for k, v in db_row.items()
                        if k not in {"verification_status", "is_active", "auth_provider", "supabase_auth_id"}
                    }
                    resp = self.supabase.table("app_users").upsert(legacy_row, on_conflict="email").execute()
                    if resp.data:
                        norm = _normalize_user_row(resp.data[0])
                    persisted_to = "supabase"
                except Exception as exc2:
                    print(f"Supabase app_users upsert warning: {exc} | fallback: {exc2}")

        self.users_by_email[norm["email"]] = norm
        return norm, persisted_to

    def upsert_user(self, user: dict[str, Any]) -> dict[str, Any]:
        norm, _ = self.upsert_user_with_status(user)
        return norm

    def list_users(self, role: str | None = None) -> list[dict[str, Any]]:
        merged: dict[str, dict[str, Any]] = dict(self.users_by_email)
        if self.supabase is not None:
            try:
                q = self.supabase.table("app_users").select("*")
                if role:
                    q = q.eq("role", role.lower())
                resp = q.execute()
                for row in resp.data or []:
                    norm = _normalize_user_row(row)
                    if norm["email"]:
                        merged[norm["email"]] = norm
                        self.users_by_email[norm["email"]] = norm
            except Exception as exc:
                print(f"Supabase list_users warning: {exc}")
        users = list(merged.values())
        if role:
            users = [u for u in users if str(u.get("role", "")).lower() == role.lower()]
        return sorted(users, key=lambda u: str(u.get("created_at", "")), reverse=True)

    def find_user(self, identifier: str) -> dict[str, Any] | None:
        raw = (identifier or "").strip()
        if not raw:
            return None
        ident = raw.lower()
        mrd_cand = clean_mrd(raw)

        # Check Supabase first for authoritative state
        if self.supabase is not None:
            for col, target in [("email", ident), ("username", ident), ("mrd_no", mrd_cand), ("full_name", raw)]:
                if not target:
                    continue
                try:
                    if col in {"full_name", "mrd_no"}:
                        resp = self.supabase.table("app_users").select("*").ilike(col, target).limit(1).execute()
                    else:
                        resp = self.supabase.table("app_users").select("*").eq(col, target).limit(1).execute()
                    if resp.data:
                        norm = _normalize_user_row(resp.data[0])
                        self.users_by_email[norm["email"]] = norm
                        return norm
                except Exception:
                    continue

        # Fallback to memory cache
        for u in self.users_by_email.values():
            if (
                str(u.get("email", "")).lower() == ident
                or str(u.get("username", "")).lower() == ident
                or str(u.get("user_id", "")).lower() == ident
                or (u.get("mrd_no") and clean_mrd(u.get("mrd_no")) == mrd_cand)
                or str(u.get("full_name", "")).strip().lower() == ident
            ):
                return u
        return None

    def find_user_by_id(self, user_id: str) -> dict[str, Any] | None:
        uid = (user_id or "").strip()
        if not uid:
            return None
        for u in self.list_users():
            if str(u.get("user_id")) == uid or str(u.get("email")) == uid.lower():
                return u
        return None

    def update_user_fields(self, user_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        target = self.find_user_by_id(user_id)
        if not target:
            return None
        updated = {**target, **updates, "updated_at": now_iso()}
        return self.upsert_user(updated)

    def list_verified_doctors(self) -> list[dict[str, Any]]:
        docs = []
        for u in self.list_users(role="doctor"):
            if not u.get("is_active", True) or not u.get("is_verified", True):
                continue
            docs.append({
                "id": u["user_id"],
                "doctor_id": u["user_id"],
                "full_name": u["full_name"],
                "name": u["full_name"],
                "email": u["email"],
                "specialization": u.get("specialization") or "General Medicine",
                "hospital_affiliation": u.get("hospital_affiliation") or "MediVance Clinical Center",
                "registration_number": u.get("registration_number"),
                "is_verified": True,
            })
        return docs

    # ---------- Encounters ----------
    def list_encounters(self, mrd_no: str | None = None) -> list[dict[str, Any]]:
        mrd_clean = clean_mrd(mrd_no) if mrd_no else None
        rows: dict[str, dict[str, Any]] = {}
        for e in self.mem_encounters:
            if mrd_clean and clean_mrd(e.get("mrd_no")) != mrd_clean:
                continue
            rows[str(e.get("encounter_id"))] = e

        if self.supabase is not None:
            try:
                q = self.supabase.table("live_encounters").select("*")
                if mrd_clean:
                    q = q.eq("mrd_no", mrd_clean)
                resp = q.execute()
                for r in resp.data or []:
                    eid = str(r.get("encounter_id"))
                    rows[eid] = r
            except Exception as exc:
                print(f"Supabase live_encounters fetch warning: {exc}")

        out = list(rows.values())
        out.sort(key=lambda e: str(e.get("admission_date") or e.get("created_at") or ""))
        return out

    def upsert_encounter(self, row: dict[str, Any]) -> tuple[dict[str, Any], str]:
        row = {**row, "mrd_no": clean_mrd(row.get("mrd_no"))}
        eid = str(row.get("encounter_id"))
        self.mem_encounters = [e for e in self.mem_encounters if str(e.get("encounter_id")) != eid]
        self.mem_encounters.append(row)
        persisted_to = "memory"
        if self.supabase is not None:
            try:
                self.supabase.table("live_encounters").upsert(row, on_conflict="encounter_id").execute()
                persisted_to = "supabase"
            except Exception:
                try:
                    legacy = {
                        k: v
                        for k, v in row.items()
                        if k not in {"trust_score", "trust_level", "shadow_alerts", "carebridge_support", "created_at"}
                    }
                    self.supabase.table("live_encounters").upsert(legacy, on_conflict="encounter_id").execute()
                    persisted_to = "supabase"
                except Exception as exc:
                    print(f"Supabase encounter write warning: {exc}")
        return row, persisted_to

    # ---------- Labs ----------
    def list_labs(self, mrd_no: str) -> list[dict[str, Any]]:
        mrd_clean = clean_mrd(mrd_no)
        out: list[dict[str, Any]] = []
        seen: set[str] = set()
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("lab_results")
                    .select("*")
                    .eq("mrd_no", mrd_clean)
                    .order("measured_at", desc=False)
                    .execute()
                )
                for row in resp.data or []:
                    key = str(row.get("id") or f"{row.get('encounter_id')}-{row.get('test_code')}-{row.get('measured_at')}")
                    if key not in seen:
                        seen.add(key)
                        out.append(row)
            except Exception as exc:
                print(f"Supabase lab_results fetch warning: {exc}")
        for row in self.mem_labs:
            if clean_mrd(row.get("mrd_no")) != mrd_clean:
                continue
            key = str(row.get("id") or f"{row.get('encounter_id')}-{row.get('test_code')}-{row.get('measured_at')}")
            if key not in seen:
                seen.add(key)
                out.append(row)
        return out

    def insert_labs(self, labs: list[dict[str, Any]]) -> str:
        if not labs:
            return "memory"
        clean_rows = []
        for l in labs:
            r = {**l, "mrd_no": clean_mrd(l.get("mrd_no"))}
            r.setdefault("id", str(uuid.uuid4()))
            r.setdefault("measured_at", now_iso())
            clean_rows.append(r)
        self.mem_labs.extend(clean_rows)
        if self.supabase is not None:
            try:
                sb_rows = [{k: v for k, v in r.items() if k != "provenance"} for r in clean_rows]
                self.supabase.table("lab_results").insert(sb_rows).execute()
                return "supabase"
            except Exception:
                try:
                    self.supabase.table("lab_results").insert(clean_rows).execute()
                    return "supabase"
                except Exception as exc:
                    print(f"Supabase lab_results insert warning: {exc}")
        return "memory"

    # ---------- Health Profiles ----------
    def get_health_profile(self, mrd_no: str) -> dict[str, Any]:
        mrd_clean = clean_mrd(mrd_no)
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("patient_health_profiles")
                    .select("*")
                    .eq("mrd_no", mrd_clean)
                    .limit(1)
                    .execute()
                )
                if resp.data:
                    row = resp.data[0]
                    prof = row.get("profile_data") or {}
                    self.mem_health_profiles[mrd_clean] = prof
                    return prof
            except Exception:
                pass
        return dict(self.mem_health_profiles.get(mrd_clean, {}))

    def save_health_profile(
        self,
        mrd_no: str,
        profile_data: dict[str, Any],
        provenance_map: dict[str, str] | None = None,
        updated_by: str | None = None,
    ) -> str:
        mrd_clean = clean_mrd(mrd_no)
        current = self.get_health_profile(mrd_clean)
        merged = {**current, **profile_data}
        if isinstance(current.get("conditions"), dict) and isinstance(profile_data.get("conditions"), dict):
            merged["conditions"] = {**current["conditions"], **profile_data["conditions"]}
        self.mem_health_profiles[mrd_clean] = merged
        if self.supabase is not None:
            try:
                self.supabase.table("patient_health_profiles").upsert(
                    {
                        "mrd_no": mrd_clean,
                        "profile_data": merged,
                        "provenance_map": provenance_map or {},
                        "updated_by": updated_by,
                        "updated_at": now_iso(),
                    },
                    on_conflict="mrd_no",
                ).execute()
                return "supabase"
            except Exception as exc:
                print(f"Supabase patient_health_profiles upsert warning: {exc}")
        return "memory"

    # ---------- Care Plans ----------
    def list_care_plans(self, mrd_no: str) -> list[dict[str, Any]]:
        mrd_clean = clean_mrd(mrd_no)
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("care_plans")
                    .select("*")
                    .eq("patient_id", mrd_clean)
                    .order("created_at", desc=True)
                    .execute()
                )
                return list(resp.data or [])
            except Exception:
                pass
        return [c for c in reversed(self.mem_care_plans) if clean_mrd(c.get("patient_id")) == mrd_clean]

    def insert_care_plan(self, row: dict[str, Any]) -> tuple[dict[str, Any], str]:
        item = {
            "id": str(row.get("id") or uuid.uuid4()),
            "patient_id": clean_mrd(row.get("patient_id")),
            "clinical_notes": row["clinical_notes"],
            "follow_up_instructions": row.get("follow_up_instructions"),
            "requested_tests": row.get("requested_tests") or [],
            "created_by": row.get("created_by"),
            "created_at": now_iso(),
        }
        self.mem_care_plans.append(item)
        if self.supabase is not None:
            try:
                resp = self.supabase.table("care_plans").insert(item).execute()
                if resp.data:
                    return resp.data[0], "supabase"
                return item, "supabase"
            except Exception:
                try:
                    legacy = {
                        k: v for k, v in item.items() if k not in {"id", "created_by", "created_at"}
                    }
                    self.supabase.table("care_plans").insert(legacy).execute()
                    return item, "supabase"
                except Exception as exc:
                    print(f"Supabase care_plans insert warning: {exc}")
        return item, "memory"

    # ---------- Medications & Logs ----------
    def list_medications(self, mrd_no: str) -> list[dict[str, Any]]:
        mrd_clean = clean_mrd(mrd_no)
        meds: list[dict[str, Any]] = []
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("medications")
                    .select("*")
                    .eq("patient_id", mrd_clean)
                    .order("created_at", desc=True)
                    .execute()
                )
                meds = list(resp.data or [])
            except Exception:
                meds = [m for m in reversed(self.mem_medications) if clean_mrd(m.get("patient_id")) == mrd_clean]
        else:
            meds = [m for m in reversed(self.mem_medications) if clean_mrd(m.get("patient_id")) == mrd_clean]

        logs = self.list_medication_logs(mrd_clean)
        logs_by_med: dict[str, list[dict[str, Any]]] = {}
        for lg in logs:
            logs_by_med.setdefault(str(lg.get("medication_id")), []).append(lg)

        enriched = []
        for m in meds:
            mid = str(m.get("id") or "")
            enriched.append({**m, "id": mid, "recent_logs": logs_by_med.get(mid, [])})
        return enriched

    def insert_medication(self, row: dict[str, Any]) -> tuple[dict[str, Any], str]:
        item = {
            "id": str(row.get("id") or uuid.uuid4()),
            "patient_id": clean_mrd(row.get("patient_id")),
            "name": row["name"],
            "dosage": row["dosage"],
            "schedule_time": row["schedule_time"],
            "prescribed_by": row.get("prescribed_by"),
            "created_at": now_iso(),
        }
        self.mem_medications.append(item)
        if self.supabase is not None:
            try:
                resp = self.supabase.table("medications").insert(item).execute()
                if resp.data:
                    return resp.data[0], "supabase"
                return item, "supabase"
            except Exception:
                try:
                    legacy = {
                        k: v for k, v in item.items() if k not in {"id", "prescribed_by", "created_at"}
                    }
                    self.supabase.table("medications").insert(legacy).execute()
                    return item, "supabase"
                except Exception as exc:
                    print(f"Supabase medications insert warning: {exc}")
        return item, "memory"

    def list_medication_logs(self, mrd_no: str) -> list[dict[str, Any]]:
        mrd_clean = clean_mrd(mrd_no)
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("medication_logs")
                    .select("*")
                    .eq("mrd_no", mrd_clean)
                    .order("logged_at", desc=True)
                    .execute()
                )
                return list(resp.data or [])
            except Exception:
                pass
        return [l for l in reversed(self.mem_medication_logs) if clean_mrd(l.get("mrd_no")) == mrd_clean]

    def log_medication(self, medication_id: str, mrd_no: str, status: str) -> tuple[dict[str, Any], str]:
        item = {
            "id": str(uuid.uuid4()),
            "medication_id": str(medication_id),
            "mrd_no": clean_mrd(mrd_no),
            "status": status,
            "logged_at": now_iso(),
        }
        self.mem_medication_logs.append(item)
        if self.supabase is not None:
            try:
                self.supabase.table("medication_logs").insert(item).execute()
                return item, "supabase"
            except Exception as exc:
                print(f"Supabase medication_logs insert warning: {exc}")
        return item, "memory"

    # ---------- Triage Overrides ----------
    def get_latest_triage_override(self, mrd_no: str) -> dict[str, Any] | None:
        mrd_clean = clean_mrd(mrd_no)
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("triage_overrides")
                    .select("*")
                    .eq("patient_id", mrd_clean)
                    .order("created_at", desc=True)
                    .limit(1)
                    .execute()
                )
                if resp.data:
                    return resp.data[0]
            except Exception:
                pass
        matches = [o for o in reversed(self.mem_overrides) if clean_mrd(o.get("patient_id")) == mrd_clean]
        return matches[0] if matches else None

    def insert_triage_override(self, row: dict[str, Any]) -> tuple[dict[str, Any], str]:
        item = {
            "id": str(uuid.uuid4()),
            "patient_id": clean_mrd(row.get("patient_id")),
            "priority_level": row["priority_level"],
            "override_reason": row["override_reason"],
            "overridden_by": row.get("overridden_by"),
            "created_at": now_iso(),
        }
        self.mem_overrides.append(item)
        if self.supabase is not None:
            try:
                self.supabase.table("triage_overrides").insert(item).execute()
                return item, "supabase"
            except Exception:
                try:
                    legacy = {
                        k: v for k, v in item.items() if k not in {"id", "overridden_by", "created_at"}
                    }
                    self.supabase.table("triage_overrides").insert(legacy).execute()
                    return item, "supabase"
                except Exception as exc:
                    print(f"Supabase triage_overrides insert warning: {exc}")
        return item, "memory"

    # ---------- Appointments ----------
    def list_appointments(self, mrd_no: str | None = None, doctor_id: str | None = None) -> list[dict[str, Any]]:
        rows: dict[str, dict[str, Any]] = {str(a["id"]): a for a in self.mem_appointments}
        if self.supabase is not None:
            try:
                q = self.supabase.table("appointments").select("*")
                if mrd_no:
                    q = q.eq("mrd_no", clean_mrd(mrd_no))
                resp = q.execute()
                for r in resp.data or []:
                    rows[str(r["id"])] = r
            except Exception:
                pass
        out = list(rows.values())
        if mrd_no:
            out = [a for a in out if clean_mrd(a.get("mrd_no")) == clean_mrd(mrd_no)]
        if doctor_id:
            out = [a for a in out if str(a.get("doctor_id") or "") == str(doctor_id)]
        out.sort(key=lambda a: str(a.get("scheduled_at") or ""), reverse=False)
        return out

    def get_appointment(self, appt_id: str) -> dict[str, Any] | None:
        aid = str(appt_id or "").strip()
        if not aid:
            return None
        if self.supabase is not None:
            try:
                resp = self.supabase.table("appointments").select("*").eq("id", aid).limit(1).execute()
                if resp.data:
                    return resp.data[0]
            except Exception:
                pass
        return next((a for a in self.mem_appointments if str(a.get("id")) == aid), None)

    def create_appointment(self, appt: dict[str, Any]) -> tuple[dict[str, Any], str]:
        item = {
            **appt,
            "id": str(appt.get("id") or f"appt-{uuid.uuid4().hex[:8]}"),
            "mrd_no": clean_mrd(appt.get("mrd_no")),
            "status": str(appt.get("status") or "scheduled").lower(),
            "created_at": now_iso(),
            "updated_at": now_iso(),
        }
        self.mem_appointments.append(item)
        if self.supabase is not None:
            try:
                self.supabase.table("appointments").insert(item).execute()
                return item, "supabase"
            except Exception as exc:
                print(f"Supabase appointments insert warning: {exc}")
        return item, "memory"

    def update_appointment(self, appt_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        clean_updates = {k: v for k, v in updates.items() if v is not None}
        if "status" in clean_updates:
            clean_updates["status"] = str(clean_updates["status"]).lower()
        clean_updates["updated_at"] = now_iso()

        updated: dict[str, Any] | None = None
        for idx, a in enumerate(self.mem_appointments):
            if str(a.get("id")) == str(appt_id):
                self.mem_appointments[idx] = {**a, **clean_updates}
                updated = self.mem_appointments[idx]
                break

        if self.supabase is not None:
            try:
                resp = self.supabase.table("appointments").update(clean_updates).eq("id", appt_id).execute()
                if resp.data:
                    updated = resp.data[0]
            except Exception as exc:
                print(f"Supabase appointments update warning: {exc}")
        return updated

    # ---------- Medical Documents & Storage ----------
    def list_documents(self, mrd_no: str) -> list[dict[str, Any]]:
        mrd_clean = clean_mrd(mrd_no)
        rows: dict[str, dict[str, Any]] = {}
        for d in self.mem_documents:
            if clean_mrd(d.get("mrd_no")) == mrd_clean:
                rows[str(d["id"])] = d
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("medical_documents")
                    .select("*")
                    .eq("mrd_no", mrd_clean)
                    .order("uploaded_at", desc=True)
                    .execute()
                )
                for r in resp.data or []:
                    rows[str(r["id"])] = r
            except Exception:
                pass
        return sorted(rows.values(), key=lambda d: str(d.get("uploaded_at") or ""), reverse=True)

    def get_document(self, doc_id: str) -> dict[str, Any] | None:
        if self.supabase is not None:
            try:
                resp = self.supabase.table("medical_documents").select("*").eq("id", doc_id).limit(1).execute()
                if resp.data:
                    return resp.data[0]
            except Exception:
                pass
        return next((d for d in self.mem_documents if str(d.get("id")) == str(doc_id)), None)

    def save_document_file(
        self,
        doc_id: str,
        mrd_no: str,
        file_name: str,
        content: bytes,
        mime_type: str,
    ) -> tuple[str, str]:
        mrd_clean = clean_mrd(mrd_no)
        storage_path = f"{mrd_clean}/{doc_id}_{file_name}"
        if self.supabase is not None:
            try:
                self.supabase.storage.from_(SUPABASE_STORAGE_BUCKET).upload(
                    storage_path,
                    content,
                    file_options={"content-type": mime_type or "application/octet-stream", "upsert": "true"},
                )
                return storage_path, "supabase_storage"
            except Exception as exc:
                print(f"Supabase storage upload warning (falling back to local disk): {exc}")

        local_dir = self.uploads_dir / mrd_clean
        local_dir.mkdir(parents=True, exist_ok=True)
        local_path = local_dir / f"{doc_id}_{file_name}"
        local_path.write_bytes(content)
        return str(local_path), "local_disk"

    def read_document_file(self, doc: dict[str, Any]) -> bytes:
        provider = doc.get("storage_provider") or "local_disk"
        storage_path = str(doc.get("storage_path") or "")
        if provider == "supabase_storage" and self.supabase is not None:
            return self.supabase.storage.from_(SUPABASE_STORAGE_BUCKET).download(storage_path)
        p = Path(storage_path)
        if p.is_file():
            return p.read_bytes()
        raise FileNotFoundError(f"Stored document file not found: {storage_path}")

    def insert_document_metadata(self, doc: dict[str, Any]) -> tuple[dict[str, Any], str]:
        item = {**doc, "mrd_no": clean_mrd(doc.get("mrd_no")), "uploaded_at": doc.get("uploaded_at") or now_iso()}
        self.mem_documents.append(item)
        if self.supabase is not None:
            try:
                self.supabase.table("medical_documents").insert(item).execute()
                return item, "supabase"
            except Exception as exc:
                print(f"Supabase medical_documents insert warning: {exc}")
        return item, "memory"

    def update_document_metadata(self, doc_id: str, updates: dict[str, Any]) -> dict[str, Any] | None:
        updated: dict[str, Any] | None = None
        for idx, d in enumerate(self.mem_documents):
            if str(d.get("id")) == str(doc_id):
                self.mem_documents[idx] = {**d, **updates}
                updated = self.mem_documents[idx]
                break
        if self.supabase is not None:
            try:
                resp = self.supabase.table("medical_documents").update(updates).eq("id", doc_id).execute()
                if resp.data:
                    updated = resp.data[0]
            except Exception as exc:
                print(f"Supabase medical_documents update warning: {exc}")
        return updated

    # ---------- Consents ----------
    def list_consents(self, mrd_no: str) -> list[dict[str, Any]]:
        mrd_clean = clean_mrd(mrd_no)
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("patient_consents")
                    .select("*")
                    .eq("mrd_no", mrd_clean)
                    .order("recorded_at", desc=True)
                    .execute()
                )
                return list(resp.data or [])
            except Exception:
                pass
        return [c for c in reversed(self.mem_consents) if clean_mrd(c.get("mrd_no")) == mrd_clean]

    def insert_consent(self, mrd_no: str, consent_type: str, granted: bool) -> dict[str, Any]:
        item = {
            "id": str(uuid.uuid4()),
            "mrd_no": clean_mrd(mrd_no),
            "consent_type": consent_type,
            "granted": bool(granted),
            "recorded_at": now_iso(),
        }
        self.mem_consents.append(item)
        if self.supabase is not None:
            try:
                self.supabase.table("patient_consents").insert(item).execute()
            except Exception as exc:
                print(f"Supabase patient_consents insert warning: {exc}")
        return item

    # ---------- Messages & Notifications ----------
    def list_messages(self, user_id: str) -> list[dict[str, Any]]:
        uid = str(user_id)
        if self.supabase is not None:
            try:
                resp = self.supabase.table("messages").select("*").order("sent_at", desc=False).execute()
                return [
                    m for m in (resp.data or [])
                    if str(m.get("sender_user_id")) == uid or str(m.get("recipient_user_id")) == uid
                ]
            except Exception:
                pass
        return [
            m for m in self.mem_messages
            if str(m.get("sender_user_id")) == uid or str(m.get("recipient_user_id")) == uid
        ]

    def insert_message(self, sender_id: str, recipient_id: str, content: str) -> dict[str, Any]:
        item = {
            "id": str(uuid.uuid4()),
            "sender_user_id": str(sender_id),
            "recipient_user_id": str(recipient_id),
            "content": content,
            "sent_at": now_iso(),
        }
        self.mem_messages.append(item)
        if self.supabase is not None:
            try:
                self.supabase.table("messages").insert(item).execute()
            except Exception as exc:
                print(f"Supabase messages insert warning: {exc}")
        return item

    def list_notifications(self, user_id: str | None = None, mrd_no: str | None = None) -> list[dict[str, Any]]:
        if self.supabase is not None:
            try:
                resp = self.supabase.table("notifications").select("*").order("created_at", desc=True).limit(50).execute()
                rows = list(resp.data or [])
            except Exception:
                rows = list(reversed(self.mem_notifications))
        else:
            rows = list(reversed(self.mem_notifications))
        if user_id or mrd_no:
            return [
                n for n in rows
                if (user_id and str(n.get("user_id") or "") == str(user_id))
                or (mrd_no and clean_mrd(n.get("mrd_no")) == clean_mrd(mrd_no))
                or (not n.get("user_id") and not n.get("mrd_no"))
            ]
        return rows

    def mark_notification_read(self, notif_id: str) -> dict[str, Any] | None:
        updated = None
        for n in self.mem_notifications:
            if str(n.get("id")) == str(notif_id):
                n["is_read"] = True
                updated = n
        if self.supabase is not None:
            try:
                resp = self.supabase.table("notifications").update({"is_read": True}).eq("id", notif_id).execute()
                if resp.data:
                    updated = resp.data[0]
            except Exception:
                pass
        return updated

    # ---------- Alerts ----------
    def get_acknowledged_alert_ids(self) -> set[str]:
        acked = set(self.acknowledged_alerts)
        if self.supabase is not None:
            try:
                resp = self.supabase.table("acknowledged_alerts").select("alert_id").execute()
                for item in resp.data or []:
                    if item.get("alert_id"):
                        acked.add(str(item["alert_id"]))
            except Exception:
                pass
        return acked

    def acknowledge_alert(self, alert_id: str, acknowledged_by: str) -> None:
        aid = alert_id.strip()
        self.acknowledged_alerts.add(aid)
        if self.supabase is not None:
            try:
                self.supabase.table("acknowledged_alerts").upsert(
                    {"alert_id": aid, "acknowledged_by": acknowledged_by or "clinician"},
                    on_conflict="alert_id",
                ).execute()
            except Exception as exc:
                print(f"Supabase acknowledge_alert warning: {exc}")

    # ---------- Audit Logs ----------
    def log_audit(
        self,
        action: str,
        resource_type: str,
        actor: dict[str, Any] | None = None,
        resource_id: str | None = None,
        status_code: int = 200,
        details: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        entry = {
            "id": str(uuid.uuid4()),
            "actor_user_id": actor.get("user_id") if actor else None,
            "actor_role": actor.get("role") if actor else "system",
            "actor_email": actor.get("email") if actor else None,
            "action": action,
            "resource_type": resource_type,
            "resource_id": resource_id,
            "status_code": status_code,
            "details": details or {},
            "created_at": now_iso(),
        }
        self.mem_audit_logs.append(entry)
        if self.supabase is not None:
            try:
                self.supabase.table("audit_logs").insert(entry).execute()
            except Exception as exc:
                print(f"Supabase audit_logs insert warning: {exc}")
        return entry

    def list_audit_logs(self, limit: int = 100) -> list[dict[str, Any]]:
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("audit_logs")
                    .select("*")
                    .order("created_at", desc=True)
                    .limit(limit)
                    .execute()
                )
                return list(resp.data or [])
            except Exception:
                pass
        return list(reversed(self.mem_audit_logs))[:limit]

    # ---------- Model Registry & Drift ----------
    def list_models(self) -> list[dict[str, Any]]:
        if self.supabase is not None:
            try:
                resp = self.supabase.table("model_registry").select("*").order("updated_at", desc=True).execute()
                if resp.data:
                    self.mem_models = list(resp.data)
                    return self.mem_models
            except Exception:
                pass
        return list(self.mem_models)

    def update_model_stage(self, model_id: str, stage: str, updated_by: str) -> dict[str, Any] | None:
        updated = None
        for m in self.mem_models:
            if str(m.get("id")) == str(model_id):
                m["stage"] = stage
                m["updated_by"] = updated_by
                m["updated_at"] = now_iso()
                updated = m
                break
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("model_registry")
                    .update({"stage": stage, "updated_by": updated_by, "updated_at": now_iso()})
                    .eq("id", model_id)
                    .execute()
                )
                if resp.data:
                    updated = resp.data[0]
            except Exception:
                pass
        return updated

    def save_drift_report(self, model_name: str, drift: dict[str, Any], fairness: dict[str, Any]) -> dict[str, Any]:
        entry = {
            "id": str(uuid.uuid4()),
            "model_name": model_name,
            "drift": drift,
            "fairness": fairness,
            "created_at": now_iso(),
        }
        self.mem_drift_reports.append(entry)
        if self.supabase is not None:
            try:
                self.supabase.table("drift_reports").insert(entry).execute()
            except Exception:
                pass
        return entry

    def get_latest_drift_report(self, model_name: str) -> dict[str, Any] | None:
        if self.supabase is not None:
            try:
                resp = (
                    self.supabase.table("drift_reports")
                    .select("*")
                    .eq("model_name", model_name)
                    .order("created_at", desc=True)
                    .limit(1)
                    .execute()
                )
                if resp.data:
                    return resp.data[0]
            except Exception:
                pass
        matches = [d for d in reversed(self.mem_drift_reports) if d.get("model_name") == model_name]
        return matches[0] if matches else None


state = AppState()
