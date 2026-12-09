# Data manifest and handoff

## Known from the proposal, not verified as files in this repository
Pilot corpus pilot-v0.2: 63 passages from 3 of 25 inventoried PDFs; 12 fixed questions, 24 paired standard/plain-language answers; 3 separate debugging questions. Character 2–3 gram TF-IDF, cosine ranking, top 3 passages for generation, Qwen2-7B-Instruct on A40. Proposal Appendix D pp. 38–41 (PDF pp. 41–44) describes the pilot and partial results. It is not a replacement for the complete dataset.

| Source ID | Source | Locator |
|---|---|---|
| D11 | Maintenance hemodialysis hyperkalemia best evidence summary | DOI 10.11675/j.issn.0253-4304.2023.23.16 |
| D12 | Adult maintenance hemodialysis hyperphosphatemia best evidence summary | DOI 10.3760/cma.j.cn115682-20230404-01317 |
| D19 | Chinese CKD nutrition therapy guideline (2021) | DOI 10.3760/cma.j.cn112137-20201211-03338 |

## Local handoff paths (proposed, NOT existing or verified)
Place original requirements documents under private_data/reference/:
- meeting-11.26.docx
- 瑞金项目_陈斌(2).doc
- Qian_Peng_2359954.pdf

Place authorized source PDFs under private_data/sources/; original pilot files under private_data/pilot/original/; normalized runtime data under private_data/pilot/normalized/.
Expected normalized files:
- evidence.jsonl: evidence_id, document_id, title, page (PDF page, 1-based or null), section, original_text, population, conditions, source_url/doi.
- questions.jsonl: question_id, category, question, reference_evidence_ids, answerability; separate development/test partitions.
- answers.jsonl: question_id, style, answer_text, retrieved_evidence_ids, citation_mapping, model, run_id.
- source_map.json: document_id to actual filename, title, DOI and page conventions.
These names and schema are proposed contracts, not claims about original filenames. Write an importer for actual discovered formats rather than editing originals.

## Discovery procedure
1. Inspect repository tree and private_data/ if present. Ask user for actual prior FYP experiment directory or a user-designated HPC working directory if missing.
2. In that directory only, locate JSON/JSONL/CSV/TSV, notebooks, scripts and logs using filenames/content containing pilot-v0.2, D11, D12, D19, TF-IDF, Qwen or evidence. Record exact paths and counts; inspect schema and source mappings.
3. If data exists only on HPC, use user-approved SSH/SCP or existing VS Code Remote SSH connection. Obtain exact remote hostname, username and project path from user or existing approved config; do not invent them or commit credentials. Copy only authorized experiment artifacts into private_data/pilot/original/.
4. Validate unique IDs, source joins, passage counts, question-answer joins, citation targets and actual page mappings; report discrepancies. Keep originals unchanged.
5. Missing real data: show explicit data-not-configured status, or use clearly labeled nonclinical fixtures for UI testing only. No invented medical claims or source passages. Do not automatically download or redistribute copyrighted documents.
6. Expand the question bank only after checking source support. Never index held-out reference answers or scoring annotations in the retrieval corpus.

Status at initialization: only the proposal and project requirements were available to ChatGPT; full pilot corpus, answers, source PDFs, original scripts and actual local/HPC locations have NOT been supplied or verified. This public repository must not contain raw research files by default.
