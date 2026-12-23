import React, { useEffect, useState } from 'react';
import { api, modes, reviewStatuses, feedbackLabels } from './api';
import { AnswerDetails, EvidenceList, ReviewBadge } from './Evidence';

const errorTypes = {
  fact: '医学事实错误',
  citation: '引用错误',
  retrieval: '检索不相关',
  insufficient: '证据不足',
  conditions: '遗漏适用条件',
  readability: '表达不易理解',
  other: '其他',
};
const criteria = {
  accuracy: '准确性',
  evidence: '证据支持性',
  applicability: '适用性',
  readability: '可读性',
};
const decisions = {
  approved: '审核通过',
  corrected: '保存修订',
  needs_review: '标记需要复核',
};

function ReviewForm({ record, onSaved }) {
  const [decision, setDecision] = useState('needs_review');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      decision,
      reason: form.get('reason'),
      error_types: form.getAll('error_type'),
      assessments: Object.fromEntries(
        Object.keys(criteria).map((item) => [item, form.get(item)]),
      ),
    };
    if (decision === 'corrected') {
      payload.revision = {
        conclusion: form.get('conclusion'),
        explanation: form
          .get('explanation')
          .split('\n')
          .map((value) => value.trim())
          .filter(Boolean),
        population: form.get('population').trim() || null,
        conditions: form.get('conditions').trim() || null,
      };
    }
    setBusy(true);
    setError('');
    try {
      onSaved(
        await api(
          '/nurse/reviews/' + record.id + '?version=' + record.review_version,
          'POST',
          payload,
        ),
      );
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel review-form" onSubmit={submit}>
      <h2>提交审阅</h2>
      <div className="criteria">
        {Object.entries(criteria).map(([key, label]) => (
          <label key={key}>
            {label}
            <select name={key} required defaultValue="">
              <option value="" disabled>
                请选择
              </option>
              <option value="acceptable">符合</option>
              <option value="needs_work">需改进</option>
            </select>
          </label>
        ))}
      </div>
      <label>
        处理方式
        <select
          value={decision}
          onChange={(event) => setDecision(event.target.value)}
        >
          {Object.entries(decisions).map(([value, title]) => (
            <option
              value={value}
              key={value}
              disabled={value === 'approved' && !record.answer}
            >
              {title}
            </option>
          ))}
        </select>
      </label>
      {decision === 'corrected' && (
        <fieldset>
          <legend>修订回答</legend>
          <p className="muted">
            请在相关陈述后填写已有证据编号，例如 [1]。修订后可另行提交审核通过。
          </p>
          <label>
            核心结论
            <textarea
              name="conclusion"
              defaultValue={record.answer?.conclusion}
              rows="3"
              required
            />
          </label>
          <label>
            详细解释
            <textarea
              name="explanation"
              defaultValue={record.answer?.explanation.join('\n')}
              rows="4"
            />
          </label>
          <label>
            适用人群
            <input name="population" defaultValue={record.answer?.population} />
          </label>
          <label>
            适用条件
            <input name="conditions" defaultValue={record.answer?.conditions} />
          </label>
        </fieldset>
      )}
      {decision !== 'approved' && (
        <details className="audit">
          <summary>错误类型（选填，可多选）</summary>
          {Object.entries(errorTypes).map(([key, title]) => (
            <label className="issue" key={key}>
              <input type="checkbox" name="error_type" value={key} />
              {title}
            </label>
          ))}
        </details>
      )}
      <label>
        审阅或修改理由
        <textarea name="reason" rows="3" required maxLength={1500} />
      </label>
      {!!error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="primary" disabled={busy}>
        {busy ? '保存中…' : decisions[decision]}
      </button>
    </form>
  );
}

export default function Nurse() {
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [queue, setQueue] = useState([]);
  const [id, setId] = useState(null);
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api('/nurse/reviews')
      .then((items) => {
        if (active) {
          setQueue(items);
          setId((current) => current ?? items[0]?.id ?? null);
          setLoading(false);
        }
      })
      .catch((reason) => {
        if (active) {
          setError(reason.message);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [refresh]);

  useEffect(() => {
    if (id === null) return;
    let active = true;
    api('/answers/' + id)
      .then((item) => {
        if (active) setRecord(item);
      })
      .catch((reason) => {
        if (active) setError(reason.message);
      });
    return () => {
      active = false;
    };
  }, [id, refresh]);

  const visible = queue.filter(
    (item) =>
      (status === 'all' || item.review_status === status) &&
      item.question.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <main className="workbench">
      <div className="section-title">
        <div>
          <h1>护士审阅工作台</h1>
          <p className="muted">查看问答、证据与患者反馈，记录专业审阅。</p>
        </div>
        <button
          className="secondary"
          onClick={() => {
            setError('');
            setRefresh((value) => value + 1);
          }}
        >
          刷新
        </button>
      </div>
      {!!error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="counts">
        {['pending', 'needs_review', 'approved'].map((key) => (
          <button
            key={key}
            aria-pressed={status === key}
            onClick={() => setStatus(status === key ? 'all' : key)}
          >
            {reviewStatuses[key]}{' '}
            <strong>
              {queue.filter((item) => item.review_status === key).length}
            </strong>
          </button>
        ))}
      </div>
      <div className="nurse-grid">
        <section className="panel queue">
          <h2>问答记录</h2>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索问题"
            aria-label="搜索问题"
          />
          <label>
            审核状态
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
              }}
            >
              <option value="all">全部记录</option>
              {Object.entries(reviewStatuses)
                .filter(([key]) => key !== 'not_applicable')
                .map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          {loading ? (
            <p className="empty" role="status">
              正在加载记录…
            </p>
          ) : !visible.length ? (
            <p className="empty">暂无匹配记录。</p>
          ) : (
            visible.map((item) => (
              <button
                type="button"
                className={'queue-item ' + (id === item.id ? 'selected' : '')}
                key={item.id}
                aria-pressed={id === item.id}
                onClick={() => {
                  if (id !== item.id) {
                    setRecord(null);
                    setSaved(false);
                    setError('');
                    setId(item.id);
                  }
                }}
              >
                <strong>{item.question}</strong>
                <span>
                  <ReviewBadge status={item.review_status} />
                  {Boolean(item.has_feedback) && <small>有反馈</small>}
                </span>
              </button>
            ))
          )}
        </section>
        <div className="review-detail">
          {id === null ? (
            <p className="panel empty">选择一条问答记录查看详情。</p>
          ) : !record ? (
            <p className="panel" role="status">
              正在加载详情…
            </p>
          ) : (
            <>
              <div className="stack" key={record.id}>
                <section className="panel">
                  <div className="section-title">
                    <h2>{record.question}</h2>
                    <ReviewBadge status={record.review_status} />
                  </div>
                  <p className="muted">
                    {modes[record.mode]} ·{' '}
                    {new Date(record.created_at).toLocaleString('zh-CN')}
                  </p>
                  <p className="notice">
                    {record.revised ? '护士修订稿' : record.message}
                  </p>
                  <div className="review-columns">
                    <div>
                      <AnswerDetails
                        answer={record.answer}
                        prefix="nurse-evidence"
                      />
                      {record.revised && (
                        <details className="audit">
                          <summary>查看原始回答</summary>
                          <AnswerDetails
                            answer={record.original.answer}
                            prefix="nurse-evidence"
                          />
                        </details>
                      )}
                    </div>
                  </div>
                </section>

                <section className="panel">
                  <h2>患者反馈</h2>
                  {record.feedback.length ? (
                    record.feedback.map((item) => (
                      <div key={item.id}>
                        <strong>{feedbackLabels[item.rating]}</strong>
                        <p>{item.comment || '无补充说明'}</p>
                      </div>
                    ))
                  ) : (
                    <p className="muted">暂无反馈。</p>
                  )}
                </section>
                {saved === record.id && (
                  <p className="notice" role="status">
                    审阅已保存。
                  </p>
                )}
                {record.review_status !== 'not_applicable' && (
                  <ReviewForm
                    key={record.id + ':' + record.review_version}
                    record={record}
                    onSaved={(item) => {
                      setRecord((current) =>
                        current?.id === item.id ? item : current,
                      );
                      setSaved(item.id);
                      setRefresh((value) => value + 1);
                    }}
                  />
                )}
              </div>
              <div className="stack" key={'side' + record.id}>
                <aside className="panel sources">
                  <h2>关联证据</h2>
                  {!record.evidence.length && (
                    <p className="muted">此记录没有关联证据。</p>
                  )}
                  <EvidenceList
                    cards={record.evidence}
                    prefix="nurse-evidence"
                  />
                </aside>
                <section className="panel">
                  <h2>审阅历史</h2>
                  {!record.reviews.length && (
                    <p className="muted">暂无审阅记录。</p>
                  )}
                  {record.reviews.map((item) => (
                    <details className="audit" key={item.id}>
                      <summary>
                        {decisions[item.decision]} ·{' '}
                        {new Date(item.created_at).toLocaleString('zh-CN')}
                      </summary>
                      <p>{item.reason}</p>
                      {!!item.error_types?.length && (
                        <p>
                          {item.error_types
                            .map((key) => errorTypes[key])
                            .join('、')}
                        </p>
                      )}
                      <ul>
                        {Object.entries(item.assessments).map(
                          ([key, value]) => (
                            <li key={key}>
                              {criteria[key]} ·{' '}
                              {value === 'acceptable' ? '符合' : '需改进'}
                            </li>
                          ),
                        )}
                      </ul>
                      {item.revision && (
                        <AnswerDetails
                          answer={item.revision}
                          prefix="nurse-evidence"
                        />
                      )}
                    </details>
                  ))}
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
