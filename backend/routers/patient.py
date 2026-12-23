from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile

from backend.config import ALLOWED_UPLOAD_EXTENSIONS, MAX_UPLOAD_SIZE_BYTES
from backend.schemas import (
    AppointmentCreatePayload,
    AppointmentUpdatePayload,
    ConsentPayload,
    MedicationLogPayload,
    PatientLabCreatePayload,
)
from backend.security import get_current_user, require_roles, resolve_patient_mrd_strict
from backend.services.patient_service import (
    build_patient_bundle,
    build_patient_detail,
    get_parquet_patient_rows,
    rescore_patient_and_latest_encounter,
)
from backend.state import state
from backend.utils import LAB_CODE_ALIASES, clean_mrd, now_iso, parse_bool_flag, sanitize_filename, today_str

router = APIRouter(tags=["patient"])


@router.get("/api/v1/patient/dashboard")
def patient_dashboard_route(
    mrd_no: str | None = Query(default=None),
    patient_id: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, patient_id)
    return build_patient_bundle(target_mrd)["dashboard"]


@router.get("/api/v1/patient/timeline")
def patient_timeline_route(
    mrd_no: str | None = Query(default=None),
    patient_id: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, patient_id)
    return build_patient_bundle(target_mrd)["timeline"]


@router.get("/api/v1/patient/risk-assessment")
def patient_risk_assessment_route(
    mrd_no: str | None = Query(default=None),
    patient_id: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, patient_id)
    return build_patient_bundle(target_mrd)["risk_assessment_detail"]


# ---------- Medical Reports & Uploads ----------
@router.get("/api/v1/patient/documents")
def patient_documents_list(
    mrd_no: str | None = Query(default=None),
    patient_id: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, patient_id)
    return build_patient_bundle(target_mrd)["documents"]


@router.post("/api/v1/patient/documents")
async def upload_patient_document(
    file: UploadFile = File(...),
    document_type: str = Form(default="report"),
    mrd_no: str | None = Form(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, None)
    original_name = sanitize_filename(file.filename or "report.pdf")
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_UPLOAD_EXTENSIONS))}",
        )
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(status_code=400, detail="File exceeds maximum allowed size (15 MB).")

    doc_id = f"doc-{uuid.uuid4().hex[:10]}"
    mime_type = file.content_type or "application/octet-stream"
    storage_path, provider = state.save_document_file(doc_id, target_mrd, original_name, content, mime_type)

    meta, persisted_to = state.insert_document_metadata({
        "id": doc_id,
        "mrd_no": target_mrd,
        "file_name": original_name,
        "document_type": (document_type or "report").strip().lower(),
        "storage_path": storage_path,
        "storage_provider": provider,
        "mime_type": mime_type,
        "file_size_bytes": len(content),
        "extracted_confirmed": False,
        "shared_with_doctor_id": None,
        "uploaded_by": user.get("email") or user.get("user_id"),
        "uploaded_at": now_iso(),
    })

    state.log_audit(
        "DOCUMENT_UPLOADED",
        "document",
        actor=user,
        resource_id=doc_id,
        status_code=201,
        details={"mrd_no": target_mrd, "file_name": original_name, "storage": provider},
    )
    return {**meta, "persisted_to": persisted_to}


@router.post("/api/v1/patient/documents/{doc_id}/confirm")
def confirm_patient_document(
    doc_id: str,
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    doc = state.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    resolve_patient_mrd_strict(user, doc.get("mrd_no"))
    updated = state.update_document_metadata(doc_id, {"extracted_confirmed": True})
    return updated or {**doc, "extracted_confirmed": True}


@router.post("/api/v1/patient/documents/{doc_id}/share")
def share_patient_document(
    doc_id: str,
    doctor_id: str = Query(..., min_length=1),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    doc = state.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    resolve_patient_mrd_strict(user, doc.get("mrd_no"))
    updated = state.update_document_metadata(doc_id, {"shared_with_doctor_id": doctor_id})
    state.log_audit("DOCUMENT_SHARED", "document", actor=user, resource_id=doc_id, details={"doctor_id": doctor_id})
    return updated or {**doc, "shared_with_doctor_id": doctor_id}


@router.get("/api/v1/patient/documents/{doc_id}/download")
def download_patient_document(
    doc_id: str,
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    doc = state.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    resolve_patient_mrd_strict(user, doc.get("mrd_no"))
    try:
        content = state.read_document_file(doc)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Stored file not found.")
    return Response(
        content=content,
        media_type=doc.get("mime_type") or "application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{doc.get("file_name", "report")}"'},
    )


# ---------- Medications & Care Plans ----------
@router.get("/api/v1/patient/medications")
def patient_medications(
    mrd_no: str | None = Query(default=None),
    patient_id: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, patient_id)
    return state.list_medications(target_mrd)


@router.post("/api/v1/patient/medications/{med_id}/log")
def log_patient_medication(
    med_id: str,
    payload: MedicationLogPayload,
    mrd_no: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, None)
    patient_meds = state.list_medications(target_mrd)
    if not any(str(m.get("id")) == str(med_id) for m in patient_meds):
        raise HTTPException(status_code=404, detail="Medication not found for this patient.")
    entry, persisted_to = state.log_medication(med_id, target_mrd, payload.status)
    return {"status": "ok", "log": entry, "persisted_to": persisted_to}


@router.get("/api/v1/patient/care-plans")
def patient_care_plans(
    mrd_no: str | None = Query(default=None),
    patient_id: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, patient_id)
    return state.list_care_plans(target_mrd)


# ---------- Doctors & Appointments ----------
@router.get("/api/v1/doctors")
@router.get("/api/v1/patient/doctors")
@router.get("/api/v1/appointments/doctors")
def list_available_doctors(user: dict = Depends(get_current_user)):
    return state.list_verified_doctors()


@router.get("/api/v1/patient/appointments")
@router.get("/api/v1/appointments")
def list_patient_appointments(
    mrd_no: str | None = Query(default=None),
    patient_id: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, patient_id)
    return state.list_appointments(mrd_no=target_mrd)


@router.post("/api/v1/patient/appointments")
@router.post("/api/v1/appointments")
def book_patient_appointment(
    payload: AppointmentCreatePayload,
    mrd_no: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no or payload.mrd_no, None)
    docs = state.list_verified_doctors()
    matched_doc = next(
        (
            d for d in docs
            if payload.doctor_id and str(payload.doctor_id).strip() in {str(d.get("id", "")), str(d.get("doctor_id", ""))}
        ),
        None,
    )
    chosen_doc_name = (
        (payload.doctor_name.strip() if payload.doctor_name and payload.doctor_name.strip() else None)
        or (matched_doc["full_name"] if matched_doc else None)
        or (docs[0]["full_name"] if docs else "Assigned Clinician")
    )
    appt, persisted_to = state.create_appointment({
        "mrd_no": target_mrd,
        "doctor_id": (matched_doc["id"] if matched_doc else payload.doctor_id),
        "doctor_name": chosen_doc_name,
        "specialization": matched_doc.get("specialization") if matched_doc else "General Medicine",
        "consultation_type": payload.consultation_type or "Clinical Follow-up",
        "scheduled_at": payload.scheduled_at or now_iso(),
        "reason": payload.reason or "Routine review",
        "status": "scheduled",
    })
    return {**appt, "persisted_to": persisted_to}


@router.patch("/api/v1/patient/appointments/{appt_id}")
@router.patch("/api/v1/appointments/{appt_id}")
def update_patient_appointment(
    appt_id: str,
    payload: AppointmentUpdatePayload,
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    existing = state.get_appointment(appt_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Appointment not found.")
    resolve_patient_mrd_strict(user, existing.get("mrd_no"))
    updated = state.update_appointment(appt_id, payload.model_dump(exclude_none=True))
    if not updated:
        raise HTTPException(status_code=404, detail="Appointment not found.")
    return updated


# ---------- Claims ----------
@router.get("/api/v1/patient/claims")
@router.get("/api/v1/claims")
def list_patient_claims(
    mrd_no: str | None = Query(default=None),
    patient_id: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, patient_id)
    detail = build_patient_detail(target_mrd)
    p = detail.get("patient") or {}
    prof = (detail.get("digital_twin") or {}).get("profile_data") or {}
    history = prof.get("admission_history") or []
    claims = []
    for idx, enc in enumerate(history, start=1):
        claims.append({
            "id": f"claim-{target_mrd}-{idx}",
            "claim_number": f"CLM-{target_mrd}-{enc.get('encounter_id', idx)}",
            "encounter_id": enc.get("encounter_id"),
            "admission_date": enc.get("admission_date"),
            "discharge_date": enc.get("discharge_date"),
            "outcome": enc.get("outcome"),
            "patient_name": p.get("full_name") or f"MRD {target_mrd}",
            "status": "Settled / Recorded" if enc.get("source") == "HDHI Parquet" else "Active",
            "billed_amount_inr": None,
            "paid_amount_inr": None,
        })
    return claims


# ---------- Health Profile & Labs ----------
@router.get("/api/v1/patient/health")
@router.get("/api/v1/patient/health-profile")
def get_patient_health_profile(
    mrd_no: str | None = Query(default=None),
    patient_id: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, patient_id)
    detail = build_patient_detail(target_mrd)
    p = detail.get("patient") or {}
    prof = (detail.get("digital_twin") or {}).get("profile_data") or {}
    latest_vital = (detail.get("vitals_history") or [{}])[-1]
    saved = state.get_health_profile(target_mrd)

    raw_row: dict[str, Any] = {}
    matched = get_parquet_patient_rows(target_mrd)
    if not matched.empty:
        raw_row = matched.iloc[-1].to_dict()

    def _flag(col_names: list[str], saved_key: str) -> bool:
        if saved_key in saved and saved[saved_key] is not None:
            return bool(saved[saved_key])
        if isinstance(saved.get("conditions"), dict) and saved["conditions"].get(saved_key) is not None:
            return bool(saved["conditions"][saved_key])
        for col in col_names:
            if col in raw_row and raw_row[col] is not None:
                return parse_bool_flag(raw_row[col])
        return False

    lab_lookup: dict[str, Any] = {}
    for item in detail.get("labs") or []:
        key = str(item.get("test_name") or "").strip().lower()
        if key:
            lab_lookup[key] = item.get("value_numeric")

    def _first_present(*vals: Any) -> Any:
        for v in vals:
            if v is not None and v != "":
                return v
        return None

    glucose_val = _first_present(
        saved.get("lab_glucose_mgdl"),
        lab_lookup.get("blood glucose"),
        lab_lookup.get("blood_glucose_mgdl"),
        lab_lookup.get("glucose"),
        latest_vital.get("blood_glucose_mgdl"),
    )

    profile_data: dict[str, Any] = {
        "mrd_no": target_mrd,
        "age": saved.get("age", p.get("age")),
        "sex": saved.get("sex", p.get("sex") or "Male"),
        "residence_type": saved.get("residence_type", p.get("residence_type") or "Urban"),
        "height_cm": saved.get("height_cm"),
        "weight_kg": saved.get("weight_kg"),
        "waist_cm": saved.get("waist_cm"),
        "hip_cm": saved.get("hip_cm"),
        "systolic_bp_mmhg": saved.get("systolic_bp_mmhg", latest_vital.get("systolic_bp_mmhg")),
        "diastolic_bp_mmhg": saved.get("diastolic_bp_mmhg", latest_vital.get("diastolic_bp_mmhg")),
        "heart_rate_bpm": saved.get("heart_rate_bpm", latest_vital.get("heart_rate_bpm")),
        "spo2_pct": saved.get("spo2_pct", latest_vital.get("spo2_pct")),
        "lab_glucose_mgdl": glucose_val,
        "lab_hba1c_pct": _first_present(saved.get("lab_hba1c_pct"), lab_lookup.get("hba1c_pct"), lab_lookup.get("hba1c")),
        "lab_cholesterol_total": _first_present(saved.get("lab_cholesterol_total"), lab_lookup.get("cholesterol_total")),
        "lab_fev1_fvc_ratio": _first_present(saved.get("lab_fev1_fvc_ratio"), lab_lookup.get("fev1_fvc_ratio")),
        "lab_hemoglobin_gdl": _first_present(saved.get("lab_hemoglobin_gdl"), lab_lookup.get("hemoglobin")),
        "lab_tlc": _first_present(saved.get("lab_tlc"), lab_lookup.get("total leukocyte count")),
        "lab_platelets": _first_present(saved.get("lab_platelets"), lab_lookup.get("platelets")),
        "lab_urea_mgdl": _first_present(saved.get("lab_urea_mgdl"), lab_lookup.get("blood urea")),
        "lab_creatinine_mgdl": _first_present(saved.get("lab_creatinine_mgdl"), lab_lookup.get("serum creatinine")),
        "lab_bnp_pgml": _first_present(saved.get("lab_bnp_pgml"), lab_lookup.get("bnp")),
        "lab_ef_pct": _first_present(saved.get("lab_ef_pct"), lab_lookup.get("ejection fraction")),
        "diag_hypertension": _flag(["HTN", "HYPERTENSION", "diag_hypertension"], "diag_hypertension"),
        "diag_diabetes": _flag(["DM", "DIABETES", "diag_diabetes"], "diag_diabetes"),
        "diag_heart_disease": _flag(["CAD", "HFREF", "CARDIOMYOPATHY", "diag_heart_disease"], "diag_heart_disease"),
        "diag_stroke": _flag(["CVA INFRACT", "CVA BLEED", "CVA", "STROKE", "diag_stroke"], "diag_stroke"),
        "diag_high_cholesterol": _flag(["DYSLIPIDEMIA", "HYPERLIPIDEMIA", "diag_high_cholesterol"], "diag_high_cholesterol"),
        "diag_ckd": _flag(["CKD", "AKI", "RENAL", "diag_ckd"], "diag_ckd"),
        "medications_reported": saved.get("medications_reported", []),
        "smoking_status": saved.get("smoking_status", "never"),
        "alcohol_use": saved.get("alcohol_use", "never"),
        "physically_active_weekly": saved.get("physically_active_weekly", True),
        "sleep_trouble_score": saved.get("sleep_trouble_score", 1),
        "education_level": saved.get("education_level"),
        "mpce_quintile": saved.get("mpce_quintile"),
        "currently_working": saved.get("currently_working"),
        "solid_cooking_fuel": saved.get("solid_cooking_fuel"),
        "has_health_insurance": saved.get("has_health_insurance"),
        "barrier_cost": saved.get("barrier_cost"),
        "barrier_transport": saved.get("barrier_transport"),
        "barrier_facility_access": saved.get("barrier_facility_access"),
        "total_visits": prof.get("total_visits", 0),
        "latest_encounter_id": prof.get("latest_encounter_id"),
        "admission_history": prof.get("admission_history") or [],
        "labs": detail.get("labs") or [],
        "vitals_history": detail.get("vitals_history") or [],
    }

    provenance_map = {
        "age": "doctor_verified" if p.get("age") is not None else "self_reported",
        "sex": "doctor_verified" if p.get("sex") else "self_reported",
        "residence_type": "doctor_verified" if p.get("residence_type") else "self_reported",
        "systolic_bp_mmhg": "doctor_verified" if latest_vital.get("systolic_bp_mmhg") is not None else "self_reported",
        "diastolic_bp_mmhg": "doctor_verified" if latest_vital.get("diastolic_bp_mmhg") is not None else "self_reported",
        "heart_rate_bpm": "doctor_verified" if latest_vital.get("heart_rate_bpm") is not None else "self_reported",
        "lab_glucose_mgdl": "doctor_verified" if glucose_val is not None else "self_reported",
    }

    return {
        "profile_data": profile_data,
        "provenance_map": provenance_map,
    }


@router.put("/api/v1/patient/health")
@router.post("/api/v1/patient/health")
@router.patch("/api/v1/patient/health")
@router.put("/api/v1/patient/health-profile")
@router.post("/api/v1/patient/health-profile")
@router.patch("/api/v1/patient/health-profile")
def save_patient_health_profile(
    payload: dict[str, Any],
    mrd_no: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no or payload.get("mrd_no"), None)
    clean_payload = {**payload, "updated_at": now_iso()}
    persisted_to = state.save_health_profile(
        target_mrd,
        clean_payload,
        updated_by=user.get("email") or user.get("user_id"),
    )

    # Keep app_users demographic fields aligned with saved profile edits
    existing_user = state.find_user(target_mrd)
    if existing_user:
        demo_updates: dict[str, Any] = {}
        if payload.get("age") is not None and payload.get("age") != "":
            try:
                demo_updates["age"] = int(round(float(payload["age"])))
            except Exception:
                pass
        if payload.get("sex"):
            demo_updates["sex"] = str(payload["sex"])
        if payload.get("residence_type"):
            demo_updates["residence_type"] = str(payload["residence_type"])
        if demo_updates:
            state.update_user_fields(existing_user["user_id"], demo_updates)

    scored = rescore_patient_and_latest_encounter(target_mrd)
    saved = state.get_health_profile(target_mrd)

    state.log_audit(
        "HEALTH_PROFILE_UPDATED",
        "health_profile",
        actor=user,
        resource_id=target_mrd,
        status_code=200,
        details={"risk_score": scored["risk_score"], "confidence_score": scored["confidence_score"]},
    )

    return {
        "status": "ok",
        "mrd_no": target_mrd,
        "data_completeness_score": scored["trust"]["completeness_pct"],
        "confidence_score": scored["confidence_score"],
        "risk_score": scored["risk_score"],
        "risk_category": scored["risk_category"],
        "trust": scored["trust"],
        "health": saved,
        "persisted_to": persisted_to,
    }


@router.post("/api/v1/patient/labs")
def add_patient_lab(
    payload: PatientLabCreatePayload,
    mrd_no: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no or payload.mrd_no, None)
    raw_code = payload.test_name.strip().upper().replace(" ", "_")
    model_code = LAB_CODE_ALIASES.get(raw_code, raw_code)
    row = {
        "mrd_no": target_mrd,
        "encounter_id": f"WIZ-{target_mrd}",
        "test_code": model_code,
        "test_name": payload.test_name.strip(),
        "value_numeric": float(payload.value_numeric),
        "unit": payload.unit or "",
        "provenance": "Patient Reported Lab",
        "measured_at": now_iso(),
    }
    persisted_to = state.insert_labs([row])
    scored = rescore_patient_and_latest_encounter(target_mrd)
    return {
        "status": "ok",
        "lab": row,
        "risk_score": scored["risk_score"],
        "risk_category": scored["risk_category"],
        "confidence_score": scored["confidence_score"],
        "persisted_to": persisted_to,
    }


# ---------- Consent ----------
@router.get("/api/v1/patient/consent")
def list_patient_consents(
    mrd_no: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, None)
    return state.list_consents(target_mrd)


@router.post("/api/v1/patient/consent")
def save_patient_consent(
    payload: ConsentPayload,
    mrd_no: str | None = Query(default=None),
    user: dict = Depends(require_roles("patient", "doctor", "admin")),
):
    target_mrd = resolve_patient_mrd_strict(user, mrd_no, None)
    item = state.insert_consent(target_mrd, payload.consent_type, payload.granted)
    return item
