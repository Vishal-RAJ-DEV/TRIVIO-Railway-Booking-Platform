import { create } from 'zustand';
import { authApi } from '../api/auth.api';

export const useAuthStore = create((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,

  setUser: (user) => set({ user, isAuthenticated: !!user, isLoading: false }),

  fetchProfile: async () => {
    try {
      const response = await authApi.getProfile();
      const user = response.data?.user || response.data;
      set({ user, isAuthenticated: !!user, isLoading: false });
      return user;
    } catch {
      set({ user: null, isAuthenticated: false, isLoading: false });
      return null;
    }
  },

  logout: () => set({ user: null, isAuthenticated: false, isLoading: false }),

  signOut: async () => {
    try {
      await authApi.logout();
    } catch {
      // Local sign-out still completes if the network is unavailable.
    } finally {
      set({ user: null, isAuthenticated: false, isLoading: false });
    }
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('auth:logout', () => {
    useAuthStore.getState().logout();
  });
}
