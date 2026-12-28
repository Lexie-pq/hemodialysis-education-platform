import json
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import TypeVar

from pydantic import BaseModel

from .schemas import AnswerText, Evidence, Question, Replay

T = TypeVar("T", bound=BaseModel)
CITATION = re.compile(r"\[(\d+)\]")


def canonical(question: str) -> str:
    return unicodedata.normalize("NFKC", question).strip().casefold().rstrip("?.!。！？").strip()


def citation_numbers(answer: AnswerText) -> set[int]:
    return {
        int(number)
        for part in (answer.conclusion, *answer.explanation, answer.population or "", answer.conditions or "")
        for number in CITATION.findall(part)
    }


def read_rows(directory: Path, filename: str, schema: type[T]) -> list[T]:
    path = directory / filename
    if not path.exists():
        return []
    rows = []
    for number, line in enumerate(path.read_text(encoding="utf-8-sig").splitlines(), 1):
        if line.strip():
            try:
                rows.append(schema.model_validate_json(line))
            except ValueError:
                raise ValueError(f"{filename}, line {number}: invalid {schema.__name__} row") from None
    return rows


def unique(rows, key, label):
    result = {}
    for row in rows:
        identifier = key(row)
        if identifier in result:
            raise ValueError(f"Duplicate {label}: {identifier}")
        result[identifier] = row
    return result


@dataclass
class Corpus:
    evidence: dict[str, Evidence]
    questions: dict[str, Question]
    replays: dict[tuple[str, str], Replay]
    source_map: dict

    @classmethod
    def load(cls, directory: Path):
        evidence = unique(read_rows(directory, "evidence.jsonl", Evidence), lambda row: row.evidence_id, "evidence ID")
        questions = unique(read_rows(directory, "questions.jsonl", Question), lambda row: row.question_id, "question ID")
        replays = unique(read_rows(directory, "answers.jsonl", Replay), lambda row: (row.question_id, row.style), "replay")
        unique(questions.values(), lambda row: canonical(row.question), "question text")
        for row in questions.values():
            if len(set(row.reference_evidence_ids)) != len(row.reference_evidence_ids):
                raise ValueError(f"{row.question_id}: duplicate evidence mapping")
            if not set(row.reference_evidence_ids) <= evidence.keys():
                raise ValueError(f"{row.question_id}: missing reference evidence")
        for row in replays.values():
            retrieved = set(row.retrieved_evidence_ids)
            cited = set(row.citation_mapping.values())
            numbers = set(row.citation_mapping)
            inline = {int(number) for number in CITATION.findall(row.answer_text)}
            if (
                row.question_id not in questions or not cited or not inline
                or not inline <= numbers or min(numbers) < 1
                or len(retrieved) != len(row.retrieved_evidence_ids)
                or len(cited) != len(numbers)
                or not cited <= retrieved or not retrieved <= evidence.keys()
            ):
                raise ValueError(f"{row.question_id}: invalid replay evidence or citation mapping")
        source_path = directory / "source_map.json"
        source_map = json.loads(source_path.read_text(encoding="utf-8-sig")) if source_path.exists() else {}
        if not isinstance(source_map, dict):
            raise ValueError("source_map.json must contain an object")
        if source_map:
            for row in evidence.values():
                if row.document_id not in source_map:
                    raise ValueError(f"{row.evidence_id}: document missing from source map")
        return cls(evidence, questions, replays, source_map)
