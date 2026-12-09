import hashlib
import hmac
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

from .config import Settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
    username TEXT PRIMARY KEY,
    role TEXT NOT NULL CHECK (role IN ('patient', 'nurse')),
    salt TEXT NOT NULL,
    password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    username TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS answers (
    id INTEGER PRIMARY KEY,
    owner TEXT NOT NULL REFERENCES accounts(username),
    question TEXT NOT NULL,
    mode TEXT NOT NULL,
    original TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY,
    answer_id INTEGER NOT NULL REFERENCES answers(id),
    author TEXT NOT NULL REFERENCES accounts(username),
    rating TEXT NOT NULL,
    comment TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (answer_id, author)
);
CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY,
    answer_id INTEGER NOT NULL REFERENCES answers(id),
    reviewer TEXT NOT NULL REFERENCES accounts(username),
    decision TEXT NOT NULL,
    assessments TEXT NOT NULL,
    reason TEXT NOT NULL,
    revision TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS answers_owner ON answers(owner, id);
CREATE INDEX IF NOT EXISTS reviews_answer ON reviews(answer_id, id);
"""


@contextmanager
def connection(path: Path):
    db = sqlite3.connect(path, timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    try:
        with db:
            yield db
    finally:
        db.close()


def timestamp():
    return datetime.now(UTC).isoformat(timespec="seconds")


def password_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1).hex()


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def initialize(settings: Settings):
    settings.db_path.parent.mkdir(parents=True, exist_ok=True)
    with connection(settings.db_path) as db:
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript(SCHEMA)
        for username, password in (("patient", settings.patient_password), ("nurse", settings.nurse_password)):
            account = db.execute("SELECT * FROM accounts WHERE username = ?", (username,)).fetchone()
            if not password and not account:
                continue
            if account and password and hmac.compare_digest(account["password_hash"], password_hash(password, account["salt"])):
                continue
            salt = secrets.token_hex(16)
            digest = password_hash(password, salt) if password else ""
            db.execute(
                "INSERT INTO accounts VALUES (?, ?, ?, ?) ON CONFLICT(username) DO UPDATE SET "
                "salt=excluded.salt, password_hash=excluded.password_hash", (username, username, salt, digest),
            )
            db.execute("DELETE FROM sessions WHERE username = ?", (username,))
