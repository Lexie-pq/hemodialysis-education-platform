# V0.1 execution plan (60–120 min target, not a guarantee)

0–15 min: read all docs, inspect local tooling and authorized data folders. Record Node/Python/Git versions, pilot paths, available model/RAGFlow connectivity. Do not install large models or Docker. If data unavailable, implement honest empty state and synthetic nonclinical tests.
15–40 min: React/Vite responsive Chinese UI; dietary categories (potassium, phosphorus, nutrition), question list, independent question input, loading/error/empty states. Answer area with core conclusion, short paragraphs, inline citations and expandable evidence cards. Large legible font, neutral teal, clear status. No fabricated metrics or branding as official hospital software.
40–65 min: FastAPI, SQLite, provider contract, offline replay and local TF-IDF if real data found. Optional remote model with evidence-only generation prompt and reference validation. RAGFlow adapter configurable; verify API only if service available. Expose health and mode status.
65–90 min: minimal patient/nurse demo accounts initialized from local config, hashed passwords, server sessions/role checks. Feedback and nurse queue; answer/source/feedback side by side; approve, correct with reason or request review; preserve original and review history. Do not show unreviewed answers to actual patients.
90–105 min: evidence linkage, source location, applicability conditions, insufficient evidence/out-of-scope handling; expand verified FAQ only if time allows.
105–120 min: run builds, backend and workflow tests; document actual run commands, data configuration, limitations and commits. Prioritize P0 before P1/P2. If time runs out, state what is missing rather than pretending complete.

## Suggested project layout
frontend/src/{components,pages,services,types}; backend/app/{main.py,config.py,database.py,schemas.py,auth.py,routes/,providers/}; backend/tests/; private_data/ (ignored).
API: GET /api/health, GET /api/questions, POST /api/ask, GET /api/answers/{id}, POST /api/answers/{id}/feedback, POST /api/auth/login, POST /api/auth/logout, GET /api/auth/me, GET /api/nurse/reviews, POST /api/nurse/reviews/{id}. Patient owns records; nurse routes checked server-side.

## Generation constraints
Answer in simplified Chinese using only supplied evidence. Preserve population, clinical conditions, exceptions, numerical units, uncertainty and professional roles. Explain terms without adding unsupported claims. Cite actual evidence IDs. If unsupported, out of scope, urgent symptoms or individualized treatment decisions, provide appropriate limitation/referral, not invented prescriptions. Single independent question, no follow-up. Clearly mark review status.

## Deliverable
Runnable local demo plus actual test report and README. Record exact data files found, current mode, verified integrations and blockers. No new paid services, no clinical deployment, no force push. Commit incremental changes after checking staged content.
