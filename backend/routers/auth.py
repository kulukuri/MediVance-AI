from __future__ import annotations

import re
import uuid

from fastapi import APIRouter, Depends, HTTPException

from backend.config import DOCTOR_REQUIRE_APPROVAL, SUPABASE_ANON_KEY, SUPABASE_URL
from backend.schemas import (
    DoctorRegisterRequest,
    LoginRequest,
    RefreshRequest,
    SupabaseExchangeRequest,
)
from backend.security import (
    decode_api_token,
    get_current_user,
    hash_password,
    make_session,
    verify_password,
    verify_supabase_access_token,
)
from backend.state import state
from backend.utils import clean_mrd

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.get("/config")
def auth_config():
    return {
        "supabase_auth_enabled": bool(SUPABASE_URL and SUPABASE_ANON_KEY),
        "google_oauth_enabled": bool(SUPABASE_URL and SUPABASE_ANON_KEY),
        "doctor_require_approval": DOCTOR_REQUIRE_APPROVAL,
        "patient_self_register_allowed": False,
    }


@router.post("/login")
def login(payload: LoginRequest):
    raw_ident = (payload.username or payload.email or "").strip()
    pw = payload.password or ""
    requested_role = (payload.role or "").strip().lower()

    if not raw_ident or not pw:
        raise HTTPException(status_code=401, detail="Identifier and password are required.")

    # 1. Lookup strictly in Supabase / registered users store
    user = state.find_user(raw_ident)
    if user is not None:
        user_role = str(user.get("role") or "").lower()
        if requested_role and user_role != requested_role:
            raise HTTPException(
                status_code=403,
                detail=f"This account belongs to the {user_role} portal.",
            )
        if not user.get("is_active", True):
            raise HTTPException(status_code=403, detail="Account has been disabled by an administrator.")
        if user_role == "patient" and user.get("mrd_no") and state.is_patient_deleted(user["mrd_no"]):
            raise HTTPException(status_code=401, detail="Patient record has been removed or archived.")
        if user_role == "doctor" and DOCTOR_REQUIRE_APPROVAL and not user.get("is_verified", True):
            status_val = str(user.get("verification_status") or "pending").lower()
            if status_val == "rejected":
                raise HTTPException(status_code=403, detail="Doctor registration was rejected by an administrator.")
            raise HTTPException(
                status_code=403,
                detail="Your doctor account is pending administrator verification before sign-in.",
            )
        stored_hash = user.get("password_hash")
        if not stored_hash or not verify_password(pw, stored_hash):
            state.log_audit("AUTH_LOGIN_FAILED", "auth", actor={"role": user_role, "email": user.get("email")}, status_code=401)
            raise HTTPException(status_code=401, detail="Invalid username, email, MRD number, or password.")

        state.log_audit("AUTH_LOGIN_SUCCESS", "auth", actor=user, status_code=200)
        return make_session(user)

    # 2. For patients only: allow initial login via an existing, non-deleted Parquet MRD No.
    # Password MUST be non-empty and match the Patient ID / MRD No. exactly.
    if requested_role == "patient":
        mrd_cand = clean_mrd(raw_ident)
        if mrd_cand and state.is_patient_deleted(mrd_cand):
            raise HTTPException(
                status_code=401,
                detail="Patient record has been removed or archived.",
            )
        parquet_mrd = state.mrd_exists_in_parquet(raw_ident)
        if parquet_mrd:
            if state.is_patient_deleted(parquet_mrd):
                raise HTTPException(status_code=401, detail="Patient record has been removed or archived.")
            if clean_mrd(pw) != parquet_mrd:
                raise HTTPException(
                    status_code=401,
                    detail="Invalid password. For initial MRD login, enter your Patient ID / MRD No. as the password.",
                )
            synthetic_email = f"mrd.{parquet_mrd.lower()}@patients.medivance.local"
            patient_user = state.upsert_user({
                "user_id": f"pat-{parquet_mrd}",
                "email": synthetic_email,
                "username": parquet_mrd,
                "full_name": f"MRD {parquet_mrd}",
                "role": "patient",
                "mrd_no": parquet_mrd,
                "password_hash": hash_password(parquet_mrd),
                "is_verified": True,
                "verification_status": "verified",
                "is_active": True,
                "preferred_language": "en",
                "auth_provider": "parquet_mrd",
            })
            state.log_audit("AUTH_PATIENT_MRD_LOGIN", "auth", actor=patient_user, status_code=200)
            return make_session(patient_user)

        raise HTTPException(
            status_code=401,
            detail="Patient record not found. Only existing dataset MRD numbers or doctor/admin-added patients can sign in.",
        )

    state.log_audit("AUTH_LOGIN_UNKNOWN", "auth", details={"identifier": raw_ident, "role": requested_role}, status_code=401)
    raise HTTPException(status_code=401, detail="Invalid credentials. Account not found.")


@router.post("/supabase/exchange")
def supabase_exchange(payload: SupabaseExchangeRequest):
    """Verify a Supabase Auth (email/password or Google OAuth) access token and issue an API session."""
    sb_user = verify_supabase_access_token(payload.access_token)
    email = str(sb_user.get("email") or "").strip().lower()
    requested_role = (payload.role or "").strip().lower()

    user = state.find_user(email)
    if user is None:
        raise HTTPException(
            status_code=403,
            detail="No MediVance AI account is provisioned for this email. Doctors/admins must be registered first, and patients must be added by a clinician.",
        )

    user_role = str(user.get("role") or "").lower()
    if requested_role and user_role != requested_role:
        raise HTTPException(
            status_code=403,
            detail=f"This account belongs to the {user_role} portal.",
        )
    if not user.get("is_active", True):
        raise HTTPException(status_code=403, detail="Account has been disabled by an administrator.")
    if user_role == "patient" and user.get("mrd_no") and state.is_patient_deleted(user["mrd_no"]):
        raise HTTPException(status_code=401, detail="Patient record has been removed or archived.")
    if user_role == "doctor" and DOCTOR_REQUIRE_APPROVAL and not user.get("is_verified", True):
        raise HTTPException(
            status_code=403,
            detail="Your doctor account is pending administrator verification before sign-in.",
        )

    # Link supabase_auth_id if missing
    if sb_user.get("id") and not user.get("supabase_auth_id"):
        user = state.upsert_user({
            **user,
            "supabase_auth_id": sb_user["id"],
            "auth_provider": "supabase",
        })

    state.log_audit("AUTH_SUPABASE_OAUTH_LOGIN", "auth", actor=user, status_code=200)
    return make_session(user)


@router.post("/register/doctor")
def register_doctor(payload: DoctorRegisterRequest):
    uname = payload.username.strip().lower()
    email = (
        payload.email.strip().lower()
        if payload.email and "@" in payload.email
        else f"{re.sub(r'[^a-z0-9._-]', '', uname)}@users.medivance.local"
    )
    if state.find_user(email) is not None or state.find_user(uname) is not None:
        raise HTTPException(status_code=409, detail="An account with this email or username already exists.")

    requires_approval = DOCTOR_REQUIRE_APPROVAL
    user_record = state.upsert_user({
        "user_id": f"doc-{uuid.uuid4().hex[:8]}",
        "email": email,
        "username": uname,
        "full_name": payload.full_name.strip(),
        "role": "doctor",
        "registration_number": payload.registration_number.strip(),
        "specialization": payload.specialization.strip(),
        "hospital_affiliation": payload.hospital_affiliation.strip() if payload.hospital_affiliation else None,
        "password_hash": hash_password(payload.password),
        "is_verified": not requires_approval,
        "verification_status": "pending" if requires_approval else "verified",
        "is_active": True,
        "preferred_language": "en",
        "auth_provider": "local",
    })
    state.log_audit("DOCTOR_REGISTERED", "user", actor=user_record, resource_id=user_record["user_id"], status_code=201)

    if requires_approval:
        return {
            "message": f"Doctor account registered for {user_record['full_name']}. An administrator must verify your credentials before you can sign in.",
            "verification_status": "pending",
        }
    return {
        "message": f"Doctor account created for {user_record['full_name']}. You can now sign in.",
        "verification_status": "verified",
    }


@router.post("/refresh")
def refresh_token(payload: RefreshRequest):
    claims = decode_api_token(payload.refresh_token, expected_type="refresh")
    ident = claims.get("email") or claims.get("mrd_no") or claims.get("username")
    if not ident:
        raise HTTPException(status_code=401, detail="Invalid refresh token.")

    user = state.find_user(str(ident))
    if user is None and claims.get("role") == "patient" and claims.get("mrd_no"):
        mrd = clean_mrd(claims["mrd_no"])
        if state.is_patient_deleted(mrd):
            raise HTTPException(status_code=401, detail="Patient record has been removed or archived.")
        if state.mrd_exists_in_parquet(mrd):
            user = {
                "user_id": claims["sub"],
                "email": claims.get("email") or "",
                "username": mrd,
                "full_name": claims.get("full_name") or f"MRD {mrd}",
                "role": "patient",
                "mrd_no": mrd,
                "is_verified": True,
                "preferred_language": claims.get("preferred_language") or "en",
            }

    if user is None:
        raise HTTPException(status_code=401, detail="Refresh token user no longer exists.")
    if not user.get("is_active", True):
        raise HTTPException(status_code=403, detail="Account has been disabled.")
    if user.get("role") == "patient" and user.get("mrd_no") and state.is_patient_deleted(user["mrd_no"]):
        raise HTTPException(status_code=401, detail="Patient record has been removed or archived.")
    if user.get("role") == "doctor" and DOCTOR_REQUIRE_APPROVAL and not user.get("is_verified", True):
        raise HTTPException(status_code=403, detail="Doctor account is pending verification.")

    return make_session(user)


@router.get("/me")
def get_me(user: dict = Depends(get_current_user)):
    return user


@router.post("/logout")
def logout(user: dict = Depends(get_current_user)):
    state.log_audit("AUTH_LOGOUT", "auth", actor=user, status_code=200)
    return {"status": "ok"}
