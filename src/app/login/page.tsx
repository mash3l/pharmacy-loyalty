'use client';
import { useState } from 'react';

export default function Login() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const res = await fetch('/api/staff/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    if (res.ok) { window.location.href = '/'; return; }
    setError((await res.json().catch(() => ({}))).error ?? 'تعذر تسجيل الدخول');
    setBusy(false);
  }

  return (
    <div className="wrap" style={{ maxWidth: 380, paddingTop: '12vh' }}>
      <h1>تسجيل الدخول</h1>
      <form className="panel" onSubmit={submit}>
        <label htmlFor="pw">كلمة السر</label>
        <input id="pw" type="password" value={password} onChange={e => setPassword(e.target.value)} autoFocus autoComplete="current-password" />
        {error && <p className="err" role="alert">{error}</p>}
        <p><button disabled={busy || !password}>دخول</button></p>
      </form>
    </div>
  );
}
