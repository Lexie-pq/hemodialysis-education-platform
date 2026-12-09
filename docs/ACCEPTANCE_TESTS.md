# Acceptance checklist

- [ ] Local browser opens; responsive Chinese patient UI; runtime mode visible.
- [ ] Preset questions originate from verified data; independent custom question accepted only as supported by current mode.
- [ ] Actual retrieved or historical evidence shows original passage, source title and known location; citation IDs link to correct cards; unknown pages marked unknown.
- [ ] Offline replay accurately labeled; arbitrary unsupported questions unavailable; no silent fallback.
- [ ] Live local retrieval and generation distinguished; missing model produces evidence-only view.
- [ ] RAGFlow real request tested if service configured; otherwise explicitly not connected.
- [ ] Plain language preserves conditions, population and professional roles; review status not equated with automatic verification.
- [ ] Insufficient evidence and out-of-scope handling; no cross-question model memory.
- [ ] Patient feedback visible to nurse; patient cannot edit answer or call nurse endpoint; ownership checks.
- [ ] Nurse correction and reason appended; original answer preserved.
- [ ] Records survive restart; real patient use excluded.
- [ ] Frontend build and backend tests actually run; report commands and results.
- [ ] No secrets, raw documents or private data staged; README and log accurate.

Do not mark any item passed without evidence from a run or inspection. All items initially unchecked.
