import json
import re

from fastapi import HTTPException
from pydantic import BaseModel, Field

from .corpus import canonical
from .database import timestamp
from .providers import outside_scope
from .schemas import Evidence, ProviderResult


class Registration(BaseModel, extra="forbid"):
    username: str = Field(pattern=r"^[a-z0-9_\u4e00-\u9fff]{3,24}$")
    password: str = Field(min_length=8, max_length=128)
    confirm: str


class Action(BaseModel, extra="forbid"):
    version: int
    text: str = Field(default="", max_length=600)
    general: bool = False
    equivalents: bool = False
    draft_id: int | None = None


def category(q):
    return "血钾" if "钾" in q else "血磷" if "磷" in q else "营养与其他"


def current_sources(cards, corpus):
    return bool(cards) and all(corpus.evidence.get(c["evidence_id"]) == Evidence.model_validate(c) for c in cards)


def equivalent_key(question):
    # Only allow fixed wording substitutions. Preserve negation, numbers and risk qualifiers.
    return canonical(question).replace("血液透析", "血透").replace("做血透", "血透").replace("怎样", "如何")


def reuse(db, question, corpus):
    if outside_scope(question):
        return
    row = db.execute("SELECT * FROM approved_answers WHERE normalized=? AND active=1",
                     (canonical(question),)).fetchone()
    if not row:
        row = db.execute("SELECT * FROM approved_answers WHERE active=1 AND "
                         "json_extract(snapshot,'$.equivalent')=? ORDER BY id DESC LIMIT 1",
                         (equivalent_key(question),)).fetchone()
    if row:
        data = json.loads(row["snapshot"])
        data.pop("equivalent", None)
        if current_sources(data["evidence"], corpus):
            return ProviderResult(**data, disposition="verified", message="护士已审核",
                provenance={"standard": str(row["id"]), "version": str(row["version"]), "approved_at": row["updated"]})


def publish(db, record, corpus, user, general, equivalents):
    q = record["question"]
    key = canonical(q)
    # Only curated, non-personal development questions can become shared standards.
    if not general or record["review_status"] != "approved" or record["awaiting"] or outside_scope(q):
        raise HTTPException(422, "请先完成审阅并确认通用性。")
    if not record["review_version"] or not any(canonical(item.question) == key and item.partition == "development" and item.answerability == "answerable"
               for item in corpus.questions.values()):
        raise HTTPException(422, "仅可发布已收录的通用问题。")
    data = {k: record[k] for k in ("answer", "evidence")}
    if not current_sources(data["evidence"], corpus) or not any(c["cited"] for c in data["evidence"]):
        raise HTTPException(422, "请核对当前证据版本及引用。")
    if equivalents:
        data["equivalent"] = equivalent_key(q)
    snapshot = json.dumps(data, ensure_ascii=False)
    if re.search(r"姓名|住院号|身份证|手机号|病历号|@|\d{7}|您的|你的|你应|您应|停药|改药", json.dumps(data["answer"], ensure_ascii=False)):
        raise HTTPException(422, "请移除个人信息或个体化建议。")
    db.execute("UPDATE approved_answers SET active=0 WHERE normalized=?", (key,))
    db.execute("INSERT INTO approved_answers(answer_id,version,normalized,category,snapshot,reviewer,updated,active) "
               "VALUES(?,?,?,?,?,?,?,1)", (record["id"], record["review_version"], key, category(q),
                                           snapshot, user["username"], timestamp()))


def escalate(db, aid):
    db.execute("INSERT INTO escalations(answer_id,opened) VALUES(?,?) ON CONFLICT(answer_id) "
               "DO UPDATE SET opened=excluded.opened,closed=NULL", (aid, timestamp()))


def notify(db, aid, message):
    db.execute("INSERT INTO notifications(answer_id,message,created) VALUES(?,?,?)", (aid,message,timestamp()))
