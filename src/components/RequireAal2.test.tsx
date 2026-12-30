import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasOfflineAccess, rememberAccess } from '@/lib/offlineAccess';
import { RequireAal2 } from './RequireAal2';

type Step = 'password' | 'done' | 'unreachable';
let checkStep: () => Promise<Step>;
let onAuthChange: (event: string) => void;

vi.mock('@/lib/supabase', () => ({
  currentAuthStep: () => checkStep(),
  getSupabase: () => ({
    auth: {
      onAuthStateChange: (listener: (event: string) => void) => {
        onAuthChange = listener;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
    },
  }),
}));
vi.mock('@/features/badge/AppBadge', () => ({ AppBadge: () => null }));
vi.mock('@/features/doses/AnswerSync', () => ({ AnswerSync: () => null }));
vi.mock('@/features/doses/answers', () => ({ useAnswers: () => ({ unsent: [], messages: [] }) }));
vi.mock('@/features/backups/BackupOverdueBanner', () => ({ BackupOverdueBanner: () => null }));
vi.mock('@/features/push/DeliveryProblemsBanner', () => ({ DeliveryProblemsBanner: () => null }));

const DAY = 24 * 60 * 60 * 1000;

function renderApp(props: { offlineWrites?: boolean } = {}) {
  render(
    <MemoryRouter>
      <Routes>
        <Route
          path="/"
          element={
            <RequireAal2 {...props}>
              <button>Private</button>
            </RequireAal2>
          }
        />
        <Route path="/sign-in" element={<p>Sign in</p>} />
      </Routes>
    </MemoryRouter>,
  );
}
const goOffline = () => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

beforeEach(() => {
  localStorage.clear();
  checkStep = async () => 'done';
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('RequireAal2', () => {
  it('opens for a session that passed TOTP and sends anyone else to Sign in', async () => {
    renderApp();
    expect(await screen.findByText('Private')).toBeEnabled();
  });

  it('goes to Sign in without a session', async () => {
    checkStep = async () => 'password';
    renderApp();
    expect(await screen.findByText('Sign in')).toBeInTheDocument();
  });

  it('opens offline when the login can’t be renewed, for 7 days after the last connection', async () => {
    goOffline();
    checkStep = async () => 'unreachable';
    rememberAccess('owner', Date.now() - 6 * DAY);
    renderApp();

    expect(await screen.findByText('Private')).toBeDisabled();
  });

  it('asks to connect after 7 days, and opens once it can', async () => {
    goOffline();
    checkStep = async () => 'unreachable';
    rememberAccess('owner', Date.now() - 8 * DAY);
    renderApp();

    expect(await screen.findByText(/Connect to the internet/)).toBeInTheDocument();
    expect(screen.queryByText('Private')).not.toBeInTheDocument();

    checkStep = async () => 'done';
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Private')).toBeInTheDocument();
  });

  it('opens from the last sign-in while a weak connection keeps it waiting', async () => {
    vi.useFakeTimers();
    checkStep = () => new Promise(() => {});
    rememberAccess('owner');
    renderApp();
    expect(screen.queryByText('Private')).not.toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(2_000));

    expect(screen.getByText('Private')).toBeInTheDocument();
  });

  it('closes, and ends offline access, when signed out from another device', async () => {
    rememberAccess('owner');
    renderApp();
    await screen.findByText('Private');

    act(() => onAuthChange('SIGNED_OUT'));

    expect(await screen.findByText('Sign in')).toBeInTheDocument();
    expect(hasOfflineAccess()).toBe(false);
  });

  it('leaves a screen with offline writes to disable its own controls', async () => {
    goOffline();
    rememberAccess('owner');
    renderApp({ offlineWrites: true });

    expect(await screen.findByText('Private')).toBeEnabled();
  });
});
