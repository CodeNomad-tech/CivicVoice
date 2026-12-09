import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, homeFor } from '../auth.jsx';
import { Alert, Field } from '../components/ui.jsx';

export function passwordProblems(pw) {
  const p = [];
  if (pw.length < 10) p.push('at least 10 characters');
  if (!/[A-Za-z]/.test(pw)) p.push('a letter');
  if (!/[0-9]/.test(pw)) p.push('a number');
  return p;
}

function PasswordInput({ id, value, onChange, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="password-wrap">
      <input id={id} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required maxLength={128} />
      <button type="button" className="btn btn-link" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? 'Hide' : 'Show'}</button>
    </div>
  );
}

export function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      const u = await login(email, password);
      navigate(location.state?.from || homeFor(u.role), { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="page auth-page">
      <form className="card auth-card" onSubmit={submit} noValidate>
        <h1>Sign in</h1>
        <Alert>{error}</Alert>
        <Field label="Email address" htmlFor="email">
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password">
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>
        <button className="btn btn-primary btn-block" disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="center muted">New here? <Link to="/register">Create an account</Link></p>
      </form>
    </div>
  );
}

export function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '', confirm: '', consent: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const pwIssues = passwordProblems(f.password);
  const errors = {
    name: f.name.trim().length < 2 ? 'Enter your name.' : '',
    email: !/^\S+@\S+\.\S+$/.test(f.email) ? 'Enter a valid email address.' : '',
    phone: f.phone && !/^\+?[0-9 ]{9,15}$/.test(f.phone) ? 'Enter a valid phone number, e.g. +260 97 1234567.' : '',
    password: pwIssues.length ? `Password needs ${pwIssues.join(', ')}.` : '',
    confirm: f.confirm !== f.password ? 'Passwords do not match.' : '',
    consent: !f.consent ? 'Please accept the privacy notice to continue.' : '',
  };
  const valid = Object.values(errors).every((x) => !x);

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (!valid) return;
    setError(''); setBusy(true);
    try {
      await register({ name: f.name, email: f.email, phone: f.phone, password: f.password, consent: f.consent });
      navigate('/my-reports', { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const show = (k) => (touched ? errors[k] : '');

  return (
    <div className="page auth-page">
      <form className="card auth-card" onSubmit={submit} noValidate>
        <h1>Create your account</h1>
        <p className="muted">Citizens can register here. Staff accounts are created by the system administrator.</p>
        <Alert>{error}</Alert>
        <Field label="Full name" htmlFor="name" error={show('name')}>
          <input id="name" value={f.name} onChange={set('name')} autoComplete="name" maxLength={80} required />
        </Field>
        <Field label="Email address" htmlFor="email" error={show('email')} hint="Used to sign in and, if you choose, to contact you about a report.">
          <input id="email" type="email" value={f.email} onChange={set('email')} autoComplete="email" maxLength={120} required />
        </Field>
        <Field label="Phone number" htmlFor="phone" optional error={show('phone')} hint="Only shared with officers if you choose phone as your contact preference.">
          <input id="phone" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" placeholder="+260 97 1234567" />
        </Field>
        <Field label="Password" htmlFor="password" error={show('password')} hint="At least 10 characters, including a letter and a number.">
          <PasswordInput id="password" value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" />
        </Field>
        {f.password && (
          <ul className="pw-checklist" aria-live="polite">
            <li className={f.password.length >= 10 ? 'ok' : ''}>10+ characters</li>
            <li className={/[A-Za-z]/.test(f.password) ? 'ok' : ''}>A letter</li>
            <li className={/[0-9]/.test(f.password) ? 'ok' : ''}>A number</li>
          </ul>
        )}
        <Field label="Confirm password" htmlFor="confirm" error={show('confirm')}>
          <input id="confirm" type="password" value={f.confirm} onChange={set('confirm')} autoComplete="new-password" required />
        </Field>
        <div className={`field checkbox ${show('consent') ? 'has-error' : ''}`}>
          <label>
            <input type="checkbox" checked={f.consent} onChange={set('consent')} />
            <span>I understand that my details are used only to handle my reports, are visible only to me and the officers handling them, and that this is an academic pilot, not an official service.</span>
          </label>
          {show('consent') && <p className="field-error">{errors.consent}</p>}
        </div>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        <p className="center muted">Already registered? <Link to="/login">Sign in</Link></p>
      </form>
    </div>
  );
}
