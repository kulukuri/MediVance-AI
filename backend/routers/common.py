from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect

from backend.ml_engine import score_record_with_adt
from backend.schemas import LiveScoreRequest, MessageCreatePayload
from backend.security import get_current_user, require_roles
from backend.state import state

router = APIRouter()


@router.get("/")
def root():
    return {
        "service": "MediVance AI API",
        "status": "running",
        "docs": "/docs",
        "health": "/api/health",
    }


@router.get("/api/health")
def health_check():
    active_df = state.active_df()
    deleted = state.get_deleted_mrd_set()
    live_encs = state.list_encounters()
    live_patient_users = [
        u for u in state.list_users(role="patient")
        if u.get("is_active", True) and str(u.get("mrd_no") or "").strip().upper() not in deleted
    ]
    parquet_key_set = state.parquet_mrd_set(active_only=True)
    live_mrd_set = {
        str(u.get("mrd_no") or "").strip().upper()
        for u in live_patient_users
        if str(u.get("mrd_no") or "").strip()
    } | {
        str(e.get("mrd_no") or "").strip().upper()
        for e in live_encs
        if str(e.get("mrd_no") or "").strip() and str(e.get("mrd_no") or "").strip().upper() not in deleted
    }
    merged_count = len(parquet_key_set | live_mrd_set)
    return {
        "status": "ok" if state.parquet_loaded else "degraded",
        "records_loaded": int(len(active_df)),
        "parquet_loaded": state.parquet_loaded,
        "parquet_rows": int(state.parquet_rows),
        "parquet_active_rows": int(len(active_df)),
        "parquet_unique_patients": int(len(parquet_key_set)),
        "parquet_path": state.parquet_path,
        "parquet_error": state.parquet_error,
        "model_loaded": state.model_loaded,
        "model_path": state.model_path,
        "model_error": state.model_error,
        "model_name": state.model_metadata.get("model_name", "MOSAIC_XGBoost_Regularized_ADT"),
        "feature_count": len(state.model_metadata.get("feature_cols", [])),
        "supabase_connected": state.supabase_connected,
        "live_patients_count": int(len(live_patient_users)),
        "live_encounters_count": int(len(live_encs)),
        "merged_patients_count": int(merged_count),
        "deleted_patients_count": len(deleted),
        "warnings": state.load_warnings,
    }


@router.websocket("/ws/dashboard")
async def ws_dashboard(websocket: WebSocket):
    await websocket.accept()
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass


@router.get("/api/v1/notifications")
def get_notifications(user: dict = Depends(get_current_user)):
    return state.list_notifications(user_id=user.get("user_id"), mrd_no=user.get("mrd_no"))


@router.post("/api/v1/notifications/{notification_id}/read")
def read_notification(notification_id: str, user: dict = Depends(get_current_user)):
    updated = state.mark_notification_read(notification_id)
    return updated or {"id": notification_id, "is_read": True}


@router.get("/api/v1/messages")
def list_messages(user: dict = Depends(get_current_user)):
    return state.list_messages(user["user_id"])


@router.post("/api/v1/messages")
def send_message(payload: MessageCreatePayload, user: dict = Depends(get_current_user)):
    return state.insert_message(user["user_id"], payload.recipient_user_id, payload.content.strip())


@router.get("/api/summary")
def cohort_summary():
    df = state.active_df()
    if df.empty:
        return {
            "total_records": 0,
            "repeat_visit_records": 0,
            "risk_score_min": None,
            "risk_score_median": None,
            "risk_score_max": None,
            "outcomes": {},
            "trust_levels": {},
        }
    scores = df["risk_score"].dropna() if "risk_score" in df.columns else []
    return {
        "total_records": int(len(df)),
        "repeat_visit_records": int((df["previous_admissions"] > 0).sum()) if "previous_admissions" in df.columns else 0,
        "risk_score_min": float(scores.min()) if len(scores) > 0 else None,
        "risk_score_median": float(scores.median()) if len(scores) > 0 else None,
        "risk_score_max": float(scores.max()) if len(scores) > 0 else None,
        "outcomes": df["OUTCOME"].fillna("UNKNOWN").astype(str).value_counts().to_dict() if "OUTCOME" in df.columns else {},
        "trust_levels": df["trust_level"].fillna("Unknown").astype(str).value_counts().to_dict() if "trust_level" in df.columns else {},
    }


@router.post("/api/score")
@router.post("/api/v1/score")
def score_live(
    payload: LiveScoreRequest,
    user: dict = Depends(require_roles("doctor", "admin")),
):
    if not state.model_loaded:
        raise HTTPException(status_code=503, detail="Model pipeline not loaded")
    return score_record_with_adt(payload.record)
