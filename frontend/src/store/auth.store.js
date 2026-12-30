import { useBookingStore } from './booking.store';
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

useAuthStore.subscribe((state, previous) => {
  if (previous.user?.id && previous.user.id !== state.user?.id) {
    useBookingStore.getState().reset();
    sessionStorage.removeItem('trivio.attempt');
    Object.keys(sessionStorage).filter(key => key.startsWith('trivio.verifying.'))
      .forEach(key => sessionStorage.removeItem(key));
  }
});
