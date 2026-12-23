from __future__ import annotations

import base64
import hashlib
import hmac
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

import httpx
from fastapi import Depends, Header, HTTPException

from backend.config import (
    ACCESS_TOKEN_EXPIRE_MINUTES,
    AUTH_SECRET_KEY,
    REFRESH_TOKEN_EXPIRE_DAYS,
    SUPABASE_ANON_KEY,
    SUPABASE_JWT_SECRET,
    SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_URL,
)
from backend.utils import clean_mrd


def hash_password(password: str, salt: str | None = None) -> str:
    actual_salt = salt or uuid.uuid4().hex
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), actual_salt.encode("utf-8"), 100_000
    ).hex()
    return f"{actual_salt}${digest}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not password or not stored_hash or "$" not in stored_hash:
        return False
    salt, expected_digest = stored_hash.split("$", 1)
    actual_digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000
    ).hex()
    return hmac.compare_digest(actual_digest, expected_digest)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * ((4 - len(encoded) % 4) % 4)
    return base64.urlsafe_b64decode((encoded + padding).encode("ascii"))


def _sign_hs256(payload: dict[str, Any], secret: str) -> str:
    header = {"alg": "HS256", "typ": "JWT"}
    h_seg = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    p_seg = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{h_seg}.{p_seg}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_seg}.{p_seg}.{_b64url_encode(sig)}"


def _verify_hs256(token: str, secret: str) -> dict[str, Any]:
    parts = (token or "").split(".")
    if len(parts) != 3:
        raise HTTPException(status_code=401, detail="Invalid authentication token.")
    h_seg, p_seg, s_seg = parts
    signing_input = f"{h_seg}.{p_seg}".encode("ascii")
    expected = _b64url_encode(
        hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    )
    if not hmac.compare_digest(expected, s_seg):
        raise HTTPException(status_code=401, detail="Invalid authentication token signature.")
    try:
        payload = json.loads(_b64url_decode(p_seg).decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=401, detail="Malformed authentication token payload.")
    exp = payload.get("exp")
    if exp is not None and datetime.now(timezone.utc).timestamp() > float(exp):
        raise HTTPException(status_code=401, detail="Authentication token has expired.")
    return payload


def create_token(
    user: dict[str, Any],
    token_type: str = "access",
    expires_delta: timedelta | None = None,
) -> str:
    now = datetime.now(timezone.utc)
    if expires_delta is None:
        expires_delta = (
            timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
            if token_type == "access"
            else timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS)
        )
    payload = {
        "sub": str(user.get("user_id") or user.get("id") or ""),
        "email": str(user.get("email") or "").strip().lower(),
        "username": str(user.get("username") or "").strip(),
        "full_name": str(user.get("full_name") or "").strip(),
        "role": str(user.get("role") or "patient").strip().lower(),
        "mrd_no": clean_mrd(user.get("mrd_no")) if user.get("mrd_no") else None,
        "is_verified": bool(user.get("is_verified", True)),
        "preferred_language": str(user.get("preferred_language") or "en"),
        "typ": token_type,
        "jti": uuid.uuid4().hex,
        "iat": int(now.timestamp()),
        "exp": int((now + expires_delta).timestamp()),
    }
    return _sign_hs256(payload, AUTH_SECRET_KEY)


def decode_api_token(token: str, expected_type: str = "access") -> dict[str, Any]:
    payload = _verify_hs256(token, AUTH_SECRET_KEY)
    if payload.get("typ") != expected_type:
        raise HTTPException(status_code=401, detail=f"Expected {expected_type} token.")
    if not payload.get("sub") or not payload.get("role"):
        raise HTTPException(status_code=401, detail="Invalid session claims.")
    return payload


def make_session(user: dict[str, Any]) -> dict[str, Any]:
    return {
        "access_token": create_token(user, "access"),
        "refresh_token": create_token(user, "refresh"),
        "token_type": "bearer",
        "role": str(user.get("role") or "patient").lower(),
        "user_id": str(user.get("user_id") or user.get("id") or ""),
        "email": str(user.get("email") or "").strip().lower() or None,
        "username": str(user.get("username") or user.get("user_id") or ""),
        "full_name": str(user.get("full_name") or "User"),
        "mrd_no": clean_mrd(user.get("mrd_no")) if user.get("mrd_no") else None,
        "is_verified": bool(user.get("is_verified", True)),
        "preferred_language": str(user.get("preferred_language") or "en"),
    }


def verify_supabase_access_token(sb_token: str) -> dict[str, Any]:
    """Verify a Supabase Auth JWT (HS256 secret or Supabase /auth/v1/user lookup)."""
    if not sb_token:
        raise HTTPException(status_code=401, detail="Missing Supabase access token.")

    if SUPABASE_JWT_SECRET:
        try:
            payload = _verify_hs256(sb_token, SUPABASE_JWT_SECRET)
            email = str(payload.get("email") or "").strip().lower()
            if email:
                return {
                    "id": str(payload.get("sub") or ""),
                    "email": email,
                    "user_metadata": payload.get("user_metadata") or {},
                    "app_metadata": payload.get("app_metadata") or {},
                }
        except HTTPException:
            # Fall through to Supabase Auth API check if project uses asymmetric JWKS
            pass

    if not SUPABASE_URL:
        raise HTTPException(
            status_code=503,
            detail="Supabase Auth is not configured on the backend (missing SUPABASE_URL).",
        )

    api_key = SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="Supabase Auth key is missing on the backend.",
        )

    try:
        resp = httpx.get(
            f"{SUPABASE_URL.rstrip('/')}/auth/v1/user",
            headers={
                "Authorization": f"Bearer {sb_token}",
                "apikey": api_key,
            },
            timeout=10.0,
        )
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Could not verify token with Supabase Auth: {exc}")

    if resp.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid or expired Supabase session token.")

    data = resp.json()
    email = str(data.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=401, detail="Supabase account is missing a verified email address.")
    return data


def _extract_bearer(authorization: str | None) -> str:
    if not authorization:
        raise HTTPException(status_code=401, detail="Authentication required.")
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(status_code=401, detail="Invalid Authorization header. Use Bearer token.")
    return parts[1].strip()


def get_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    token = _extract_bearer(authorization)
    claims = decode_api_token(token, expected_type="access")
    from backend.state import state

    email = claims.get("email")
    user_id = claims.get("sub")
    role = claims.get("role")
    mrd_no = claims.get("mrd_no")

    # Verify account still exists / is active / not deleted
    live_user = None
    if email:
        live_user = state.find_user(email)
    if live_user is None and mrd_no:
        live_user = state.find_user(mrd_no)
    if live_user is None and claims.get("username"):
        live_user = state.find_user(str(claims["username"]))

    if live_user is not None:
        if not live_user.get("is_active", True):
            raise HTTPException(status_code=403, detail="Account has been disabled by an administrator.")
        if role == "doctor" and not live_user.get("is_verified", True):
            raise HTTPException(status_code=403, detail="Doctor account is pending administrator verification.")
        if role == "patient" and mrd_no and state.is_patient_deleted(mrd_no):
            raise HTTPException(status_code=401, detail="Patient record has been removed or archived.")
        return {
            "user_id": str(live_user.get("user_id") or live_user.get("id") or user_id),
            "email": str(live_user.get("email") or email or "").lower(),
            "username": str(live_user.get("username") or claims.get("username") or ""),
            "full_name": str(live_user.get("full_name") or claims.get("full_name") or ""),
            "role": str(live_user.get("role") or role).lower(),
            "mrd_no": clean_mrd(live_user.get("mrd_no") or mrd_no) if (live_user.get("mrd_no") or mrd_no) else None,
            "is_verified": bool(live_user.get("is_verified", True)),
            "preferred_language": str(live_user.get("preferred_language") or "en"),
        }

    # For Parquet-backed patients whose record might not have been persisted into app_users yet
    if role == "patient" and mrd_no:
        if state.is_patient_deleted(mrd_no):
            raise HTTPException(status_code=401, detail="Patient record has been removed or archived.")
        if state.mrd_exists_in_parquet(mrd_no):
            return {
                "user_id": user_id,
                "email": email or "",
                "username": str(claims.get("username") or mrd_no),
                "full_name": str(claims.get("full_name") or f"MRD {mrd_no}"),
                "role": "patient",
                "mrd_no": mrd_no,
                "is_verified": True,
                "preferred_language": str(claims.get("preferred_language") or "en"),
            }

    raise HTTPException(status_code=401, detail="Session account no longer exists. Please sign in again.")


def require_roles(*allowed_roles: str) -> Callable[..., dict[str, Any]]:
    allowed = {r.lower() for r in allowed_roles}

    def _checker(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
        if str(user.get("role", "")).lower() not in allowed:
            raise HTTPException(status_code=403, detail="Insufficient permissions for this action.")
        return user

    return _checker


def resolve_patient_mrd_strict(
    user: dict[str, Any],
    mrd_no: str | None = None,
    patient_id: str | None = None,
) -> str:
    """Strictly resolve target MRD. Patients can ONLY access their own MRD."""
    role = str(user.get("role", "")).lower()
    if role == "patient":
        own_mrd = clean_mrd(user.get("mrd_no"))
        if not own_mrd:
            raise HTTPException(status_code=403, detail="Patient account has no linked MRD number.")
        requested = clean_mrd(mrd_no or patient_id)
        if requested and requested != own_mrd:
            raise HTTPException(status_code=403, detail="Patients can only access their own record.")
        return own_mrd

    # Doctor or admin must specify target MRD explicitly
    requested = clean_mrd(mrd_no or patient_id)
    if not requested:
        raise HTTPException(status_code=400, detail="mrd_no or patient_id is required.")
    return requested
