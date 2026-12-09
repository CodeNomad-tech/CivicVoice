import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, RequireRole } from './auth.jsx';
import { api, fmtDate } from './api.js';
import Home from './pages/Home.jsx';
import { Login, Register } from './pages/AuthPages.jsx';
import MyReports from './pages/MyReports.jsx';
import NewReport from './pages/NewReport.jsx';
import ReportDetail from './pages/ReportDetail.jsx';
import Cases from './pages/Cases.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Reports from './pages/Reports.jsx';
import Admin from './pages/Admin.jsx';
import Account from './pages/Account.jsx';

const NAV = {
  citizen: [['/my-reports', 'My reports'], ['/report/new', 'New report']],
  officer: [['/cases', 'Cases'], ['/dashboard', 'Dashboard'], ['/reports', 'Reports']],
  admin: [['/cases', 'Cases'], ['/dashboard', 'Dashboard'], ['/reports', 'Reports'], ['/admin', 'Administration']],
  analyst: [['/dashboard', 'Dashboard'], ['/reports', 'Reports']],
};
const ROLE_LABEL = { citizen: 'Citizen', officer: 'Officer', admin: 'Administrator', analyst: 'Analyst' };

function Notifications() {
  const [data, setData] = useState({ rows: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();

  const load = () => api('/notifications').then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  useEffect(() => { setOpen(false); load(); }, [location.pathname]);
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const openItem = async (n) => {
    if (!n.read) await api(`/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
    if (n.reference) navigate(`/reports/${n.reference}`);
    load();
  };

  return (
    <div className="notif" ref={ref}>
      <button className="icon-btn" aria-label={`Notifications${data.unread ? `, ${data.unread} unread` : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" /></svg>
        {data.unread > 0 && <span className="notif-count">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-head">
            <strong>Notifications</strong>
            {data.unread > 0 && <button className="btn btn-link" onClick={() => api('/notifications/read-all', { method: 'POST' }).then(load)}>Mark all read</button>}
          </div>
          {data.rows.length === 0 && <p className="muted pad">No notifications yet.</p>}
          <ul>
            {data.rows.map((n) => (
              <li key={n.id}>
                <button className={`notif-item ${n.read ? '' : 'unread'}`} onClick={() => openItem(n)}>
                  <span>{n.message}</span>
                  <small>{fmtDate(n.created_at)}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Header() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setMenuOpen(false), [location.pathname]);

  return (
    <header className="header">
      <div className="header-inner">
        <Link to="/" className="brand">
          <span className="brand-mark" aria-hidden="true">CV</span>
          <span>CivicVoice <span className="brand-sub">Zambia</span></span>
        </Link>
        {user && (
          <button className="icon-btn menu-toggle" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18" /></svg>
          </button>
        )}
        <nav className={`nav ${menuOpen ? 'open' : ''}`} aria-label="Main">
          {user && NAV[user.role].map(([to, label]) => <NavLink key={to} to={to} end>{label}</NavLink>)}
        </nav>
        <div className="header-right">
          {user ? (
            <>
              <Notifications />
              <Link to="/account" className="user-chip" title="Account settings">
                <span className="user-name">{user.name}</span>
                <span className="user-role">{ROLE_LABEL[user.role]}{user.unit_name ? ` · ${user.unit_name.replace(' (pilot)', '')}` : ''}</span>
              </Link>
              <button className="btn btn-ghost" onClick={async () => { await logout(); navigate('/'); }}>Sign out</button>
            </>
          ) : user === null ? (
            <>
              <Link to="/login" className="btn btn-ghost">Sign in</Link>
              <Link to="/register" className="btn btn-primary">Create account</Link>
            </>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function NotFound() {
  return <div className="page narrow"><h1>Page not found</h1><p><Link to="/">Go to the home page</Link></p></div>;
}

export default function App() {
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <Header />
      <main id="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/my-reports" element={<RequireRole roles={['citizen']}><MyReports /></RequireRole>} />
          <Route path="/report/new" element={<RequireRole roles={['citizen']}><NewReport /></RequireRole>} />
          <Route path="/reports/:ref" element={<RequireRole roles={['citizen', 'officer', 'admin']}><ReportDetail /></RequireRole>} />
          <Route path="/cases" element={<RequireRole roles={['officer', 'admin']}><Cases /></RequireRole>} />
          <Route path="/dashboard" element={<RequireRole roles={['officer', 'admin', 'analyst']}><Dashboard /></RequireRole>} />
          <Route path="/reports" element={<RequireRole roles={['officer', 'admin', 'analyst']}><Reports /></RequireRole>} />
          <Route path="/admin" element={<RequireRole roles={['admin']}><Admin /></RequireRole>} />
          <Route path="/account" element={<RequireRole><Account /></RequireRole>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <footer className="footer">
        <p>CivicVoice Zambia · Intelligent Citizen Feedback &amp; Public Service Monitoring System · Academic pilot (Lusaka)</p>
      </footer>
    </>
  );
}
