from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.config import CORS_ORIGINS
from backend.routers import admin, auth, common, doctor, patient
from backend.state import state


@asynccontextmanager
async def lifespan(_app: FastAPI):
    state.load_assets()
    print(
        f"[MediVance Startup] parquet_loaded={state.parquet_loaded} "
        f"rows={state.parquet_rows} unique_patients={state.parquet_unique_patients} "
        f"path={state.parquet_path} | model_loaded={state.model_loaded} path={state.model_path} | "
        f"supabase_connected={state.supabase_connected}"
    )
    if state.parquet_error:
        print(f"[MediVance Startup WARNING] Parquet: {state.parquet_error}")
    if state.model_error:
        print(f"[MediVance Startup WARNING] Model: {state.model_error}")
    for w in state.load_warnings:
        print(f"[MediVance Startup WARNING] {w}")
    yield


app = FastAPI(
    title="MediVance AI API",
    version="2.0.0",
    description="Modular clinical risk prediction backend with MOSAIC, TRACE, TRUST, TRIAGE, SHADOW, and CAREBRIDGE.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(common.router)
app.include_router(auth.router)
app.include_router(doctor.router)
app.include_router(patient.router)
app.include_router(admin.router)