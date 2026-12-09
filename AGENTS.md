# Project instructions for coding agents

Read docs/REQUIREMENTS.md, docs/IMPLEMENTATION_PLAN.md, docs/DATA_MANIFEST.md, docs/ARCHITECTURE.md and docs/ACCEPTANCE_TESTS.md before modifying code. Meeting requirements take precedence over the long-term project scope and student proposal. Keep DEVELOPMENT_LOG.md current.

- V0.1 is a local Chinese-language hemodialysis dietary education research demo. Budget: 60–120 minutes of implementation effort, zero new paid services unless explicitly authorized.
- Inspect repository, user-designated local data directories and existing environment first. Do not assume the ChatGPT uploads or HPC files are present on this computer. Do not search unrelated private directories or copy credentials.
- Reuse real pilot data and code if located. Never fabricate clinical evidence, citations, page numbers, patient data, experimental results, review status or test outcomes.
- Distinguish offline replay, live local retrieval, live LLM generation and RAGFlow integration. Do not silently fall back or label a placeholder as live.
- Use a common provider contract, local FastAPI + SQLite and lightweight browser UI. Preserve existing code and avoid unnecessary infrastructure.
- Single independent question per request; no model conversation memory or follow-up in V0.1.
- Evidence and readability are central. A citation or retrieval score is not medical validation.
- Enforce patient/nurse permissions server-side; keep original answers and append review records. No real patient use until required approvals and professional review.
- Public repository: never commit secrets, raw project documents, unapproved source PDFs, real patient data, local databases or private research artifacts. Review git status and staged diff before commit.
- Run actual tests; report failures and blockers accurately. Do not purchase cloud services, force push, or overwrite user changes. Ask before accessing HPC or external paid services if not already explicitly authorized.
