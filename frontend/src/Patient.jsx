import React, { useEffect, useState, useRef } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpenText,
  ChevronRight,
  History,
  RefreshCw,
  Search,
  Sprout,
  Droplets,
  Wheat,
} from 'lucide-react';
import { api, categories, feedbackLabels, modes } from './api';
import { AnswerDetails, EvidenceList, ReviewBadge } from './Evidence';

function Feedback({ id }) {
  const [rating, setRating] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="feedback"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
          await api('/answers/' + id + '/feedback', 'POST', {
            rating,
            comment: event.target.comment.value,
          });
          setMessage(
            rating === 'explain'
              ? '已提交护士回复队列。'
              : '反馈已保存，护士可查看。',
          );
        } catch (error) {
          setMessage(error.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>这次查询对您有帮助吗？</h3>
      <div className="choices">
        {Object.entries(feedbackLabels).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={rating === key}
            onClick={() => {
              setRating(key);
              setMessage('');
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {rating && (
        <>
          <textarea
            name="comment"
            rows="2"
            maxLength={1000}
            required={rating === 'other'}
            placeholder="补充意见，请勿填写个人资料"
            aria-label="补充意见"
          />
          <button className="primary" disabled={busy}>
            提交反馈
          </button>
        </>
      )}
      <p role="status">{message}</p>
    </form>
  );
}

export default function Patient() {
  const pending = useRef(false);
  const [topic, choose] = useState('potassium');
  const [questions, setQuestions] = useState([]);
  const [contact, setContact] = useState({});
  const [recent, setRecent] = useState([]);
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (result) return;
    Promise.all([api('/questions'), api('/answers'), api('/contact')])
      .then(([items, history, info]) => {
        setContact(info);
        setQuestions(items);
        setRecent(history);
        if (items.length) choose(old => items.some(i=>i.category===old) ? old : items[0].category);
      })
      .catch((reason) => setError(reason.message))
      .finally(() => setReady(true));
  }, [result?.id]);
  const [follow, setFollow] = useState('');
  async function show(text, id, parent) {
    if (pending.current) return;
    if (!id && !text?.trim()) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const item = id
        ? await api('/answers/' + id)
        : await api('/ask', 'POST', { question: text.trim(), parent_id: parent });
      if (!id)
        setRecent((old) => [{ id: item.id, question: item.question }, ...old]);
      if (item.id !== result?.id) setFollow('');
      setResult(item);
      window.scrollTo(0, 0);
    } catch (reason) {
      setError(reason.name === 'TypeError' ? '连接中断，请先在我的提问与护士回复中查看记录。' : reason.message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  if (result)
    return (
      <main>
        <button
          className="back"
          onClick={() => {
            setResult(null);
            setQuestion('');
            setError('');
            window.scrollTo(0, 0);
          }}
          disabled={busy}
        >
          <ArrowLeft />
          返回首页
        </button>
        <div className="split">
          <section className="panel answer">
            <div className="row">
              <small>
                {result.disposition === 'verified'
                  ? '护士审核答案 · ' +
                    new Date(result.provenance.approved_at).toLocaleDateString()
                  : result.revised
                    ? '护士修订'
                    : result.disposition === 'offline_replay'
                      ? '历史回答'
                      : result.answer
                        ? '资料整理'
                        : '查询进度'}
              </small>
              <ReviewBadge status={result.review_status} />
            </div>
            {result.thread?.length > 0 && (
              <details style={{marginTop: 16}}>
                <summary>查看前文（最近 {result.thread.length} 轮）</summary>
                {result.thread.map(turn => (
                  <div key={turn.id} style={{borderLeft:'3px solid #8ccdc5',paddingLeft:14,margin:'16px 0'}}>
                    <strong>{turn.question}</strong>
                    <p>{turn.response || '等待回复'}</p>
                    <button className="text" disabled={busy} onClick={() => show(null, turn.id)}>查看这轮依据和反馈</button>
                  </div>
                ))}
              </details>
            )}
            <h1>{result.question}</h1>
            <p className="notice">
              {result.awaiting
                ? '已提交护士处理，可在「我的提问」查看进度。'
                : result.reply
                  ? '护士已回复'
                  : result.revised
                    ? '护士已确认修订'
                    : result.answer
                      ? '请结合下方医学依据阅读。'
                      : '暂时只有相关原文，可联系护士解释。'}
              {/胸痛|昏迷|呼吸困难|心悸|晕厥|急救|喘不上气|意识|抽搐|胸闷|胸口痛|晕倒/.test(
                result.question,
              ) && (
                <strong>
                  如出现紧急症状，请立即寻求急救，不要等待平台回复。
                </strong>
              )}
              {result.modified && (
                <small>
                  {' '}
                  · 更新于 {new Date(result.modified).toLocaleString()}
                </small>
              )}
            </p>
            {result.answer && (
              <AnswerDetails answer={result.answer} prefix="source" />
            )}
            <button
              className="text"
              disabled={busy}
              onClick={() => show(null, result.id)}
            >
              <RefreshCw />
              刷新审阅状态
            </button>
            {error && <p role="alert">{error}</p>}
            {result.revised && (
              <details>
                <summary>原始回答</summary>
                <AnswerDetails
                  answer={result.original_answer}
                  prefix="source"
                />
              </details>
            )}
            {result.reply && (
              <p className="notice">护士回复 · {result.reply}</p>
            )}
            <details>
              <summary>联系护士</summary>
              <p>选择「希望护士解释」并提交反馈，可申请人工回复。</p>
              <p>
                {[contact.name, contact.phone, contact.hours]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {contact.url?.startsWith('https://') && (
                <a href={contact.url}>护士联系页面</a>
              )}
            </details>
            {result.notifications?.length > 0 && (
              <details>
                <summary>处理进度与消息</summary>
                {result.notifications.map((n, i) => (
                  <p key={i}>
                    {new Date(n.created).toLocaleString()} · {n.message}
                  </p>
                ))}
              </details>
            )}
            <form style={{padding:'18px 0',borderTop:'1px solid #d8e5e4',marginTop:18}}
              onSubmit={event => {event.preventDefault(); if (follow.trim()) show(follow.trim(), null, result.id);}}>
              <label htmlFor="follow"><strong>继续追问</strong></label>
              <textarea id="follow" rows={3} maxLength={300} value={follow} disabled={busy}
                style={{width:'100%',margin:'10px 0',boxSizing:'border-box'}}
                onChange={event => setFollow(event.target.value)}
                placeholder="可以补充配料、吃法，或接着问刚才的问题" />
              <div className="row">
                <button type="button" className="text" disabled={busy} onClick={() => {
                  setResult(null); setFollow(''); setQuestion(''); setError(''); window.scrollTo(0,0);
                }}>新话题</button>
                <button type="button" onClick={()=>show(follow,null,result.id)} className="primary" disabled={busy || !follow.trim()}>
                  {busy ? '整理中…' : '发送追问'}
                </button>
              </div>
            </form>
            <Feedback key={result.id} id={result.id} />
          </section>
          <aside className="panel sources">
            <h2>
              <BookOpenText />
              医学证据 · {result.evidence.length}
            </h2>
            <EvidenceList cards={result.evidence} prefix="source" />
            {!result.evidence.length && <p>暂无可核对的证据。</p>}
          </aside>
        </div>
      </main>
    );
  return (
    <main className="home">
      <section className="ask">
        {busy && <p role="status">正在查找资料，请稍候，无需重复提交。</p>}
        <h1>关于透析饮食，您想了解什么？</h1>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            show(question);
          }}
        >
          <textarea
            rows="2"
            maxLength="300"
            aria-label="饮食问题"
            disabled={busy}
            onKeyDown={e=>{
              if ((e.ctrlKey || e.metaKey) && e.key==='Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                show(e.currentTarget.value);
              }
            }}
            placeholder="请输入您的饮食问题，例如血钾偏高时如何选盐？"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <div className="row">
            <small>可按 Ctrl + Enter 提问，回答后可继续追问 · 请勿输入个人资料</small>
            <button type="button" onClick={()=>show(question)} className="primary" disabled={busy || !question.trim()}>
              <Search />
              {busy ? '正在处理问题…' : '提问'}
            </button>
          </div>
        </form>
        {error && <p role="alert">{error}</p>}
      </section>
      <div className="home-grid">
        <section className="panel">
          <h2>常见饮食问题</h2>
          <div className="choices">
            {categories.map(({ id, title }, index) => {
              const Icon = [Droplets, Wheat, Sprout][index];
              return (
                <button
                  key={id}
                  aria-pressed={topic === id}
                  onClick={() => choose(id)}
                >
                  <Icon />
                  {title}
                </button>
              );
            })}
          </div>
          {!ready ? (
            <p>加载中…</p>
          ) : (
            !questions.some((item) => item.category === topic) && (
              <p>该主题暂无预设问题。</p>
            )
          )}
          {questions
            .filter((item) => item.category === topic)
            .map((item) => (
              <button
                className="line"
                disabled={busy}
                key={item.id}
                onClick={() => show(item.question)}
              >
                {item.question}
                <ArrowUpRight />
              </button>
            ))}
        </section>
        <aside className="panel recent">
          <h2>
            <History />
            我的提问与护士回复
          </h2>
          {ready && !recent.length && (
            <p className="muted">查询后，可在这里查看结果和审阅进度。</p>
          )}
          {recent.map((item) => (
            <button
              className="line"
              disabled={busy}
              key={item.id}
              onClick={() => show(null, item.id)}
            >
              <span>
                {item.question}
                <small>{item.notice}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </aside>
      </div>
    </main>
  );
}
