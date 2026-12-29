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
  needs_review: '退回补充',
};

function ReviewForm({ record, onSaved }) {
  const [formVersion, resetFields] = useState(0);
  const [editing, setEditing] = useState(record.answer);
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
      <fieldset><legend>处理方式</legend><div className="sline">
      {Object.entries(decisions).map(([value,title])=><button type="button" key={value} aria-pressed={decision===value}
        disabled={value==='approved'&&!record.answer} onClick={()=>setDecision(value)}>{title}</button>)}
      </div><small>{decision==='corrected'?'保存后仍需审核通过。':decision==='approved'?'确认当前回答，通用答案需另行发布。':'写明原因，记录保留在需要复核列表。'}</small></fieldset>
      {decision === 'corrected' && (
        <fieldset key={formVersion}>
          <button
            type="button"
            onClick={() => {
              resetFields((v) => v + 1);
              setEditing(record.original.answer);
            }}
          >
            恢复原始回答
          </button>
          {record.drafts.map((d) => (
            <button
              type="button"
              key={d.id}
              onClick={() => {
                resetFields((v) => v + 1);
                setEditing(JSON.parse(d.body));
              }}
            >
              采用草稿 #{d.id}
            </button>
          ))}
          <legend>修订回答</legend>
          <p className="muted">
            请在相关陈述后填写已有证据编号，例如 [1]。修订后可另行提交审核通过。
          </p>
          <label>
            核心结论
            <textarea
              name="conclusion"
              defaultValue={editing?.conclusion}
              rows="3"
              required
            />
          </label>
          <label>
            详细解释
            <textarea
              name="explanation"
              defaultValue={editing?.explanation.join('\n')}
              rows="4"
            />
          </label>
          <label>
            适用人群
            <input name="population" defaultValue={editing?.population} />
          </label>
          <label>
            适用条件
            <input name="conditions" defaultValue={editing?.conditions} />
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

export default function Nurse({onDraft}) {
  const [category, setCategory] = useState('');
  const [order, setOrder] = useState(false);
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

  function matches(item, key) {
    if (key === 'awaiting' || key === 'published') return Boolean(item[key]);
    return key === 'all' || item.review_status === key;
  }
  const visible = [...queue]
    .sort((a, b) => (order ? a.id - b.id : b.id - a.id))
    .filter(
      (item) =>
        matches(item, status) &&
        (!category || category === item.category) &&
        item.question.toLowerCase().includes(search.trim().toLowerCase()),
    );
  return (
    <main className="workbench">
      <div className="section-title">
        <div>
          <h1>患者反馈与回复</h1>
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
        {['pending', 'needs_review', 'awaiting', 'approved', 'published'].map(
          (key) => (
            <button
              key={key}
              aria-pressed={status === key}
              onClick={() => setStatus(status === key ? 'all' : key)}
            >
              {reviewStatuses[key] ||
                (key === 'awaiting' ? '待人工回复' : '已发布')}{' '}
              <strong>
                {queue.filter((item) => matches(item, key)).length}
              </strong>
            </button>
          ),
        )}
      </div>
      <div className="nurse-grid">
        <section className="panel queue">
          <h2>问答记录</h2>
          <label>
            分类
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">全部分类</option>
              {['血钾', '血磷', '营养与其他'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <button onClick={() => setOrder(!order)}>
            {order ? '最早优先' : '最新优先'}
          </button>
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
              <option value="awaiting">待人工回复</option>
              <option value="published">已发布</option>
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
                {!!item.awaiting && <small>待人工回复</small>}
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
                  <button onClick={onDraft}>整理为通用问题 ›</button>
                  <small>将打开空白草稿，请手动概括问题，勿复制个人信息。</small>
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
                {!['not_applicable', 'replied'].includes(
                  record.review_status,
                ) && (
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
                <Actions
                  key={record.id + ':' + record.review_version}
                  record={record}
                  update={(item) => {
                    setRecord((old) => (old?.id === item.id ? item : old));
                    setRefresh((n) => n + 1);
                  }}
                />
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
                        版本 #{item.id} · {item.reviewer} ·{' '}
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

function Actions({ record, update }) {
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [equivalents, setEquivalents] = useState(false);
  const [general, setGeneral] = useState(false);
  const [busy, setBusy] = useState(false);
  const latest = record.drafts.find(
    (d) => d.base_version === record.review_version,
  );
  async function send(action) {
    setBusy(true);
    try {
      const result = await api(
        '/nurse/actions/' + record.id + '/' + action,
        'POST',
        {
          text,
          general,
          equivalents,
          version: record.review_version,
          draft_id: latest?.id,
        },
      );
      update(result);
      setText('');
      setGeneral(false);
      setMessage('操作已保存');
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel stack">
      <h2>护士处理</h2>
      {record.reply && <p>上次回复 · {record.reply}</p>}
      {record.awaiting && <strong>待人工回复</strong>}
      {record.evidence.length > 0 && (
        <div className="choices">
          {[
            '通俗化表达',
            '简化回答',
            '补充注意事项',
            '检查证据',
            '优化可读性',
            '自定义修改',
          ].map((label) => (
            <button
              key={label}
              onClick={() => setText(label === '自定义修改' ? '' : label)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <label>
        修改要求、手动草稿或回复内容
        <textarea
          maxLength={600}
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {record.awaiting && (
        <button
          className="primary"
          disabled={busy || !text.trim()}
          onClick={() => send('reply')}
        >
          发送给患者
        </button>
      )}
      {!!record.evidence.length &&
        !['not_applicable', 'replied'].includes(record.review_status) && (
          <>
            <button
              disabled={busy || !text.trim()}
              onClick={() => send('assist')}
            >
              {latest ? '继续 AI 修改' : 'AI 辅助修改'}
            </button>
            <button
              disabled={busy || !text.trim()}
              onClick={() => send('save')}
            >
              保存为手动草稿
            </button>
            {latest && (
              <>
                <strong>当前版本与草稿 #{latest.id}</strong>
                <p>{record.answer?.conclusion || '暂无回答'}</p>
                <AnswerDetails
                  answer={JSON.parse(latest.body)}
                  prefix="nurse-evidence"
                />
                <small>
                  选择「保存修订」后可采用并编辑草稿。审批后才向患者显示。
                </small>
              </>
            )}
          </>
        )}
      {record.published ? (
        <button disabled={busy} onClick={() => send('withdraw')}>
          撤销发布
        </button>
      ) : (
        record.review_status === 'approved' &&
        !!record.review_version &&
        !record.awaiting && (
          <>
            <label className="issue">
              <input
                type="checkbox"
                checked={general}
                onChange={(e) => setGeneral(e.target.checked)}
              />
              确认属于通用题库，适用范围、限制及依据明确，无个人信息
            </label>
            <label className="issue">
              <input
                type="checkbox"
                checked={equivalents}
                onChange={(e) => setEquivalents(e.target.checked)}
              />
              允许同义替换（血液透析、做血透与血透，怎样与如何）
            </label>
            <button disabled={!general || busy} onClick={() => send('publish')}>
              发布审核答案
            </button>
          </>
        )
      )}
      <span role="status">{busy ? '处理中…' : message}</span>
    </section>
  );
}
