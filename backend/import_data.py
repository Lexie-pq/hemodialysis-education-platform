"""Validate and import normalized pilot data from a separate local export."""
import argparse
import json
import os
import tempfile
from pathlib import Path

from .app.corpus import Corpus


def import_data(source: Path, target: Path):
    source, target = source.resolve(), target.resolve()
    if not source.is_dir():
        raise ValueError("Source directory does not exist")
    if source == target or target in source.parents or source in target.parents:
        raise ValueError("Source and target must be separate directories")
    if target.exists() and any(target.iterdir()):
        raise ValueError("Target must be empty. Use a new directory for a new import.")
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as workspace:
        staging = Path(workspace) / "normalized"
        staging.mkdir()
        corpus = Corpus.load(source)
        if not corpus.evidence:
            raise ValueError("No evidence rows were available to import")
        for name, rows in (
            ("evidence.jsonl", corpus.evidence.values()),
            ("questions.jsonl", corpus.questions.values()),
            ("answers.jsonl", corpus.replays.values()),
        ):
            (staging / name).write_text(
                "".join(row.model_dump_json(exclude_none=True) + "\n" for row in rows),
                encoding="utf-8",
            )
        if corpus.source_map:
            (staging / "source_map.json").write_text(
                json.dumps(corpus.source_map, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
            )
        if target.exists():
            target.rmdir()
        os.rename(staging, target)
    return len(corpus.evidence), len(corpus.questions), len(corpus.replays)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    args = parser.parse_args()
    try:
        evidence, questions, replays = import_data(args.source, args.target)
    except (OSError, ValueError) as exc:
        parser.exit(1, f"{exc}\n")
    print(f"Imported {evidence} evidence rows, {questions} questions, {replays} replay answers")
