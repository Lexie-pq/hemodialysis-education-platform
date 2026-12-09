import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api';
import Nurse from './Nurse';
import Patient from './Patient';
import './styles.css';

function LoginDialog({ role, onClose, onLogin }) {
  const dialog = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current.showModal(); }, []);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      onLogin(await api('/auth/login', 'POST', { username: role, password: form.get('password') }));
    } catch (reason) {
      setError(reason.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog ref={dialog} onCancel={onClose} aria-labelledby="login-title">
      <form onSubmit={submit}>
        <div className="section-title"><h2 id="login-title">{role === 'patient' ? '患者' : '护士'}演示登录</h2>
          <button type="button" className="link-button" onClick={onClose}>关闭</button>
        </div>
        <p className="muted">账号 {role}</p>
        <label>演示密码<input autoComplete="current-password" type="password" name="password" autoFocus required /></label>
        {!!error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? '登录中…' : '登录'}</button>
      </form>
    </dialog>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [view, setView] = useState('patient');
  const [login, setLogin] = useState(null);
  const [health, setHealth] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [error, setError] = useState('');
  const [patientViewVersion, setPatientViewVersion] = useState(0);

  useEffect(() => {
    Promise.all([api('/health'), api('/questions')]).then(([status, items]) => {
      setHealth(status);
      setQuestions(items);
    }).catch(() => setError('后端暂不可用，请检查本地服务。'));
    api('/auth/me').then(current => { setUser(current); setView(current.role); }).catch(reason => {
      if (reason.status !== 401) setError('无法读取演示账号状态。');
    });
  }, []);

  async function logout() {
    try {
      await api('/auth/logout', 'POST');
      setUser(null);
      setView('patient');
      setPatientViewVersion(value => value + 1);
    } catch (reason) {
      setError(reason.message);
    }
  }

  const activeView = view === 'nurse' && user?.role === 'nurse' ? 'nurse' : 'patient';
  return (
    <>
      <header>
        <div className="topbar">
          <button type="button" className="brand" onClick={() => setView('patient')}>
            <span className="brand-mark" aria-hidden="true">＋</span><span>透析饮食宣教</span>
          </button>
          <nav aria-label="角色导航">
            <button className={activeView === 'patient' ? 'current' : ''} onClick={() => setView('patient')}>患者首页</button>
            <button className={activeView === 'nurse' ? 'current' : ''}
              onClick={() => user?.role === 'nurse' ? setView('nurse') : setLogin('nurse')}>护士工作台</button>
          </nav>
          <div className="account">{user ? <>
            <span>{user.role === 'nurse' ? '护士演示账号' : '患者演示账号'}</span>
            <button className="secondary" onClick={logout}>退出</button>
          </> : <button className="secondary" onClick={() => setLogin('patient')}>患者登录</button>}</div>
        </div>
      </header>
      <main>
        {!!error && <p className="error" role="alert">{error}</p>}
        {activeView === 'nurse' ? <Nurse /> : <Patient key={patientViewVersion} health={health} questions={questions}
          user={user?.role === 'patient' ? user : null} openLogin={setLogin} />}
      </main>
      <footer>血液透析饮食健康智能宣教平台 · 研究演示</footer>
      {login && <LoginDialog role={login} onClose={() => setLogin(null)} onLogin={current => {
        setUser(current); setView(current.role); setLogin(null);
      }} />}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
