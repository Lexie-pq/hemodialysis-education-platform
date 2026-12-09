# hemodialysis-education-platform
Evidence-grounded LLM and Agentic RAG platform for personalized hemodialysis patient education.

## V0.1: local-first research demo

Status: planning documents initialized; application not implemented or tested yet. The initial target is a Chinese single-question dietary education demo with traceable evidence, readability and nurse review. No new paid cloud services are required for the initial development shell. RAGFlow is a required integration target; offline replay or lightweight retrieval is a temporary, explicitly labeled alternative.

## Start development

Clone this repository and open it in VS Code. Ask Codex to read AGENTS.md and the following documents before implementation:

- [Requirements](docs/REQUIREMENTS.md)
- [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
- [Data manifest](docs/DATA_MANIFEST.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Acceptance tests](docs/ACCEPTANCE_TESTS.md)
- [Development log](docs/DEVELOPMENT_LOG.md)

The actual pilot artifacts have not been supplied to this repository. Follow the data manifest to locate them in user-designated local or HPC directories. Keep original documents, credentials and runtime databases outside version control. Copy `.env.example` to `.env` locally only when configuring the application. Actual startup commands will be documented after implementation and testing.

Research prototype only; not for clinical use without appropriate approvals and professional review.
