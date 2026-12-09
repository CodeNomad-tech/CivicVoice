import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert, Field } from '../components/ui.jsx';
import { passwordProblems } from './AuthPages.jsx';

export default function Account() {
  const { user, setUser } = useAuth();
  const [p, setP] = useState({ name: user.name, phone: user.phone || '' });
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [msg, setMsg] = useState({});
  const [pwMsg, setPwMsg] = useState({});

  const saveProfile = async (e) => {
    e.preventDefault(); setMsg({});
    try { const { user: u } = await api('/auth/me', { method: 'PATCH', body: p }); setUser(u); setMsg({ ok: 'Profile saved.' }); }
    catch (err) { setMsg({ error: err.message }); }
  };
  const changePw = async (e) => {
    e.preventDefault(); setPwMsg({});
    const issues = passwordProblems(pw.next);
    if (issues.length) return setPwMsg({ error: `New password needs ${issues.join(', ')}.` });
    if (pw.next !== pw.confirm) return setPwMsg({ error: 'New passwords do not match.' });
    try { await api('/auth/change-password', { method: 'POST', body: { current: pw.current, next: pw.next } }); setPw({ current: '', next: '', confirm: '' }); setPwMsg({ ok: 'Password changed.' }); }
    catch (err) { setPwMsg({ error: err.message }); }
  };

  return (
    <div className="page narrow stack">
      <h1>Account</h1>
      <form className="card" onSubmit={saveProfile}>
        <h2 className="card-title">Profile</h2>
        <Alert>{msg.error}</Alert><Alert kind="success">{msg.ok}</Alert>
        <Field label="Email" htmlFor="em" hint="Contact the administrator to change your sign-in email."><input id="em" value={user.email} disabled /></Field>
        <Field label="Full name" htmlFor="nm"><input id="nm" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} required maxLength={80} /></Field>
        <Field label="Phone" htmlFor="ph" optional><input id="ph" type="tel" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} placeholder="+260 97 1234567" /></Field>
        <button className="btn btn-primary">Save profile</button>
      </form>
      <form className="card" onSubmit={changePw}>
        <h2 className="card-title">Change password</h2>
        <Alert>{pwMsg.error}</Alert><Alert kind="success">{pwMsg.ok}</Alert>
        <Field label="Current password" htmlFor="cp"><input id="cp" type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" required /></Field>
        <Field label="New password" htmlFor="np" hint="At least 10 characters, including a letter and a number."><input id="np" type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" required /></Field>
        <Field label="Confirm new password" htmlFor="cn"><input id="cn" type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" required /></Field>
        <button className="btn btn-primary">Change password</button>
      </form>
    </div>
  );
}
