import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = still checking, null = signed out

  const refresh = useCallback(async () => {
    try { const { user } = await api('/auth/me'); setUser(user); } catch { setUser(null); }
  }, []);

  useEffect(() => {
    refresh();
    const onUnauthorized = () => setUser(null);
    window.addEventListener('cv:unauthorized', onUnauthorized);
    return () => window.removeEventListener('cv:unauthorized', onUnauthorized);
  }, [refresh]);

  const login = async (email, password) => { const { user } = await api('/auth/login', { method: 'POST', body: { email, password } }); setUser(user); return user; };
  const register = async (data) => { const { user } = await api('/auth/register', { method: 'POST', body: data }); setUser(user); return user; };
  const logout = async () => { await api('/auth/logout', { method: 'POST' }).catch(() => {}); setUser(null); };

  return <AuthContext.Provider value={{ user, setUser, login, register, logout, refresh }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export const homeFor = (role) => ({ citizen: '/my-reports', officer: '/cases', admin: '/cases', analyst: '/dashboard' }[role] || '/');

/** Client-side guard for navigation. The server enforces the same rules on every request. */
export function RequireRole({ roles, children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (user === undefined) return <div className="page"><p className="muted">Loading…</p></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}
