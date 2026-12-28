import React from 'react';
import { reviewStatuses } from './api';

function CitedText({ text, prefix }) {
  return text.split(/(\[\d+\])/g).map((part, index) => {
    const match = /^\[(\d+)\]$/.exec(part);
    if (!match) return part;
    const id = prefix + '-' + match[1];
    return (
      <a
        key={index}
        className="reference"
        href={'#' + id}
        onClick={(event) => {
          event.preventDefault();
          const card = document.getElementById(id);
          if (!card) return;
          card
            .closest('.evidence-list')
            .querySelectorAll('.selected')
            .forEach((item) => item.classList.remove('selected'));
          card.open = true;
          card.classList.add('selected');
          card.focus({ preventScroll: true });
          card.scrollIntoView({ block: 'nearest' });
        }}
        aria-label={'查看证据 ' + match[1]}
      >
        {part}
      </a>
    );
  });
}

export function AnswerDetails({ answer, prefix }) {
  if (!answer) return <p className="muted">此记录暂无中文回答。</p>;
  return (
    <div className="answer-copy">
      <h3>核心结论</h3>
      <p className="conclusion">
        <CitedText text={answer.conclusion} prefix={prefix} />
      </p>
      {!!answer.explanation.length && <h3>详细解释</h3>}
      {answer.explanation.map((text, index) => (
        <p key={index}>
          <CitedText text={text} prefix={prefix} />
        </p>
      ))}
      {answer.population && (
        <p>
          <strong>适用人群 </strong>
          <CitedText text={answer.population} prefix={prefix} />
        </p>
      )}
      {answer.conditions && (
        <p>
          <strong>适用条件 </strong>
          <CitedText text={answer.conditions} prefix={prefix} />
        </p>
      )}
    </div>
  );
}

export function EvidenceList({ cards, prefix }) {
  return (
    <div className="evidence-list">
      {cards.map((item, index) => (
        <details
          open={
            prefix !== 'source' &&
            index === 0 &&
            window.matchMedia('(min-width: 1000px)').matches
          }
          className="evidence"
          tabIndex={-1}
          key={item.citation_number}
          id={prefix + '-' + item.citation_number}
        >
          <summary>
            <span className="reference">[{item.citation_number}]</span>
            <span>
              <strong>{item.title}</strong>
              <small>
                {prefix !== 'source' && item.document_id + ' · '}
                {item.page
                  ? 'PDF 第 ' + item.page + ' 页'
                  : 'PDF 页码未知'} · {item.cited ? '回答引用' : '检索候选'}
              </small>
            </span>
          </summary>
          <div className="evidence-body">
            {item.section && <p className="muted">{item.section}</p>}
            <blockquote>{item.original_text}</blockquote>
            <dl>
              <dt>适用人群</dt>
              <dd>{item.population || '资料未标明'}</dd>
              <dt>适用条件</dt>
              <dd>{item.conditions || '请核对完整来源'}</dd>
              {prefix !== 'source' && (
                <>
                  <dt>证据编号</dt>
                  <dd>{item.evidence_id}</dd>
                </>
              )}
            </dl>
            {item.doi && <p className="doi">DOI {item.doi}</p>}
            {item.source_url && (
              <a href={item.source_url} target="_blank" rel="noreferrer">
                查看文献出处 ↗
              </a>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}

export function ReviewBadge({ status }) {
  return (
    <span className={'badge status-' + status}>{reviewStatuses[status]}</span>
  );
}
