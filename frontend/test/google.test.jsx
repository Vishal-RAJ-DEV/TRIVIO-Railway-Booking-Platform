// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { ToastProvider } from '../src/components/ui/Toast';
import { useAuthStore } from '../src/store/auth.store';
import { authApi } from '../src/api/auth.api';
import LoginPage from '../src/pages/LoginPage';

afterEach(() => {
  cleanup();
  useAuthStore.getState().logout();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function Destination() {
  const location = useLocation();
  return <output>{location.pathname + location.search}</output>;
}

it('handles a rejected Google credential and restores the journey after a successful retry', async () => {
  const clientId = 'trivio-test.apps.googleusercontent.com';
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', clientId);
  const initialize = vi.fn();
  const renderButton = vi.fn();
  vi.stubGlobal('google', { accounts: { id: { initialize, renderButton } } });
  const request = vi.spyOn(authApi, 'googleAuth')
    .mockRejectedValueOnce(new Error('Credential expired'))
    .mockResolvedValueOnce({ loggedInUser: { id: 'traveler' } });
  const journey = '/seats/trip?from=a&to=b&date=2030-01-01';
  render(<ToastProvider><MemoryRouter initialEntries={['/login?redirect=' + encodeURIComponent(journey)]}>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/seats/:scheduleId" element={<Destination />} />
    </Routes>
  </MemoryRouter></ToastProvider>);
  await waitFor(() => expect(renderButton).toHaveBeenCalledTimes(1), { timeout: 5000 });
  const options = initialize.mock.calls[0][0];
  expect(options).toMatchObject({ client_id: clientId, ux_mode: 'popup' });
  await act(async () => options.callback({}));
  expect(request).not.toHaveBeenCalled();
  await act(async () => options.callback({ credential: 'expired' }));
  expect(screen.getByText('Credential expired')).toBeTruthy();
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  await act(async () => options.callback({ credential: 'verified' }));
  expect(request).toHaveBeenLastCalledWith('verified');
  expect(screen.getByText(journey)).toBeTruthy();
  expect(useAuthStore.getState().user.id).toBe('traveler');
});
