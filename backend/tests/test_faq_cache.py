import hashlib
import json
from types import SimpleNamespace

from backend.app.faq import lookup
from backend.app.faq_generation import fingerprint
from backend.app.schemas import Evidence, Question


def test_curated_cache_binding(tmp_path):
    e = Evidence(evidence_id="d", document_id="source", title="test", page=1, original_text="fixture")
    q = Question(question_id="q", category="nutrition", question="Example?", reference_evidence_ids=["d"])
    corpus = SimpleNamespace(questions={"q": q}, evidence={"d": e})
    row = dict(question=q.question, source="d", page=1, summary="fallback",
               digest=hashlib.sha256(e.original_text.encode()).hexdigest())
    base = tmp_path / "faq.json"
    base.write_text(json.dumps({"q": row}))
    cache = tmp_path / "faq_generated.json"
    item = dict(id="q", text="sample", binding=fingerprint(row), model="Qwen3-1.7B",
                selected_sha256=hashlib.sha256(b"sample").hexdigest())

    def read():
        return lookup(corpus, tmp_path, q.question)

    assert read().answer.conclusion == "fallback [1]"
    cache.write_text(json.dumps({"q": item}))
    assert read().answer.conclusion == "sample [1]"
    assert read().provenance["model"] == "Qwen3-1.7B"
    assert read().disposition == "evidence_only" and read().evidence[0].cited
    assert not lookup(corpus, tmp_path, "Different?")
    cache.write_text(json.dumps({"q": dict(item, text="changed")}))
    assert read().answer.conclusion == "fallback [1]"
    cache.write_text(json.dumps({"q": item}))
    base.write_text(json.dumps({"q": dict(row, summary="updated")}))
    assert read().answer.conclusion == "updated [1]"
    e.original_text = "replacement"
    assert read() is None
