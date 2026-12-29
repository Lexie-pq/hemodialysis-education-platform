import hmac
from contextvars import ContextVar
from dataclasses import replace
import os
import sqlite3
from collections import deque
from .workflow import Registration, Action, reuse, publish, category, escalate, notify, current_sources
from .extract import complete, FAILURES
from .schemas import EvidenceCard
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
from .providers import outside_scope, scope_result, LocalProvider, OfflineProvider, RagflowProvider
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


def prior_turns(db, owner, parent):
    turns = []
    for _ in range(5):
        if not parent:
            break
        row = db.execute("SELECT * FROM answers WHERE id=? AND owner=?", (parent, owner)).fetchone()
        if not row:
            raise HTTPException(404, "找不到这轮对话。")
        item = record(db, row, nested=True)
        response = item["reply"] or (item["answer"] or {}).get("conclusion", "")
        turns.append(dict(id=row["id"], question=row["question"], response=response))
        parent = item.get("parent_id")
    return turns[::-1]


def contextual(question, turns):
    if not turns:
        return question
    # Carry patient statements only. Never use an unreviewed model answer as evidence.
    previous = "；".join(t["question"] for t in turns)
    return "前文：" + previous[-300:] + "。本轮追问：" + question


def record(db, row, include_audit=False, nested=False):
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
    if not history and original["disposition"] == "verified":
        status = "approved"
    ticket = db.execute("SELECT * FROM escalations WHERE answer_id=?", (row["id"],)).fetchone()
    if ticket and ticket["closed"] and status == "not_applicable":
        status = "replied"
    if not include_audit and history:
        approved = max((i for i,h in enumerate(history) if h["decision"]=="approved"), default=-1)
        current = next((h["revision"] for h in reversed(history[:approved+1]) if h["revision"]), original["answer"])
    evidence = [dict(item) for item in original["evidence"]]
    if current != original["answer"]:
        cited = citation_numbers(AnswerText.model_validate(current))
        for item in evidence:
            item["cited"] = item["citation_number"] in cited
    result = {
        "id": row["id"], "question": row["question"], "mode": row["mode"], "created_at": row["created_at"],
        **original, "answer": current, "evidence": evidence, "review_status": status,
        "review_version": history[-1]["id"] if history else 0,
    }
    result.update(original_answer=original["answer"], revised=current != original["answer"],
                  awaiting=bool(ticket and not ticket["closed"]), reply=ticket["reply"] if ticket else None,
                  modified=history[-1]["created_at"] if history else None)
    if not nested and original.get("parent_id"):
        result["thread"] = prior_turns(db, row["owner"], original["parent_id"])
        if include_audit:
            result["question"] = contextual(row["question"], result["thread"])
    if not include_audit:
        result["notifications"] = [dict(n) for n in db.execute(
            "SELECT message, created FROM notifications WHERE answer_id=? ORDER BY id DESC", (row["id"],))]
    if include_audit:
        result["published"] = bool(db.execute("SELECT 1 FROM approved_answers WHERE answer_id=? AND active=1", (row["id"],)).fetchone())
        result["drafts"] = [dict(d) for d in db.execute("SELECT * FROM drafts WHERE answer_id=? ORDER BY id DESC", (row["id"],))]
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

    shared = os.getenv("FYP_SANDBOX_PASSWORD", "")
    sandbox = replace(settings, db_path=settings.db_path.with_name(settings.db_path.name + ".sandbox"),
                      patient_password=shared, nurse_password=shared)
    current_db = ContextVar("current_db", default=settings.db_path)

    @asynccontextmanager
    async def lifespan(app):
        initialize(settings)
        if shared:
            initialize(sandbox)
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
            with connection(current_db.get()) as db:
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

    attempts = deque()

    @app.middleware("http")
    async def same_origin(request: Request, call_next):
        if settings.demo and request.client and request.client.host not in {"127.0.0.1", "::1"}:
            return Response(status_code=403)
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            # Vite's proxy preserves the browser Host. The backend is loopback-only.
            origin = request.headers.get("origin")
            expected = settings.origin or f"{request.url.scheme}://{request.headers.get('host')}"
            if origin and origin != expected:
                return Response(status_code=403)
        if request.url.path.rstrip("/") in {"/api/auth/login", "/api/auth/register"}:
            now = time.monotonic()
            while attempts and now - attempts[0] >= 60:
                attempts.popleft()
            if len(attempts) >= 30:
                return Response(status_code=429)
            attempts.append(now)
        use_sandbox = shared and request.cookies.get(COOKIE, "").startswith("demo.")
        scope = current_db.set(sandbox.db_path if use_sandbox else settings.db_path)
        try:
            response = await call_next(request)
        finally:
            current_db.reset(scope)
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
            "answer_mode": settings.answer_mode,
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

    @app.post("/api/auth/register", status_code=201)
    def register(payload: Registration):
        current_db.set(settings.db_path)
        if payload.password != payload.confirm or payload.username in {"patient", "nurse", "admin"}:
            raise HTTPException(422, "请核对用户名及两次密码。")
        salt = secrets.token_hex(16)
        try:
            with connection(current_db.get()) as db:
                db.execute("INSERT INTO accounts VALUES (?, 'patient', ?, ?)",
                           (payload.username, salt, password_hash(payload.password, salt)))
        except sqlite3.IntegrityError:
            raise HTTPException(409, "用户名已使用。")
        return {"role": "patient"}

    @app.get("/api/contact")
    def contact(user: Annotated[dict, Depends(identify)]):
        return dict(zip(("name","phone","url","hours"), settings.contact))

    @app.post("/api/auth/login")
    def login(payload: Login, response: Response):
        isolated = shared and payload.username in {"patient", "nurse"} and hmac.compare_digest(
            payload.password.encode(), shared.encode())
        current_db.set(sandbox.db_path if isolated else settings.db_path)
        with connection(current_db.get()) as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM accounts WHERE username = ?", (payload.username,)).fetchone()
            if not row or not row["password_hash"]:
                raise HTTPException(401, "账号未配置或密码不正确。")
            if not hmac.compare_digest(row["password_hash"], password_hash(payload.password, row["salt"])):
                raise HTTPException(401, "账号未配置或密码不正确。")
            token = ("demo." if isolated else "") + secrets.token_urlsafe(32)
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
            with connection(current_db.get()) as db:
                db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(token),))
        response.delete_cookie(COOKIE, httponly=True, samesite="strict")

    @app.post("/api/ask", status_code=201)
    def ask(payload: Ask, user: Annotated[dict, Depends(identify)]):
        if user["role"] != "patient":
            raise HTTPException(403, "请使用患者演示账号提交问题。")
        with connection(current_db.get()) as db:
            turns = prior_turns(db, user["username"], payload.parent_id)
            query = contextual(payload.question, turns)
            result = None if turns else reuse(db, payload.question, app.state.corpus)
        if not turns and not result and settings.mode == "ragflow" and not outside_scope(query):
            from .faq import lookup
            result = lookup(app.state.corpus, settings.data_dir, payload.question)
        if not result:
            result = scope_result() if outside_scope(query) and settings.mode != "offline" else app.state.provider.ask(query)
        with connection(current_db.get()) as db:
            draft = None
            if (os.getenv("FYP_LLAMA_GRAMMAR") == "1" and result.answer
                    and result.disposition in {"generated_local", "generated_ragflow"}):
                draft = result.answer.model_dump_json()
                result = result.model_copy(update=dict(answer=None, disposition="evidence_only",
                    message="AI 草稿待核对，请确认原文的条件、数值和禁忌后再修订。"))
                for card in result.evidence:
                    card.cited = False
            pending = draft or (not result.answer and result.disposition != "evidence_only")
            if settings.mode == "ragflow" and not result.answer:
                from .preview import preview
                result = preview(app.state.corpus, settings.data_dir, query, result, app.state.provider)
            stored = result.model_dump(mode="json")
            if turns:
                stored["parent_id"] = payload.parent_id
            answer_id = db.execute(
                "INSERT INTO answers(owner, question, mode, original, created_at) VALUES (?, ?, ?, ?, ?)",
                (user["username"], payload.question, settings.mode, json.dumps(stored, ensure_ascii=False), timestamp()),
            ).lastrowid
            if draft:
                db.execute("INSERT INTO drafts(answer_id,base_version,author,instruction,body,created) VALUES(?,?,?,?,?,?)",
                           (answer_id,0,"model","待核对的 AI 草稿",draft,timestamp()))
            if pending:
                escalate(db, answer_id)
            return record(db, owned_answer(db, answer_id, user))

    @app.get("/api/answers/{answer_id}")
    def answer(answer_id: int, user: Annotated[dict, Depends(identify)]):
        with connection(current_db.get()) as db:
            return record(db, owned_answer(db, answer_id, user), user["role"] == "nurse")

    @app.get("/api/answers")
    def recent_answers(user: Annotated[dict, Depends(identify)]):
        if user["role"] != "patient":
            raise HTTPException(403, "此操作需要患者权限。")
        with connection(current_db.get()) as db:
            return [
                dict(row) for row in db.execute(
                    "SELECT id, question, created_at, (SELECT substr(message,1,24) FROM notifications n "
                    "WHERE n.answer_id=answers.id ORDER BY n.id DESC LIMIT 1) AS notice "
                    "FROM answers WHERE owner = ? ORDER BY id DESC",
                    (user["username"],),
                )
            ]

    @app.post("/api/answers/{answer_id}/feedback", status_code=204)
    def feedback(answer_id: int, payload: Feedback, user: Annotated[dict, Depends(identify)]):
        if user["role"] != "patient":
            raise HTTPException(403, "此操作需要患者权限。")
        with connection(current_db.get()) as db:
            db.execute("BEGIN IMMEDIATE")
            owned_answer(db, answer_id, user)
            if payload.rating == "explain":
                escalate(db, answer_id)
            db.execute("INSERT INTO feedback_events(answer_id,author,rating,comment,created) VALUES(?,?,?,?,?)",
                       (answer_id,user["username"],payload.rating,payload.comment,timestamp()))
            db.execute(
                "INSERT INTO feedback(answer_id, author, rating, comment, created_at) VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT(answer_id, author) DO UPDATE SET "
                "rating=excluded.rating, comment=excluded.comment, created_at=excluded.created_at",
                (answer_id, user["username"], payload.rating, payload.comment.strip(), timestamp()),
            )

    @app.get("/api/nurse/reviews")
    def queue(user: Annotated[dict, Depends(nurse)], status: Literal["all", "pending", "approved", "needs_review"] = "all"):
        with connection(current_db.get()) as db:
            rows = db.execute("""
                WITH summaries AS (
                    SELECT a.id, a.question, a.mode, a.created_at,
                        EXISTS(SELECT 1 FROM escalations e WHERE e.answer_id=a.id AND closed IS NULL) AS awaiting,
                        EXISTS(SELECT 1 FROM approved_answers p WHERE p.answer_id=a.id AND active=1) AS published,
                        CASE r.decision
                            WHEN 'approved' THEN 'approved'
                            WHEN 'needs_review' THEN 'needs_review'
                            WHEN 'corrected' THEN 'pending'
                            ELSE CASE WHEN json_extract(a.original, '$.disposition') IN
                                ('offline_replay', 'generated_local', 'generated_ragflow', 'evidence_only')
                                THEN 'pending'
                                WHEN json_extract(a.original,'$.disposition')='verified' THEN 'approved'
                                WHEN EXISTS(SELECT 1 FROM escalations e WHERE e.answer_id=a.id AND closed IS NOT NULL)
                                THEN 'replied' ELSE 'not_applicable' END
                        END AS review_status,
                        EXISTS(SELECT 1 FROM feedback f WHERE f.answer_id = a.id) AS has_feedback
                    FROM answers a LEFT JOIN reviews r ON r.id = (
                        SELECT max(id) FROM reviews WHERE answer_id = a.id
                    )
                )
                SELECT * FROM summaries WHERE ? = 'all' OR review_status = ? ORDER BY id DESC
            """, (status, status)).fetchall()
            return [dict(row, category=category(row["question"])) for row in rows]

    @app.post("/api/nurse/reviews/{answer_id}", status_code=201)
    def review(answer_id: int, payload: Review, user: Annotated[dict, Depends(nurse)], version: int):
        with connection(current_db.get()) as db:
            db.execute("BEGIN IMMEDIATE")
            row = owned_answer(db, answer_id, user)
            current = record(db, row, True)
            if current["review_version"] != version:
                raise HTTPException(409, "记录已有新的审阅，请刷新后重试。")
            if current["review_status"] in {"not_applicable","replied"}:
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
            db.execute("UPDATE approved_answers SET active=0 WHERE answer_id=?", (answer_id,))
            if payload.decision == "approved":
                db.execute("UPDATE escalations SET closed=? WHERE answer_id=? AND closed IS NULL", (timestamp(),answer_id))
                notify(db,answer_id,"护士已确认回答")
            else:
                notify(db,answer_id,"护士正在复核")
            return record(db, row, include_audit=True)

    @app.post("/api/nurse/actions/{answer_id}/{action}")
    def act(answer_id: int, action: Literal["publish","withdraw","reply","assist","save"],
            payload: Action, user: Annotated[dict, Depends(nurse)]):
        def load(db):
            item = record(db, owned_answer(db, answer_id, user), True)
            if payload.version != item["review_version"]:
                raise HTTPException(409, "版本已变更，请刷新。")
            return item

        if action == "assist":
            with connection(current_db.get()) as db:
                item = load(db)
            previous = item["answer"]
            if payload.draft_id is not None:
                draft = next((d for d in item["drafts"] if d["id"] == payload.draft_id
                              and d["base_version"] == payload.version), None)
                if not draft:
                    raise HTTPException(409, "草稿已过期。")
                previous = json.loads(draft["body"])
            if not payload.text.strip() or not current_sources(item["evidence"], app.state.corpus):
                raise HTTPException(422, "需要修改要求及有效证据。")
            cards = [EvidenceCard.model_validate(c) for c in item["evidence"]]
            try:
                draft = complete(app.state.provider, item["question"], cards, payload.text, previous)
            except FAILURES:
                draft = None
            if not draft:
                raise HTTPException(503, "模型繁忙、不可用或草稿未通过校验，请手动编辑。")
            body = draft.model_dump_json()
        with connection(current_db.get()) as db:
            db.execute("BEGIN IMMEDIATE")
            item = load(db)
            if action == "publish":
                if item.get("parent_id"):
                    raise HTTPException(422, "含个人上下文的追问不能发布为通用答案。")
                publish(db,item,app.state.corpus,user,payload.general,payload.equivalents)
            elif action == "withdraw":
                db.execute("UPDATE approved_answers SET active=0 WHERE answer_id=?", (answer_id,))
            elif action == "reply":
                if not payload.text.strip() or not item["awaiting"]:
                    raise HTTPException(409, "请核对待回复状态和内容。")
                db.execute("UPDATE escalations SET closed=?,reply=?,responder=? WHERE answer_id=?",
                           (timestamp(),payload.text,user["username"],answer_id))
                notify(db,answer_id,"护士回复 · " + payload.text)
            else:
                if action == "save":
                    if not payload.text.strip():
                        raise HTTPException(422, "草稿为空。")
                    body = AnswerText(conclusion=payload.text).model_dump_json()
                db.execute("INSERT INTO drafts(answer_id,base_version,author,instruction,body,created) VALUES(?,?,?,?,?,?)",
                           (answer_id,payload.version,user["username"],payload.text if action=="assist" else "",body,timestamp()))
            return load(db)

    from .studio import install
    install(app, nurse, current_db, settings)

    frontend = ROOT / "frontend/dist"
    if (frontend / "index.html").is_file():
        app.mount("/assets", StaticFiles(directory=frontend / "assets"), name="frontend-assets")

        @app.get("/", include_in_schema=False)
        def home():
            return FileResponse(frontend / "index.html")

    return app


app = create_app()
