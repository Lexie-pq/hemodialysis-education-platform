import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]


@dataclass(frozen=True)
class Settings:
    mode: str = "offline"
    data_dir: Path = ROOT / "private_data/pilot/normalized"
    db_path: Path = ROOT / "private_data/app.db"
    patient_password: str = ""
    nurse_password: str = ""
    model_url: str = ""
    model_key: str = ""
    model_name: str = ""
    ragflow_url: str = ""
    ragflow_key: str = ""
    ragflow_chat_id: str = ""
    timeout: float = 60

    @classmethod
    def from_env(cls):
        load_dotenv(ROOT / ".env")
        get = os.getenv
        database = get("DATABASE_URL", "sqlite:///./private_data/app.db")
        if not database.startswith("sqlite:///") or database == "sqlite:///:memory:":
            raise ValueError("DATABASE_URL must point to a local SQLite file")
        mode = get("APP_MODE", "offline")
        if mode not in {"offline", "local_rag", "ragflow"}:
            raise ValueError("APP_MODE must be offline, local_rag or ragflow")
        return cls(
            mode=mode,
            data_dir=ROOT / get("DATA_DIR", "private_data/pilot/normalized"),
            db_path=ROOT / database.removeprefix("sqlite:///"),
            patient_password=get("DEMO_PATIENT_PASSWORD", ""),
            nurse_password=get("DEMO_NURSE_PASSWORD", ""),
            model_url=get("MODEL_BASE_URL", "").rstrip("/"),
            model_key=get("MODEL_API_KEY", ""),
            model_name=get("MODEL_NAME", ""),
            ragflow_url=get("RAGFLOW_BASE_URL", "").rstrip("/"),
            ragflow_key=get("RAGFLOW_API_KEY", ""),
            ragflow_chat_id=get("RAGFLOW_CHAT_ID", ""),
            timeout=float(get("REQUEST_TIMEOUT_SECONDS", "60")),
        )
