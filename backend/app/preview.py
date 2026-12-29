"""Immediate general information alongside an independent nursing review."""
import json
import os
import re

from .extract import BUSY, FAILURES
from .faq import lookup
from .providers import outside_scope
from .schemas import AnswerText

TOPICS = (
    (9, "营养补充|补充营养|蛋白粉|没胃口|没什么胃口|营养剂|营养粉|营养液|吃不下|胃口不好|吃不够"),
    (2, "低钠盐|平衡盐"),
    (6, "含磷添加|磷酸盐添加|控磷.*加工|三聚磷酸钠|焦磷酸钠|六偏磷酸钠|配料表.*磷酸"),
    (5, "磷.*吸收|吸收.*磷"),
    (7, "蛋白质|蛋白摄入"),
    (8, "热量|能量需求"),
    (4, "高磷|血磷|膳食磷|控磷"),
    (1, "低钾饮食|限钾|血钾|高钾"),
)


def opening(provider, question, choices, fallback):
    # The model can compose a short reply without introducing medical claims.
    cfg = provider.settings
    if (os.getenv("FYP_LLAMA_GRAMMAR") != "1" or not cfg.model_url
            or not BUSY.acquire(False)):
        return fallback, False
    try:
        grammar = "root ::= " + " ".join(
            "(" + " | ".join(json.dumps(x, ensure_ascii=False) for x in group) + ")"
            for group in choices)
        payload = dict(model=cfg.model_name, temperature=0, max_tokens=68, grammar=grammar,
                       messages=[dict(role="user", content="请用一两句自然的话回应患者，直接回应疑问或请对方补充信息。问题：" + question + " /no_think")])
        r = provider.remote.post(cfg.model_url + "/chat/completions", timeout=15,
                                 json=payload, headers={"Authorization": "Bearer " + cfg.model_key} if cfg.model_key else {})
        r.raise_for_status()
        line = r.json()["choices"][0]["message"]["content"].strip()
        if any(line == a + b for a in choices[0] for b in choices[1]):
            return line, True
    except FAILURES:
        pass
    finally:
        BUSY.release()
    return fallback, False


def preview(corpus, directory, question, result, provider):
    if outside_scope(question):
        note = ("如果正在出现紧急症状，请立即寻求急救，不要等待平台回复。"
                if re.search("胸痛|胸闷|昏迷|呼吸困难|抽搐|意识|晕倒|喘不上气|心悸|急救|晕厥", question)
                else "这里可以解答血透饮食问题。涉及个人检查结果、症状或用药，请直接联系透析团队。可以告诉我您想了解哪种食物或营养成分。")
        return result.model_copy(update=dict(answer=AnswerText(conclusion=note)))
    latest = question.rsplit("。本轮追问：", 1)[-1]
    def priority(pair):
        number, pattern = pair
        if number == 5 and "吸收" in latest and "磷" in question:
            return -2
        if re.search(pattern, latest):
            return -1
        previous = question.split("。本轮追问：")[0].split("；")
        return next((i for i, part in enumerate(reversed(previous)) if re.search(pattern, part)), len(previous))
    priorities = sorted(TOPICS, key=priority)
    for number, pattern in priorities:
        if priority((number, pattern)) != -2 and not re.search(pattern, question):
            continue
        q = corpus.questions.get(f"demo-{number}")
        info = lookup(corpus, directory, q.question) if q else None
        if not info:
            continue
        cards = list(result.evidence)
        for card in cards:
            card.cited = False
        match = next((c for c in cards if c.evidence_id == info.evidence[0].evidence_id), None)
        if not match:
            match = info.evidence[0]
            match.citation_number = max((c.citation_number for c in cards), default=0) + 1
            cards.append(match)
        match.cited = True
        body = info.answer.conclusion.replace("[1]", f"[{match.citation_number}]")
        if number == 9:
            options = (["先别自己买来喝。", "不建议自行开始喝营养补充剂。"],
                       ["可以先和透析团队聊聊最近的进食情况。", "先请营养师或医生看看您平常能吃多少。"])
            lead, live = opening(provider, question, options, "不建议自行开始喝营养补充剂。")
            info.provenance["opening"] = "constrained_model" if live else "fallback"
            body = lead + body
            if "蛋白粉" in question:
                body = "现有资料讲的是一般营养补充，不能据此判断这款蛋白粉是否适合您。" + body
                if "配料" in question or "成分" in question:
                    body += "可以把包装上的配料表和营养成分表带给透析团队核对。"
        info.answer.conclusion = body
        info.answer.explanation.append("这是一般饮食信息，个人情况请与透析团队确认。")
        return info.model_copy(update=dict(evidence=cards))
    options = (["目前的资料还不足以判断。", "我还没找到直接支持这个问题的资料。"],
               ["您能补充一下具体食物、配料或吃法吗？", "方便说说您最担心的是哪种食物或营养成分吗？"])
    text, live = opening(provider, question, options, "目前的资料不足以判断。能说说具体的食物和吃法吗？")
    return result.model_copy(update=dict(answer=AnswerText(conclusion=text),
                              provenance={"method": "model_clarification" if live else "clarification"}))
