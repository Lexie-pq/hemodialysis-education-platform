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
import Studio from './Studio';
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
  const [register, setRegister] = useState(false);
  const [role, setRole] = useState('patient');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const form = event.currentTarget;
      const username = form.username.value.trim();
      const password = form.password.value;
      if (register)
        await api('/auth/register', 'POST', {
          username,
          password,
          confirm: form.confirm.value,
        });
      onLogin(
        await api('/auth/login', 'POST', {
          username,
          password,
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
        <h2>{register ? '注册患者账号' : '登录平台'}</h2>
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
                setRegister(false);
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
          用户名
          <input
            key={role + register}
            name="username"
            autoComplete="username"
            required
            defaultValue={register ? '' : role}
            readOnly={role === 'nurse'}
          />
          {register && (
            <small>3–24 个小写字母、数字、汉字或下划线。密码至少 8 位。</small>
          )}
        </label>
        <label>
          密码
          <input
            key={role}
            name="password"
            type="password"
            required
            autoComplete="current-password"
            placeholder="请输入密码"
          />
        </label>
        {register && (
          <label>
            确认密码
            <input
              type="password"
              name="confirm"
              autoComplete="new-password"
              required
            />
          </label>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? '处理中…' : register ? '注册并登录' : '登录'}
          <ArrowRight />
        </button>
        {role === 'patient' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setRegister(!register);
              setError('');
            }}
          >
            {register ? '返回登录' : '注册患者账号'}
          </button>
        )}
        <small>仅供研究演示，请勿填写真实患者信息。</small>
      </form>
    </main>
  );
}

function App() {
  const [size,setSize]=useState(()=>Math.min(24, Math.max(14,Number(localStorage.getItem('nurseSize'))||18)));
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
  useEffect(()=>{
    if(user?.role!=='nurse')return;
    localStorage.setItem('nurseSize',String(size));
    document.documentElement.style.fontSize=size+'px';
    return ()=>{document.documentElement.style.fontSize=''};
  },[user,size]);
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
          {nurse ? <div className="brand"><span className="mark"><Leaf/></span>血透宣教助手</div> : <Brand />}
          {nurse ? <div className="nSize"><label>字号 <input type="range" min={14} max={24} step={1} value={size} onChange={e=>setSize(+e.target.value)} /> {size}px</label><button onClick={()=>setSize(18)}>重置</button></div> : <button aria-pressed={large} onClick={() => setLarge(!large)}>
            <Type />
            {large ? '标准字号' : '大字号'}
          </button>}
          <span className="account">{user.username}</span>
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
      {nurse ? <Studio /> : <Patient />}
      <footer>
        研究演示 · 请勿提交个人信息。个体化饮食与治疗请咨询医护人员。
      </footer>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
