import React, { useEffect, useState } from 'react';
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
          setMessage('反馈已保存，护士可查看。');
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
  const [topic, choose] = useState('potassium');
  const [questions, setQuestions] = useState([]);
  const [recent, setRecent] = useState([]);
  const [question, setQuestion] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all([api('/questions'), api('/answers')])
      .then(([items, history]) => {
        setQuestions(items);
        setRecent(history);
        if (items.length) choose(items[0].category);
      })
      .catch((reason) => setError(reason.message))
      .finally(() => setReady(true));
  }, []);
  async function show(text, id) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const item = id
        ? await api('/answers/' + id)
        : await api('/ask', 'POST', { question: text });
      if (!id)
        setRecent((old) =>
          [{ id: item.id, question: item.question }, ...old].slice(0, 10),
        );
      setResult(item);
      window.scrollTo(0, 0);
    } catch (reason) {
      setError(reason.message);
    } finally {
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
              <small>{modes[result.mode]}</small>
              <ReviewBadge status={result.review_status} />
            </div>
            <h1>{result.question}</h1>
            <p className="notice">
              {result.revised ? '护士修订稿' : result.message}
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
            <Feedback id={result.id} />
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
            placeholder="请输入您的饮食问题，例如血钾偏高时如何选盐？"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <div className="row">
            <small>每次独立查询 · 请勿输入个人资料</small>
            <button className="primary" disabled={busy || !question.trim()}>
              <Search />
              {busy ? '查询中…' : '提问'}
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
            最近查询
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
              {item.question}
              <ChevronRight />
            </button>
          ))}
        </aside>
      </div>
    </main>
  );
}
