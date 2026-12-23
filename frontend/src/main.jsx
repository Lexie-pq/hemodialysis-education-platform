import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Leaf,
  UserRound,
  Stethoscope,
  LogOut,
  ArrowRight,
  Type,
  BookOpen,
  MessagesSquare,
  ShieldCheck,
} from 'lucide-react';
import { api } from './api';
import Nurse from './Nurse';
import Patient from './Patient';
import './styles.css';

function Brand() {
  return (
    <div className="brand">
      <span className="mark">
        <Leaf />
      </span>
      血透饮食健康助手
    </div>
  );
}

function Login({ onLogin }) {
  const [role, setRole] = useState('patient');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(
        await api('/auth/login', 'POST', {
          username: role,
          password: event.target.password.value,
        }),
      );
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="entry">
      <section className="intro">
        <Brand />
        <p className="english">Hemodialysis Dietary Education</p>
        <h1>
          从日常饮食出发，
          <br />
          了解透析营养。
        </h1>
        <p>
          <MessagesSquare />
          选择饮食主题，提出您的问题
        </p>
        <p>
          <BookOpen />
          对照医学原文，了解适用条件
        </p>
        <p>
          <ShieldCheck />
          反馈阅读感受，查看护士审阅进度
        </p>
      </section>
      <form className="signin" onSubmit={submit}>
        <h2>登录平台</h2>
        <div className="tabs">
          {[
            ['patient', '患者', UserRound],
            ['nurse', '护士', Stethoscope],
          ].map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              disabled={busy}
              aria-pressed={role === id}
              onClick={() => {
                setRole(id);
                setError('');
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
        <label>
          演示账号
          <input readOnly autoComplete="username" value={role} />
        </label>
        <label>
          密码
          <input
            key={role}
            name="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="请输入演示密码"
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? '登录中…' : '登录'}
          <ArrowRight />
        </button>
        <small>仅供研究演示，请勿填写真实患者信息。</small>
      </form>
    </main>
  );
}

function App() {
  const [user, setUser] = useState(undefined);
  const [error, setError] = useState('');
  const [large, setLarge] = useState(localStorage.getItem('size') === 'large');
  useEffect(() => {
    function expired() {
      setUser(null);
    }
    window.addEventListener('expired', expired);
    api('/auth/me')
      .then(setUser)
      .catch((reason) => {
        if (reason.status !== 401) setError('服务暂时无法连接，请刷新页面。');
        setUser(null);
      });
    return () => window.removeEventListener('expired', expired);
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('large', large);
    localStorage.setItem('size', large ? 'large' : 'normal');
  }, [large]);
  if (user === undefined) return <main>正在连接平台…</main>;
  if (!user)
    return (
      <>
        {error && <p role="alert">{error}</p>}
        <Login
          onLogin={(value) => {
            setUser(value);
            setError('');
          }}
        />
      </>
    );
  const nurse = user.role === 'nurse';
  return (
    <>
      <header>
        <div className="bar">
          <Brand />
          <button aria-pressed={large} onClick={() => setLarge(!large)}>
            <Type />
            {large ? '标准字号' : '大字号'}
          </button>
          <span className="account">{nurse ? '护士' : '患者'}演示账号</span>
          <button
            onClick={async () => {
              try {
                await api('/auth/logout', 'POST');
                setUser(null);
              } catch (reason) {
                setError(reason.message);
              }
            }}
          >
            <LogOut />
            退出
          </button>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      {nurse ? <Nurse /> : <Patient />}
      <footer>
        研究演示 · 请勿提交个人信息。个体化饮食与治疗请咨询医护人员。
      </footer>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
