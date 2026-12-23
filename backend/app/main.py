import hmac
import json
import secrets
import time
from contextlib import asynccontextmanager
from urllib.parse import urlsplit
from typing import Annotated, Literal

from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .config import ROOT, Settings
from .corpus import Corpus, citation_numbers
from .database import connection, initialize, password_hash, timestamp, token_hash
from .providers import LocalProvider, OfflineProvider, RagflowProvider
from .schemas import AnswerText, Ask, Feedback, Login, Review

COOKIE = "fyp_demo"
SESSION_SECONDS = 8 * 60 * 60
PROVIDERS = {"offline": OfflineProvider, "local_rag": LocalProvider, "ragflow": RagflowProvider}
REVIEWABLE = {"offline_replay", "generated_local", "generated_ragflow", "evidence_only"}


def decode_review(row):
    item = dict(row)
    item["assessments"] = json.loads(item["assessments"])
    item["error_types"] = item["assessments"].pop("error_types", [])
    item["revision"] = json.loads(item["revision"]) if item["revision"] else None
    return item


def record(db, row, include_audit=False):
    original = json.loads(row["original"])
    history = [
        decode_review(item) for item in db.execute(
            "SELECT * FROM reviews WHERE answer_id = ? ORDER BY id", (row["id"],),
        )
    ]
    current = next((item["revision"] for item in reversed(history) if item["revision"]), original["answer"])
    status = "pending" if original["disposition"] in REVIEWABLE else "not_applicable"
    if history:
        status = {"corrected": "pending", "approved": "approved", "needs_review": "needs_review"}[history[-1]["decision"]]
    evidence = [dict(item) for item in original["evidence"]]
    if current != original["answer"]:
        cited = citation_numbers(AnswerText.model_validate(current))
        for item in evidence:
            item["cited"] = item["citation_number"] in cited
    result = {
        "id": row["id"], "question": row["question"], "mode": row["mode"], "created_at": row["created_at"],
        **original, "answer": current, "evidence": evidence, "review_status": status,
        "revised": any(item["revision"] for item in history), "review_version": history[-1]["id"] if history else 0,
    }
    if include_audit:
        result["original"] = original
        result["reviews"] = history
        result["feedback"] = [
            dict(item) for item in db.execute(
                "SELECT * FROM feedback WHERE answer_id = ? ORDER BY id", (row["id"],),
            )
        ]
    return result


def owned_answer(db, answer_id, user):
    row = db.execute("SELECT * FROM answers WHERE id = ?", (answer_id,)).fetchone()
    if row is None or (user["role"] != "nurse" and row["owner"] != user["username"]):
        raise HTTPException(404, "找不到这条记录。")
    return row


def create_app(settings: Settings | None = None):
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app):
        initialize(settings)
        try:
            corpus = Corpus.load(settings.data_dir)
            app.state.data_error = False
        except (OSError, ValueError):
            corpus = Corpus({}, {}, {}, {})
            app.state.data_error = True
        app.state.corpus = corpus
        provider_class = PROVIDERS[settings.mode]
        app.state.provider = (
            OfflineProvider(corpus) if settings.mode == "offline" else provider_class(corpus, settings)
        )
        yield

    app = FastAPI(title="Hemodialysis Dietary Education Platform", lifespan=lifespan,
                  openapi_url=None if settings.production else "/openapi.json")
    hosts = ["localhost", "127.0.0.1", urlsplit(settings.origin).hostname or "localhost"]
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)

    def identify(token: Annotated[str | None, Cookie(alias=COOKIE)] = None):
        if token:
            with connection(settings.db_path) as db:
                user = db.execute(
                    "SELECT a.username, a.role FROM sessions s JOIN accounts a USING(username) "
                    "WHERE s.token_hash = ? AND s.expires_at > ?", (token_hash(token), int(time.time())),
                ).fetchone()
            if user:
                return dict(user)
        raise HTTPException(401, "请先登录演示账号。")

    def nurse(user: Annotated[dict, Depends(identify)]):
        if user["role"] != "nurse":
            raise HTTPException(403, "此操作需要护士权限。")
        return user

    @app.middleware("http")
    async def same_origin(request: Request, call_next):
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            # Vite's proxy preserves the browser Host. The backend is loopback-only.
            origin = request.headers.get("origin")
            expected = settings.origin or f"{request.url.scheme}://{request.headers.get('host')}"
            if origin and origin != expected:
                return Response(status_code=403)
        response = await call_next(request)
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/api/health")
    def health():
        corpus = app.state.corpus
        provider = app.state.provider
        model_configured = bool(settings.model_url and settings.model_name)
        ragflow_configured = bool(settings.ragflow_url and settings.ragflow_key and settings.ragflow_chat_id)
        return {
            "status": "ok",
            "mode": settings.mode,
            "available": provider.available,
            "data_status": "invalid" if app.state.data_error else "configured" if corpus.evidence else "unconfigured",
            "evidence_count": len(corpus.evidence),
            "question_count": len(provider.questions()),
            "replay_count": len(corpus.replays),
            "model_status": "configured_unverified" if model_configured else "unconfigured",
            "ragflow_status": "configured_unverified" if ragflow_configured else "disconnected",
        }

    @app.get("/api/questions")
    def questions(request: Request):
        if settings.production:
            identify(request.cookies.get(COOKIE))
        return [
            {"id": item.question_id, "category": item.category, "question": item.question}
            for item in app.state.provider.questions()
        ]

    @app.post("/api/auth/login")
    def login(payload: Login, response: Response):
        with connection(settings.db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM accounts WHERE username = ?", (payload.username,)).fetchone()
            if not row or not row["password_hash"]:
                raise HTTPException(401, "账号未配置或密码不正确。")
            if not hmac.compare_digest(row["password_hash"], password_hash(payload.password, row["salt"])):
                raise HTTPException(401, "账号未配置或密码不正确。")
            token = secrets.token_urlsafe(32)
            now = int(time.time())
            db.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
            db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (token_hash(token), payload.username, now + SESSION_SECONDS))
        response.set_cookie(COOKIE, token, secure=bool(settings.origin), httponly=True, samesite="strict", max_age=SESSION_SECONDS)
        return {"username": row["username"], "role": row["role"]}

    @app.get("/api/auth/me")
    def me(user: Annotated[dict, Depends(identify)]):
        return user

    @app.post("/api/auth/logout", status_code=204)
    def logout(response: Response, token: Annotated[str | None, Cookie(alias=COOKIE)] = None):
        if token:
            with connection(settings.db_path) as db:
                db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(token),))
        response.delete_cookie(COOKIE, httponly=True, samesite="strict")

    @app.post("/api/ask", status_code=201)
    def ask(payload: Ask, user: Annotated[dict, Depends(identify)]):
        if user["role"] != "patient":
            raise HTTPException(403, "请使用患者演示账号提交问题。")
        result = app.state.provider.ask(payload.question)
        with connection(settings.db_path) as db:
            answer_id = db.execute(
                "INSERT INTO answers(owner, question, mode, original, created_at) VALUES (?, ?, ?, ?, ?)",
                (user["username"], payload.question, settings.mode, result.model_dump_json(), timestamp()),
            ).lastrowid
            return record(db, owned_answer(db, answer_id, user))

    @app.get("/api/answers/{answer_id}")
    def answer(answer_id: int, user: Annotated[dict, Depends(identify)]):
        with connection(settings.db_path) as db:
            return record(db, owned_answer(db, answer_id, user), user["role"] == "nurse")

    @app.get("/api/answers")
    def recent_answers(user: Annotated[dict, Depends(identify)]):
        if user["role"] != "patient":
            raise HTTPException(403, "此操作需要患者权限。")
        with connection(settings.db_path) as db:
            return [
                dict(row) for row in db.execute(
                    "SELECT id, question FROM answers WHERE owner = ? ORDER BY id DESC LIMIT 10",
                    (user["username"],),
                )
            ]

    @app.post("/api/answers/{answer_id}/feedback", status_code=204)
    def feedback(answer_id: int, payload: Feedback, user: Annotated[dict, Depends(identify)]):
        if user["role"] != "patient":
            raise HTTPException(403, "此操作需要患者权限。")
        with connection(settings.db_path) as db:
            owned_answer(db, answer_id, user)
            db.execute(
                "INSERT INTO feedback(answer_id, author, rating, comment, created_at) VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT(answer_id, author) DO UPDATE SET "
                "rating=excluded.rating, comment=excluded.comment, created_at=excluded.created_at",
                (answer_id, user["username"], payload.rating, payload.comment.strip(), timestamp()),
            )

    @app.get("/api/nurse/reviews")
    def queue(user: Annotated[dict, Depends(nurse)], status: Literal["all", "pending", "approved", "needs_review"] = "all"):
        with connection(settings.db_path) as db:
            rows = db.execute("""
                WITH summaries AS (
                    SELECT a.id, a.question, a.mode, a.created_at,
                        CASE r.decision
                            WHEN 'approved' THEN 'approved'
                            WHEN 'needs_review' THEN 'needs_review'
                            WHEN 'corrected' THEN 'pending'
                            ELSE CASE WHEN json_extract(a.original, '$.disposition') IN
                                ('offline_replay', 'generated_local', 'generated_ragflow', 'evidence_only')
                                THEN 'pending' ELSE 'not_applicable' END
                        END AS review_status,
                        EXISTS(SELECT 1 FROM feedback f WHERE f.answer_id = a.id) AS has_feedback
                    FROM answers a LEFT JOIN reviews r ON r.id = (
                        SELECT max(id) FROM reviews WHERE answer_id = a.id
                    )
                )
                SELECT * FROM summaries WHERE ? = 'all' OR review_status = ? ORDER BY id DESC
            """, (status, status)).fetchall()
            return [dict(row) for row in rows]

    @app.post("/api/nurse/reviews/{answer_id}", status_code=201)
    def review(answer_id: int, payload: Review, user: Annotated[dict, Depends(nurse)], version: int):
        with connection(settings.db_path) as db:
            db.execute("BEGIN IMMEDIATE")
            row = owned_answer(db, answer_id, user)
            current = record(db, row)
            if current["review_version"] != version:
                raise HTTPException(409, "记录已有新的审阅，请刷新后重试。")
            if current["review_status"] == "not_applicable":
                raise HTTPException(422, "这条记录没有可审阅的回答或证据。")
            if payload.decision == "approved" and current["answer"] is None:
                raise HTTPException(422, "请先保存有证据支持的修订回答。")
            if payload.revision:
                cited = citation_numbers(payload.revision)
                allowed = {item["citation_number"] for item in current["evidence"]}
                if not cited or not cited <= allowed:
                    raise HTTPException(422, "修订回答必须引用记录中已有的证据编号，如 [1]。")
            db.execute(
                "INSERT INTO reviews(answer_id, reviewer, decision, assessments, reason, revision, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                (answer_id, user["username"], payload.decision,
                 json.dumps({**payload.assessments.model_dump(), "error_types": payload.error_types}),
                 payload.reason, payload.revision.model_dump_json() if payload.revision else None, timestamp()),
            )
            return record(db, row, include_audit=True)

    frontend = ROOT / "frontend/dist"
    if (frontend / "index.html").is_file():
        app.mount("/assets", StaticFiles(directory=frontend / "assets"), name="frontend-assets")

        @app.get("/", include_in_schema=False)
        def home():
            return FileResponse(frontend / "index.html")

    return app


app = create_app()
