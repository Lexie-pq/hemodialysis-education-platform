# Local-first architecture

## V2.0 · 2026-12-28

SQLite answers.original 保存问题对应初始结果和证据，reviews 追加正式修订与版本事件。drafts 单独存草稿，approved_answers 储存发布快照及生效标志。escalations、notifications、feedback_events 承接回复、消息及反馈记录。使用 BEGIN IMMEDIATE 与版本号防审阅覆盖。RAGFlow dataset 和本地检索共用单次受限生成及草稿校验。原生聊天与离线回放保留兼容路径。

V1.0 deployment path (pending runtime verification): SSH forwarding → loopback Nginx → private FastAPI worker → read-only corpus and SQLite volume. See [deployment](DEPLOYMENT.md). Optional model calls use a rolling per-process limit. Review assessments store optional error types in JSON alongside four ratings. Older records decode with an empty error list.

Browser React/Vite (plain CSS) -> FastAPI -> provider interface -> local TF-IDF / optional remote model or RAGFlow. SQLite stores accounts, answers, feedback and append-only nurse reviews. All run on personal PC except optional model or RAGFlow services. No Docker or new cloud subscription required for the initial shell.

Modes:
- offline: exact-match replay of actual historical question/answer/evidence records; unsupported questions clearly unavailable; no live generation.
- local_rag: actual character 2–3 gram TF-IDF retrieval over verified passages; if no authorized model configured, display retrieved evidence only, not a generated answer. If model configured, generate with explicit evidence IDs, preserve conditions and validate references.
- ragflow: remote HTTP API with configured base URL/key/chat ID, actual installed version checked against documentation, isolated session per question. No silent fallback.
- missing data / configuration: explicit status, no clinical content fabricated.

Use environment variables; keys backend-only. Configure API timeout, source IDs and provider errors. Never expose secrets in Vite variables. Use existing HPC only for approved scheduled experiments or authorized API via SSH tunnel; no assumption of persistent service or port forwarding. Model endpoint may be OpenAI-compatible if verified. No service on HPC login node.

Common response: id, question, answer (nullable), mode, disposition, review_status, created_at, evidence [{id, citation_number, document_id, title, chunk_id, page, section, content, population, conditions, source_url}]. Unknown values null; distinguish retrieval candidates from cited passages. Validate citation IDs, not claim clinical accuracy.

Future: same frontend can use real RAGFlow, PostgreSQL and agent workflow behind the API. Server deployment and costs require separate approval.
