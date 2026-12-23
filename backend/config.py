from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = Path(__file__).resolve().parent

load_dotenv(ROOT_DIR / ".env")
load_dotenv(BACKEND_DIR / ".env")

def _resolve_asset_path(env_names: tuple[str, ...], relative_candidates: list[Path]) -> tuple[Path, list[Path]]:
    """Resolve an asset from env overrides or known repo/backend/cwd candidate paths."""
    searched: list[Path] = []
    seen: set[str] = set()

    def _add(candidate: Path) -> None:
        key = str(candidate)
        if key not in seen:
            seen.add(key)
            searched.append(candidate)

    for env_name in env_names:
        raw = os.getenv(env_name, "").strip()
        if not raw:
            continue
        p = Path(raw).expanduser()
        if p.is_absolute():
            _add(p)
        else:
            _add(ROOT_DIR / p)
            _add(BACKEND_DIR / p)
            _add(Path.cwd() / p)

    for rel in relative_candidates:
        _add(ROOT_DIR / rel)
        _add(BACKEND_DIR / rel)
        _add(Path.cwd() / rel)

    for candidate in searched:
        if candidate.is_file():
            return candidate.resolve(), searched

    return searched[0], searched


SCORED_PARQUET, SCORED_PARQUET_CANDIDATES = _resolve_asset_path(
    ("SCORED_PARQUET_PATH", "PARQUET_PATH", "DATA_PARQUET_PATH"),
    [
        Path("data/riskwise_scored_all_records.parquet"),
        Path("data/processed/riskwise_scored_all_records.parquet"),
        Path("artifacts/riskwise_scored_all_records.parquet"),
        Path("riskwise_scored_all_records.parquet"),
    ],
)
PIPELINE_PATH, PIPELINE_CANDIDATES = _resolve_asset_path(
    ("PIPELINE_PATH", "MODEL_PATH", "MOSAIC_PIPELINE_PATH"),
    [
        Path("artifacts/mosaic_pipeline.joblib"),
        Path("models/mosaic_pipeline.joblib"),
        Path("data/mosaic_pipeline.joblib"),
        Path("mosaic_pipeline.joblib"),
    ],
)
METADATA_PATH, METADATA_CANDIDATES = _resolve_asset_path(
    ("METADATA_PATH", "MODEL_METADATA_PATH"),
    [
        Path("artifacts/mosaic_metadata.json"),
        Path("models/mosaic_metadata.json"),
        Path("mosaic_metadata.json"),
    ],
)
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(BACKEND_DIR / "uploads")))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip()
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "").strip()
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "").strip()
SUPABASE_STORAGE_BUCKET = os.getenv("SUPABASE_STORAGE_BUCKET", "medical-reports").strip()

_DEFAULT_DEV_SECRET = "medivance-dev-ephemeral-secret-change-me"
AUTH_SECRET_KEY = os.getenv("AUTH_SECRET_KEY", "").strip() or (
    os.getenv("SUPABASE_JWT_SECRET", "").strip() or _DEFAULT_DEV_SECRET
)
AUTH_SECRET_IS_DEFAULT = AUTH_SECRET_KEY == _DEFAULT_DEV_SECRET
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))
REFRESH_TOKEN_EXPIRE_DAYS = int(os.getenv("REFRESH_TOKEN_EXPIRE_DAYS", "7"))

DOCTOR_REQUIRE_APPROVAL = os.getenv("DOCTOR_REQUIRE_APPROVAL", "true").strip().lower() in {
    "1",
    "true",
    "yes",
}
ALLOW_OFFLINE_SEED = os.getenv("ALLOW_OFFLINE_SEED", "false").strip().lower() in {
    "1",
    "true",
    "yes",
}

ADMIN_BOOTSTRAP_EMAIL = os.getenv("ADMIN_BOOTSTRAP_EMAIL", "").strip().lower()
ADMIN_BOOTSTRAP_PASSWORD = os.getenv("ADMIN_BOOTSTRAP_PASSWORD", "")
ADMIN_BOOTSTRAP_NAME = os.getenv("ADMIN_BOOTSTRAP_NAME", "System Administrator").strip()

raw_origins = os.getenv("CORS_ORIGINS", "*").strip()
CORS_ORIGINS: list[str] = (
    ["*"] if raw_origins == "*" else [o.strip() for o in raw_origins.split(",") if o.strip()]
)

ALLOWED_UPLOAD_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg"}
MAX_UPLOAD_SIZE_BYTES = int(os.getenv("MAX_UPLOAD_SIZE_BYTES", str(15 * 1024 * 1024)))
