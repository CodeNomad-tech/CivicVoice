import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { Alert, Field } from '../components/ui.jsx';
import { LocationPicker } from '../components/maps.jsx';

const ACCEPT = {
  'image/jpeg': 5, 'image/png': 5, 'image/webp': 5, 'video/mp4': 25, 'video/webm': 25,
};
const MAX_FILES = 4;

export default function NewReport() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState([]);
  const [f, setF] = useState({ title: '', description: '', category_id: '', area_text: '', incident_at: '', contact_pref: 'in_app' });
  const [point, setPoint] = useState(null);
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [suggestion, setSuggestion] = useState(null);
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => { api('/meta/categories').then(setCategories).catch((e) => setError(e.message)); }, []);

  // Rule-based category suggestion as the citizen types (they can always choose differently).
  useEffect(() => {
    if ((f.title + f.description).trim().length < 8) { setSuggestion(null); return; }
    const t = setTimeout(() => {
      api('/complaints/suggest-category', { method: 'POST', body: { title: f.title, description: f.description } })
        .then(({ suggestion }) => {
          setSuggestion(suggestion);
          if (suggestion && !categoryTouched) setF((prev) => ({ ...prev, category_id: String(suggestion.id) }));
        }).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [f.title, f.description, categoryTouched]);

  const previews = useMemo(() => files.map((file) => ({ file, url: URL.createObjectURL(file) })), [files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  const addFiles = (list) => {
    setFileError('');
    const next = [...files];
    for (const file of list) {
      const maxMb = ACCEPT[file.type];
      if (!maxMb) { setFileError(`"${file.name}" is not an accepted type. Use JPG, PNG, WEBP, MP4 or WEBM.`); continue; }
      if (file.size > maxMb * 1024 * 1024) { setFileError(`"${file.name}" is too large (max ${maxMb} MB).`); continue; }
      if (next.length >= MAX_FILES) { setFileError(`You can attach up to ${MAX_FILES} files.`); break; }
      next.push(file);
    }
    setFiles(next);
  };

  const errors = {
    title: f.title.trim().length < 5 ? 'Give your report a short title (at least 5 characters).' : '',
    description: f.description.trim().length < 20 ? 'Describe the problem in at least 20 characters.' : '',
    category_id: !f.category_id ? 'Choose a service category.' : '',
    location: !point && f.area_text.trim().length < 3 ? 'Add a location: use GPS, drop a pin, or type the area.' : '',
  };
  const valid = Object.values(errors).every((x) => !x);
  const show = (k) => (submitted ? errors[k] : '');

  const submit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (!valid) { setError('Please fix the highlighted fields.'); return; }
    setError(''); setBusy(true);
    const form = new FormData();
    Object.entries(f).forEach(([k, v]) => form.append(k, v));
    if (point) { form.append('lat', point.lat); form.append('lng', point.lng); form.append('location_source', point.source); }
    files.forEach((file) => form.append('evidence', file));
    try {
      const { reference } = await api('/complaints', { method: 'POST', form });
      navigate('/my-reports', { state: { created: reference } });
    } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <div className="page narrow">
      <h1>Report a problem</h1>
      <p className="muted">Fields marked optional can be left blank. Everything else is needed to route your report.</p>
      <form onSubmit={submit} noValidate className="stack">
        <Alert>{error}</Alert>

        <section className="card">
          <h2 className="card-title">1. What’s the problem?</h2>
          <Field label="Title" htmlFor="title" error={show('title')} hint="For example: “No water in Matero since Monday”">
            <input id="title" value={f.title} onChange={set('title')} maxLength={150} required />
          </Field>
          <Field label="Description" htmlFor="description" error={show('description')} hint="What is happening, since when, and how many people are affected.">
            <textarea id="description" rows={5} value={f.description} onChange={set('description')} maxLength={4000} required />
          </Field>
          <Field label="Service category" htmlFor="category" error={show('category_id')}>
            <select id="category" value={f.category_id} onChange={(e) => { setCategoryTouched(true); set('category_id')(e); }} required>
              <option value="">Choose a category…</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          {suggestion && (
            <p className="suggestion">
              Suggested category: <strong>{suggestion.name}</strong> <span className="muted">(based on: {suggestion.matched.slice(0, 3).join(', ')})</span>
              {String(suggestion.id) !== f.category_id && (
                <button type="button" className="btn btn-link" onClick={() => setF({ ...f, category_id: String(suggestion.id) })}>Use this</button>
              )}
            </p>
          )}
          <Field label="When did it happen?" htmlFor="incident_at" optional>
            <input id="incident_at" type="datetime-local" value={f.incident_at} onChange={set('incident_at')} max={new Date().toISOString().slice(0, 16)} />
          </Field>
        </section>

        <section className={`card ${show('location') ? 'has-error' : ''}`}>
          <h2 className="card-title">2. Where is it?</h2>
          <LocationPicker value={point} onChange={setPoint} />
          <Field label={point ? 'Area or landmark' : 'Area or landmark (required if no pin)'} htmlFor="area" optional={!!point} error={show('location')}>
            <input id="area" value={f.area_text} onChange={set('area_text')} maxLength={200} placeholder="e.g. Matero, near the market" />
          </Field>
        </section>

        <section className="card">
          <h2 className="card-title">3. Evidence <span className="optional">(optional)</span></h2>
          <label className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
            <input type="file" accept={Object.keys(ACCEPT).join(',')} multiple onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
            <span><strong>Add photos or a short video</strong><br /><small>JPG, PNG, WEBP up to 5 MB · MP4, WEBM up to 25 MB · up to {MAX_FILES} files</small></span>
          </label>
          {fileError && <p className="field-error">{fileError}</p>}
          {previews.length > 0 && (
            <ul className="thumbs">
              {previews.map((p, i) => (
                <li key={p.url}>
                  {p.file.type.startsWith('image/') ? <img src={p.url} alt={`Attachment ${i + 1}`} /> : <video src={p.url} muted />}
                  <button type="button" className="thumb-remove" aria-label={`Remove ${p.file.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>×</button>
                </li>
              ))}
            </ul>
          )}
          <p className="hint">Please avoid photos that show people’s faces or vehicle number plates.</p>
        </section>

        <section className="card">
          <h2 className="card-title">4. How should we contact you?</h2>
          <div className="radio-group" role="radiogroup">
            {[['in_app', 'In-app notifications only'], ['email', 'Email (officers may email you)'], ['phone', 'Phone (officers may call you)']].map(([v, l]) => (
              <label key={v}><input type="radio" name="contact" value={v} checked={f.contact_pref === v} onChange={set('contact_pref')} /> {l}</label>
            ))}
          </div>
          <p className="hint">Your contact details are only visible to officers handling this report.</p>
        </section>

        <button className="btn btn-primary btn-lg" disabled={busy}>{busy ? 'Submitting…' : 'Submit report'}</button>
      </form>
    </div>
  );
}
