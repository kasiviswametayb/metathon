import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import type { User } from '../lib/schemas';
import { AuthContext } from './auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [demoMode, setDemoMode] = useState(false);

  async function refreshUser() {
    try {
      const res = await api.get('/auth/me');
      setUser(res.data?.data ?? null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshUser();
  }, []);

  async function login(email: string, password: string): Promise<User> {
    const res = await api.post('/auth/login', { email, password });
    const loggedIn = res.data.data as User;
    setUser(loggedIn);
    return loggedIn;
  }

  async function logout() {
    await api.post('/auth/logout').catch(() => {});
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, demoMode, setDemoMode, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}
