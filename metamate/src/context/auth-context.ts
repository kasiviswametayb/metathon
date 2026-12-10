import { createContext, useContext } from 'react';
import type { User } from '../lib/schemas';

export interface AuthContextValue {
  user: User | null;
  loading: boolean;
  demoMode: boolean;
  setDemoMode: (val: boolean) => void;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
