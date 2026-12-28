"""Generate private FAQ candidates using the project's internal llama.cpp server."""
import hashlib
import json
from pathlib import Path

import httpx


def fingerprint(row):
    return hashlib.sha256(json.dumps(row, sort_keys=True).encode()).hexdigest()


def generate(directory, ids, rewrite=""):
    rows = json.loads((directory / "faq.json").read_text())
    sources = {e["evidence_id"]: e for e in map(json.loads, (directory / "evidence.jsonl").read_text().splitlines())}
    with httpx.Client(base_url="http://fyp-qwen:8080/v1/", timeout=100, trust_env=False) as client:
        for key in ids:
            row = rows[key]
            evidence = sources[row["source"]]
            raw = evidence["original_text"]
            assert hashlib.sha256(raw.encode()).hexdigest() == row["digest"]
            prompt = (
                "请给血液透析患者写一段简短、亲切、准确的中文回复。先直接回答，再解释原因或做法。"
                "保留解读中的适用条件、数值、禁用和证据局限，不添加新信息。只写两三句正文，不用标题、引用或问候。\n"
                f"依据：{raw}\n解读：{row['summary']}\n问题：{row['question']} /no_think"
            )
            if rewrite:
                prompt = f"问题：{row['question']}\n{rewrite}\n{row['summary']} /no_think"
            r = client.post("chat/completions", json={
                "model": "qwen", "messages": [{"role": "user", "content": prompt}],
                "stop": ["\n\n"], "temperature": 0, "max_tokens": 180, "seed": 42,
            })
            r.raise_for_status()
            choice = r.json()["choices"][0]
            if choice["finish_reason"] == "stop":
                answer = choice["message"]["content"].split("</think>")[-1].strip()
                print(json.dumps(dict(id=key, binding=fingerprint(row), text=answer),
                                 ensure_ascii=False), flush=True)


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("ids", nargs="+")
    parser.add_argument("--rewrite", default="", help="Rewrite the existing summary with extra constraints")
    args = parser.parse_args()
    generate(Path("/corpus"), args.ids, args.rewrite)
