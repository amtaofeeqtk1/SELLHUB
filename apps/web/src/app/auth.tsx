import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:4000';
export type Business = { id: string; name: string; legalName?: string | null; phone?: string | null; slug: string; role: 'owner' | 'administrator' | 'staff' };
export type Member = { id: string; email: string; displayName: string; role: string; status: string; createdAt: string };
export type User = { id: string; email: string; displayName: string };
type AuthState = { user: User | null; businesses: Business[]; loading: boolean; csrf: string; reload: () => Promise<void>; signOut: () => Promise<void> };
const AuthContext = createContext<AuthState | null>(null);

export async function api<T>(path: string, init: RequestInit = {}, csrf?: string): Promise<T> {
  const response = await fetch(new URL(path, baseUrl), { ...init, credentials: 'include', headers: { 'content-type': 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}), ...init.headers } });
  const body: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof body === 'object' && body && 'error' in body ? String(body.error) : 'Something went wrong. Please try again.');
  return body as T;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [csrf, setCsrf] = useState('');
  const [loading, setLoading] = useState(true);
  const reload = async () => {
    try { const result = await api<{ user: User; businesses: Business[]; csrfToken: string }>('/auth/me'); setUser(result.user); setBusinesses(result.businesses); setCsrf(result.csrfToken); }
    catch { setUser(null); setBusinesses([]); setCsrf(''); }
    finally { setLoading(false); }
  };
  useEffect(() => { void reload(); }, []);
  const signOut = async () => { if (csrf) await api('/auth/logout', { method: 'POST' }, csrf); setUser(null); setBusinesses([]); setCsrf(''); };
  const value = useMemo(() => ({ user, businesses, loading, csrf, reload, signOut }), [user, businesses, loading, csrf]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error('AuthProvider is missing.'); return value; }
