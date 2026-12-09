import React, { useEffect, useRef, useState } from 'react';
import { api, categories, modes } from './api';
import { AnswerDetails, EvidenceList, ReviewBadge } from './Evidence';

function RuntimeStatus({ health }) {
  const mode = health && modes[health.mode];
  const status = !health ? '正在读取' : health.data_status === 'invalid' ? '数据校验失败' :
    health.mode === 'offline' && !health.available ? '历史数据未配置' :
    health.data_status === 'configured' ? health.evidence_count + ' 条本地证据' : '数据未配置';
  return (
    <aside className="panel runtime">
      <h2>运行状态</h2>
      <dl>
        <dt>当前模式</dt><dd><span className="dot" />{mode || '正在检查'}</dd>
        <dt>本地数据</dt><dd>{status}</dd>
        <dt>生成服务</dt><dd>{health?.model_status === 'configured_unverified' ? '已配置，待验证' : '未配置'}</dd>
        <dt>RAGFlow</dt><dd>{health?.ragflow_status === 'configured_unverified' ? '已配置，待验证' : '未连接'}</dd>
      </dl>
    </aside>
  );
}

function FeedbackForm({ answerId }) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setStatus('');
    try {
      await api('/answers/' + answerId + '/feedback', 'POST', {
        rating: event.nativeEvent.submitter.value, comment: form.get('comment'),
      });
      setStatus('反馈已保存，护士可在工作台查看。');
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="feedback-form" onSubmit={submit}>
      <label htmlFor="feedback-comment">这次结果容易理解吗？</label>
      <textarea id="feedback-comment" name="comment" rows="2" maxLength="1000" placeholder="可补充说明，请勿填写个人资料" />
      <div className="actions">
        <button className="secondary" disabled={busy} value="helpful">有帮助</button>
        <button className="secondary" disabled={busy} value="unclear">需要改进</button>
      </div>
      {!!status && <p role="status">{status}</p>}
    </form>
  );
}

export default function Patient({ health, questions, user, openLogin }) {
  const [topic, setTopic] = useState('all');
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recent, setRecent] = useState([]);
  const input = useRef(null);
  const results = useRef(null);
  const visible = questions.filter(item => topic === 'all' || item.category === topic);

  useEffect(() => {
    if (!user) return;
    let active = true;
    api('/answers').then(items => { if (active) setRecent(items); })
      .catch(reason => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, [user]);

  async function openRecord(id) {
    setError('');
    try {
      setResult(await api('/answers/' + id));
      requestAnimationFrame(() => results.current?.focus());
    } catch (reason) {
      setError(reason.message);
    }
  }

  async function ask(event) {
    event.preventDefault();
    if (!user) {
      openLogin('patient');
      return;
    }
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const item = await api('/ask', 'POST', { question });
      setResult(item);
      setRecent(items => [{ id: item.id, question: item.question }, ...items].slice(0, 10));
      requestAnimationFrame(() => results.current?.focus());
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="hero">
        <div>
          <span className="hero-label">FYP 本地研究演示 · V0.1</span>
          <h1>血液透析饮食健康<br className="hero-break" />智能宣教平台</h1>
          <p className="english">Hemodialysis Dietary Education Platform</p>
          <p>从常见饮食问题出发，查看相关医学原文和出处。</p>
        </div>
        <div className="hero-art" aria-hidden="true"><i /><i /><i /><span>＋</span></div>
      </section>
      <section className="topics" aria-label="饮食主题">
        {categories.map(category => (
          <button className={'topic ' + (topic === category.id ? 'selected' : '')} key={category.id}
            type="button" aria-pressed={topic === category.id}
            onClick={() => setTopic(topic === category.id ? 'all' : category.id)}>
            <span className={'topic-icon icon-' + category.id}>{category.short}</span>
            <span><strong>{category.title}</strong><small>{category.description}</small></span>
            <span className="topic-arrow" aria-hidden="true">›</span>
          </button>
        ))}
      </section>
      <div className="patient-grid">
        <div className="patient-main">
          <section className="panel" aria-labelledby="faq-heading">
            <div className="section-title"><h2 id="faq-heading">常见问题</h2>
              {topic !== 'all' && <button type="button" className="link-button" onClick={() => setTopic('all')}>查看全部</button>}
            </div>
            {visible.length ? (
              <div className="question-list">
                {visible.map(item => (
                  <button type="button" key={item.id} onClick={() => {
                    setQuestion(item.question);
                    input.current?.focus();
                  }}><span>{item.question}</span><span aria-hidden="true">↗</span></button>
                ))}
              </div>
            ) : <p className="empty">{health ? '当前主题暂无可用的常见问题。' : '正在加载常见问题…'}</p>}
          </section>
          <section className="panel">
            <form onSubmit={ask}>
              <h2><label htmlFor="question">提出一个问题</label></h2>
              <textarea id="question" ref={input} rows="3" maxLength={300} value={question}
                onChange={event => setQuestion(event.target.value)} placeholder="输入一个关于透析饮食的问题" required />
              <div className="form-footer">
                <small>{health?.mode === 'offline' ? '历史回放仅支持已导入的固定题目' : '每次独立查询，请勿输入个人资料'}</small>
                <button className="primary" disabled={busy || !question.trim()}>{busy ? '查询中…' : '查询'}</button>
              </div>
              {!!error && <p className="error" role="alert">{error}</p>}
            </form>
          </section>
          {busy && <p className="panel" role="status">正在处理此次查询…</p>}
          {result && (
            <section className="panel result" ref={results} aria-label="查询结果" tabIndex="-1">
              <div className="section-title"><h2>查询结果</h2><ReviewBadge status={result.review_status} /></div>
              <h3 className="result-question">{result.question}</h3>
              <p className="notice">{result.revised ? '护士修订版本 · ' : ''}{result.message} · {modes[result.mode]}</p>
              <AnswerDetails answer={result.answer} prefix="patient-evidence" />
              <button type="button" className="link-button refresh" onClick={() => openRecord(result.id)}>刷新审阅状态</button>
              {!!result.evidence.length && <><h3>原始医学证据</h3><EvidenceList cards={result.evidence} prefix="patient-evidence" /></>}
              <FeedbackForm key={result.id} answerId={result.id} />
            </section>
          )}
          {!!recent.length && <section className="panel">
            <h2>最近查询</h2>
            <div className="question-list">
              {recent.map(item => <button type="button" key={item.id} disabled={busy}
                onClick={() => openRecord(item.id)}><span>{item.question}</span><span aria-hidden="true">↗</span></button>)}
            </div>
          </section>}
        </div>
        <div className="patient-aside">
          <RuntimeStatus health={health} />
          <aside className="research-note"><strong>使用范围</strong><p>本平台用于研究演示。个体化饮食或治疗请咨询专业医护人员。</p></aside>
        </div>
      </div>
    </>
  );
}
