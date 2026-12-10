// Auth store (Zustand)
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { User, JWTPayload } from "@metamate/shared-types";
import { api } from "../lib/api";

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: { email: string; name: string; password: string; role?: string }) => Promise<void>;
  logout: () => void;
  checkAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      loading: true,
      
      login: async (email, password) => {
        const res = await api.post("/auth/login", { email, password });
        const { user, token } = res.data;
        api.defaults.headers.common.Authorization = `Bearer ${token}`;
        set({ user, token, isAuthenticated: true });
      },
      
      register: async (data) => {
        const res = await api.post("/auth/register", data);
        const { user, token } = res.data;
        api.defaults.headers.common.Authorization = `Bearer ${token}`;
        set({ user, token, isAuthenticated: true });
      },
      
      logout: () => {
        delete api.defaults.headers.common.Authorization;
        set({ user: null, token: null, isAuthenticated: false });
      },
      
      checkAuth: async () => {
        const token = get().token;
        if (!token) {
          set({ loading: false });
          return;
        }
        try {
          api.defaults.headers.common.Authorization = `Bearer ${token}`;
          const res = await api.get("/auth/me");
          set({ user: res.data, isAuthenticated: true, loading: false });
        } catch {
          get().logout();
          set({ loading: false });
        }
      },
    }),
    {
      name: "metamate-auth",
      partialize: (state) => ({ token: state.token, user: state.user }),
      onRehydrateStorage: () => (state) => {
        if (state?.token) {
          api.defaults.headers.common.Authorization = `Bearer ${state.token}`;
        }
      },
    }
  )
);