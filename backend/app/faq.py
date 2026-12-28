"""Exact-match educational summaries. Never assign nurse approval here."""
import hashlib
import json

from .schemas import AnswerText, EvidenceCard, ProviderResult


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
            return ProviderResult(
                disposition="evidence_only", message="预写文献解读，待审阅",
                answer=AnswerText(conclusion=row["summary"] + " [1]",
                                  explanation=["文献解读，仅供研究演示，未经临床审核。"]),
                evidence=[EvidenceCard(**e.model_dump(), citation_number=1, cited=True)],
                provenance={"method": "evidence_summary_v1", "source": e.evidence_id},
            )
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None
    return None
