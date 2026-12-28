"""Exact-match educational summaries. Never assign nurse approval here."""
import hashlib
import json

from .schemas import AnswerText, EvidenceCard, ProviderResult


def cached(directory, key, row):
    """Read only explicitly selected candidates, never raw generation logs."""
    try:
        item = json.loads((directory / "faq_generated.json").read_text(encoding="utf-8"))[key]
        binding = hashlib.sha256(json.dumps(row, sort_keys=True).encode()).hexdigest()
        text = item["text"]
        if (item["id"] == key and item["binding"] == binding
                and isinstance(text, str) and 1 <= len(text.strip()) <= 450
                and item["model"] in {"Qwen3-1.7B", "Qwen3-0.6B"}
                and item["selected_sha256"] == hashlib.sha256(text.encode()).hexdigest()):
            return text, item["model"]
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        pass
    return None


def lookup(corpus, directory, question):
    try:
        entries = json.loads((directory / "faq.json").read_text(encoding="utf-8"))
        for q in corpus.questions.values():
            if (q.partition != "development" or q.answerability != "answerable"
                    or question.strip() != q.question or len(q.reference_evidence_ids) != 1):
                continue
            row = entries[q.question_id]
            e = corpus.evidence[q.reference_evidence_ids[0]]
            if (row["question"] != q.question or row["source"] != e.evidence_id
                    or row["page"] != e.page
                    or row["digest"] != hashlib.sha256(e.original_text.encode()).hexdigest()):
                return None
            selected = cached(directory, q.question_id, row)
            text, model = selected or (row["summary"], "")
            label = f"{model} 预先生成的解读" if model else "预写文献解读"
            provenance = {"method": "evidence_summary_v1", "source": e.evidence_id}
            if model:
                provenance.update(method="faq_model_cache_v1", model=model,
                                  digest=hashlib.sha256(text.encode()).hexdigest())
            return ProviderResult(
                disposition="evidence_only", message=label + "，待审阅",
                answer=AnswerText(conclusion=text + " [1]",
                                  explanation=[label + "，仅供研究演示，未经临床审核。"]),
                evidence=[EvidenceCard(**e.model_dump(), citation_number=1, cited=True)],
                provenance=provenance,
            )
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None
    return None
