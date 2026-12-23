"""Workflow tests with fictional nonmedical text and temporary SQLite files."""
import json
from dataclasses import replace

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.app.config import Settings
from backend.app.database import connection, password_hash
from backend.app.main import create_app
from backend.import_data import import_data

QUESTION = "检索饮食实验中的青色方格"
ASSESSMENTS = dict.fromkeys(("accuracy", "evidence", "applicability", "readability"), "acceptable")


def rows(directory, name, *items):
    (directory / f"{name}.jsonl").write_text(
        "".join(json.dumps(item, ensure_ascii=False) + "\n" for item in items), encoding="utf-8",
    )


@pytest.fixture
def settings(tmp_path):
    directory = tmp_path / "fixture"
    directory.mkdir()
    rows(directory, "evidence", {
        "evidence_id": "test-chunk", "document_id": "test-source", "title": "非医学测试材料", "page": 2,
        "original_text": "检索饮食实验中的青色方格是形状测试示例。此内容没有医学含义。",
        "population": "软件测试", "conditions": "非医学材料",
    })
    rows(directory, "questions",
         {"question_id": "q1", "category": "nutrition", "question": QUESTION,
          "reference_evidence_ids": ["test-chunk"]},
         {"question_id": "held-out", "category": "nutrition", "question": "饮食软件测试保留题",
          "reference_evidence_ids": ["test-chunk"], "partition": "test"})
    rows(directory, "answers", {
        "question_id": "q1", "style": "plain", "answer_text": "找到青色方格 [3]。\n这是非医学测试。",
        "retrieved_evidence_ids": ["test-chunk"], "citation_mapping": {"3": "test-chunk"},
        "model": "fixture", "run_id": "fixture-run",
    })
    return Settings(mode="local_rag", data_dir=directory, db_path=tmp_path / "demo.db",
                    patient_password="nonclinical-patient-test-password", nurse_password="nonclinical-nurse-test-password")


def client(settings):
    return TestClient(create_app(settings), base_url="http://127.0.0.1")


def sign_in(browser, settings, username="patient"):
    result = browser.post("/api/auth/login", json={
        "username": username, "password": getattr(settings, username + "_password"),
    })
    assert result.status_code == 200
    assert "httponly" in result.headers["set-cookie"].lower()


def ask(browser, question=QUESTION):
    response = browser.post("/api/ask", json={"question": question})
    assert response.status_code == 201, response.text
    return response.json()


def test_local_retrieval_guards(settings):
    with client(settings) as browser:
        health = browser.get("/api/health").json()
        assert health["mode"] == "local_rag"
        assert health["model_status"] == "unconfigured"
        assert health["question_count"] == 1
        assert browser.post("/api/ask", json={"question": QUESTION}).status_code == 401
        sign_in(browser, settings)
        result = ask(browser)
        assert result["disposition"] == "evidence_only"
        assert result["answer"] is None
        assert result["review_status"] == "pending"
        card, = result["evidence"]
        assert card["citation_number"] == 1 and card["page"] == 2 and not card["cited"]
        assert ask(browser, "血钾6.3应该怎么吃？")["disposition"] == "out_of_scope"
        assert ask(browser, "饮食阿尔法卫星量子编号")["disposition"] == "insufficient"
        assert ask(browser, "世界最高的山叫什么")["disposition"] == "out_of_scope"


def test_offline_replay_exact_match(settings):
    settings = replace(settings, mode="offline")
    with client(settings) as browser:
        sign_in(browser, settings)
        record = ask(browser, QUESTION + "？")
        assert record["disposition"] == "offline_replay"
        assert record["provenance"]["run_id"] == "fixture-run"
        assert "[3]" in record["answer"]["conclusion"]
        assert [(item["citation_number"], item["cited"]) for item in record["evidence"]] == [(3, True)]
        assert ask(browser, QUESTION + "的一部分")["disposition"] == "unsupported"
        assert ask(browser, "饮食软件测试保留题")["disposition"] == "unsupported"


@pytest.mark.parametrize(("mode", "expected"), [
    ("offline", "data_missing"), ("local_rag", "data_missing"), ("ragflow", "unconfigured"),
])
def test_missing_data_and_services(settings, tmp_path, mode, expected):
    settings = replace(settings, mode=mode, data_dir=tmp_path / "missing")
    with client(settings) as browser:
        assert browser.get("/api/health").json()["data_status"] == "unconfigured"
        assert browser.get("/api/health").json()["ragflow_status"] == "disconnected"
        assert browser.get("/api/questions").json() == []
        sign_in(browser, settings)
        result = ask(browser)
        assert result["disposition"] == expected
        assert result["answer"] is None and result["evidence"] == []


def test_workflow_persists_and_preserves_original(settings):
    settings = replace(settings, mode="offline")
    with client(settings) as patient, client(settings) as nurse:
        sign_in(patient, settings)
        result = ask(patient)
        path = f"/api/answers/{result['id']}"
        review_path = f"/api/nurse/reviews/{result['id']}"
        payload = {"decision": "needs_review", "assessments": ASSESSMENTS, "reason": "非医学测试"}
        assert patient.get("/api/nurse/reviews").status_code == 403
        assert patient.post(review_path + "?version=0", json=payload).status_code == 403
        assert patient.patch(path, json={"answer": "changed"}).status_code == 405
        assert patient.post(path + "/feedback", json={"rating": "unclear", "comment": "非医学测试反馈"}).status_code == 204
        assert patient.get("/api/answers").json()[0]["id"] == result["id"]
        sign_in(nurse, settings, "nurse")
        assert nurse.post("/api/ask", json={"question": QUESTION}).status_code == 403
        assert nurse.post(path + "/feedback", json={"rating": "unclear"}).status_code == 403
        assert nurse.get("/api/nurse/reviews?status=pending").json()[0]["has_feedback"] == 1
        assert nurse.get(path).json()["feedback"][0]["comment"] == "非医学测试反馈"
        tagged = {**payload, "error_types": ["citation", "conditions"]}
        flagged = nurse.post(review_path + "?version=0", json=tagged).json()
        assert flagged["review_status"] == "needs_review"
        assert nurse.post(review_path + "?version=0", json=payload).status_code == 409
        revision = {"conclusion": "修订软件示例 [99]。"}
        correction = {**payload, "decision": "corrected", "revision": revision}
        next_url = review_path + f"?version={flagged['review_version']}"
        assert nurse.post(next_url, json=correction).status_code == 422
        revision["conclusion"] = "修订软件示例 [3]。"
        corrected_response = nurse.post(next_url, json=correction)
        assert corrected_response.status_code == 201, corrected_response.text
        corrected = corrected_response.json()
        assert corrected["review_status"] == "pending"
        approved = nurse.post(review_path + f"?version={corrected['review_version']}", json={
            **payload, "decision": "approved",
        })
        assert approved.status_code == 201, approved.text
        assert approved.json()["review_status"] == "approved"
        assert patient.get(path).json()["answer"]["conclusion"] == revision["conclusion"]
        assert "reviews" not in patient.get(path).json()
        assert patient.post("/api/auth/logout").status_code == 204
        assert patient.get(path).status_code == 401

    with client(settings) as restarted:
        sign_in(restarted, settings, "nurse")
        assert restarted.get("/api/nurse/reviews?status=approved").json()[0]["id"] == result["id"]
        stored = restarted.get(path).json()
        assert stored["original"]["answer"] == result["answer"]
        assert [item["decision"] for item in stored["reviews"]] == ["needs_review", "corrected", "approved"]
        assert stored["reviews"][0]["error_types"] == ["citation", "conditions"]
        assert stored["feedback"][0]["rating"] == "unclear"


def test_record_ownership_and_request_origin(settings):
    with client(settings) as browser:
        sign_in(browser, settings)
        result = ask(browser)
        with connection(settings.db_path) as db:
            salt = "00" * 16
            db.execute("INSERT INTO accounts VALUES (?, 'patient', ?, ?)",
                       ("second-test-actor", salt, password_hash("fixture", salt)))
            db.execute("UPDATE answers SET owner='second-test-actor' WHERE id=?", (result["id"],))
        path = f"/api/answers/{result['id']}"
        assert browser.get(path).status_code == 404
        assert browser.post(path + "/feedback", json={"rating": "helpful"}).status_code == 404
        assert browser.get("/api/answers").json() == []
        assert browser.post("/api/auth/logout", headers={"Origin": "https://example.invalid"}).status_code == 403
        assert browser.get("/api/auth/me", headers={"Host": "example.invalid"}).status_code == 400


def test_importer_validates_before_replace(settings, tmp_path):
    target = tmp_path / "normalized"
    assert import_data(settings.data_dir, target) == (1, 2, 1)
    expected = (target / "evidence.jsonl").read_bytes()
    with pytest.raises(ValueError, match="empty"):
        import_data(settings.data_dir, target)
    assert (target / "evidence.jsonl").read_bytes() == expected
    rows(settings.data_dir, "evidence")
    rejected = tmp_path / "rejected"
    with pytest.raises(ValueError, match="missing reference"):
        import_data(settings.data_dir, rejected)
    assert not rejected.exists()
    with client(settings) as browser:
        assert browser.get("/api/health").json()["data_status"] == "invalid"
        assert browser.get("/api/questions").json() == []


def test_local_model_citation_validation(settings, monkeypatch):
    settings = replace(settings, model_url="http://example.invalid/v1", model_name="test-model")
    reply = {"conclusion": "软件测试引用 [1]。"}
    calls = []

    def stub(url, **kwargs):
        calls.append(kwargs["json"])
        assert url.endswith("/v1/chat/completions")
        return httpx.Response(200, request=httpx.Request("POST", url), json={
            "choices": [{"message": {"content": json.dumps(reply)}}],
        })

    with client(settings) as browser:
        sign_in(browser, settings)
        monkeypatch.setattr("backend.app.providers.httpx.post", stub)
        result = ask(browser)
        assert result["disposition"] == "generated_local"
        assert result["evidence"][0]["cited"]
        reply["conclusion"] = "错误引用 [2]。"
        assert ask(browser)["disposition"] == "insufficient"
        assert all(len(call["messages"]) == 2 for call in calls)


def test_ragflow_adapter_keeps_sparse_reference_number(settings, monkeypatch):
    settings = replace(settings, mode="ragflow", ragflow_url="https://example.invalid",
                       ragflow_chat_id="test-chat", ragflow_key="non-secret-test-value")

    def stub(url, **kwargs):
        assert url.endswith("/api/v1/chat/completions")
        assert kwargs["json"]["store_history_messages"] is False
        assert "session_id" not in kwargs["json"]
        return httpx.Response(200, request=httpx.Request("POST", url), json={
            "code": 0, "data": {"answer": "软件测试 ##2$$。", "reference": {
                "chunks": {"2": {"id": "c2", "document_id": "d1", "document_name": "测试", "content": "软件测试"}},
            }},
        })

    with client(settings) as browser:
        sign_in(browser, settings)
        monkeypatch.setattr("backend.app.providers.httpx.post", stub)
        result = ask(browser)
        assert result["disposition"] == "generated_ragflow"
        assert "[3]" in result["answer"]["conclusion"]
        assert result["evidence"][0]["citation_number"] == 3
        assert result["evidence"][0]["page"] is None


def test_production_host_session_and_questions(settings):
    origin = "https://demo.example.org"
    settings = replace(settings, production=True, origin=origin)
    with TestClient(create_app(settings), base_url=origin) as browser:
        assert browser.get("/api/questions").status_code == 401
        assert browser.get("/openapi.json").status_code == 404
        assert browser.get("/api/health", headers={"host": "other.invalid"}).status_code == 400
        browser.headers["Origin"] = origin
        sign_in(browser, settings)
        assert all(cookie.secure for cookie in browser.cookies.jar)
        assert browser.get("/api/questions").status_code == 200
        record = ask(browser)
        path = f"/api/answers/{record['id']}/feedback"
        for rating in ("unclear", "explain", "other"):
            assert browser.post(path, json={"rating": rating, "comment": "test"}).status_code == 204
        assert browser.get("/api/nurse/reviews").status_code == 403


def test_qwen_timeout_and_rate_budget(settings, monkeypatch):
    calls = []

    def timeout(url, **kwargs):
        calls.append(kwargs)
        raise httpx.ReadTimeout("simulated")

    monkeypatch.setattr(httpx, "post", timeout)
    settings = replace(settings, model_url="https://model.invalid/v1", model_name="qwen-plus",
                       max_tokens=257, timeout=3, calls_per_minute=1)
    with client(settings) as browser:
        sign_in(browser, settings)
        for _ in range(2):
            result = ask(browser)
            assert result["disposition"] == "service_error"
            assert result["answer"] is None
            assert result["evidence"][0]["evidence_id"] == "test-chunk"
    assert len(calls) == 1
    assert calls[0]["timeout"] == 3
    assert calls[0]["json"]["max_tokens"] == 257
    assert calls[0]["json"]["enable_thinking"] is False
