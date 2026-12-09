# Requirements / V0.1

## Source priority
1. Supervisor meeting notes, 26 November 2026: current milestone.
2. Medical-engineering project application: long-term product and research direction.
3. Student FYP proposal: implementation and prior pilot reference, not an unconditional V0.1 checklist.
Original documents remain local; this is a derived engineering summary.

## Meeting scope
Build a small demo on the personal PC before server deployment. Begin with hemodialysis dietary health, initially a few dozen evidence-answerable questions. Supervisor explicitly named RAGFlow. Core deliverable: answer questions, provide evidence, and demonstrate the result. Pay particular attention to evidence validity and readability. Discussed account-separated user/nurse modes, user feedback without editing rights, nurse review of feedback, and single-question interaction without memory or follow-up. Server purchasing and reimbursement are deferred.

## Long-term project
Specialist education for hemodialysis patients and support for nurses: structured knowledge, patient context, reliable RAG, orchestration/retrieval/generation/evaluation agents, ongoing interaction and feedback-based improvement. Web or mini-program prototype; later professional and patient evaluation. These are not all current sprint tasks.

## V0.1 priorities (engineering decisions)
P0: local runnable UI, dietary question list and independent input, Chinese plain-language answer, linked evidence with source and actual passage, honest runtime/review status, insufficient-evidence handling.
P1: patient/nurse login and server authorization, feedback, nurse review and correction, persistent audit history.
P2: real RAGFlow integration when an authorized compatible service is available; live remote model integration if existing resources allow; expand to roughly 20–30 source-checked questions.

RAGFlow is a supervisor requirement, not optional for final compliance. A TF-IDF or offline prototype is an explicitly temporary compromise, not a claim that RAGFlow is complete. No cloud purchase in this sprint. No multi-agent framework, dynamic clinical profile, memory, reinforcement learning, reminders, lab interpretation or real patient trials in V0.1.
