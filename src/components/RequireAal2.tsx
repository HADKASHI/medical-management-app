import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { BackupOverdueBanner } from '@/features/backups/BackupOverdueBanner';
import { AppBadge } from '@/features/badge/AppBadge';
import { AnswerSync } from '@/features/doses/AnswerSync';
import { DeliveryProblemsBanner } from '@/features/push/DeliveryProblemsBanner';
import { forgetAccess, hasOfflineAccess } from '@/lib/offlineAccess';
import { currentAuthStep, getSupabase } from '@/lib/supabase';
import { AppShell } from './AppShell';
import { AnswerBanners, NeedsConnection } from './OfflineGuard';
import { EmptyState, Page } from './Page';
import { Button } from './ui/button';

/** How long a weak connection may hold up opening the app from the last sign-in. */
const PATIENCE_MS = 2_000;

/**
 * Renders its children only for a session that passed TOTP (aal2); anything
 * less goes to Sign in. RLS enforces the same rule on every table, so this is
 * only about showing the right screen. Without a connection the session can't
 * be renewed, so the screens then stay open for 7 days after the last one
 * (privacy-security.md#offline-data).
 *
 * Signed-in screens are read-only offline. With `offlineWrites` the screen
 * wraps what needs a connection in NeedsConnection itself, because it logs
 * Doses. The "Backup overdue" banner sits above every one of them, and a
 * "Delivery problems" banner while a push or invite has permanently failed.
 * The Home Screen badge is brought up to date, and waiting Dose Answers are
 * sent, whenever the app is open. All of it sits in the AppShell, with the
 * bottom tab bar.
 */
export function RequireAal2({
  offlineWrites = false,
  children,
}: {
  offlineWrites?: boolean;
  children: ReactNode;
}) {
  const [state, setState] = useState<'checking' | 'allowed' | 'denied' | 'connect'>(() =>
    // Renewing the session is retried for a while: don't wait for that offline.
    !navigator.onLine && hasOfflineAccess() ? 'allowed' : 'checking',
  );

  const check = useCallback(() => {
    const timer = setTimeout(() => {
      if (hasOfflineAccess()) setState((now) => (now === 'checking' ? 'allowed' : now));
    }, PATIENCE_MS);
    void currentAuthStep().then((step) => {
      clearTimeout(timer);
      if (step === 'unreachable') setState(hasOfflineAccess() ? 'allowed' : 'connect');
      else setState(step === 'done' ? 'allowed' : 'denied');
    });
  }, []);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    check();
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', onVisible);
    const { data } = getSupabase().auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT') return;
      forgetAccess();
      setState('denied');
    });
    return () => {
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', onVisible);
      data.subscription.unsubscribe();
    };
  }, [check]);

  if (state === 'checking') return null;
  if (state === 'denied') return <Navigate to="/sign-in" replace />;
  if (state === 'connect') {
    return (
      <Page title="Medical Management">
        <EmptyState>
          Connect to the internet to continue. This device has been offline for more than 7 days.
          Doses waiting to be sent are kept.
        </EmptyState>
        <Button className="w-full" onClick={check}>
          Try again
        </Button>
      </Page>
    );
  }
  return (
    <>
      <AppBadge />
      <AnswerSync />
      <AppShell
        banners={
          <>
            <BackupOverdueBanner />
            <AnswerBanners />
          </>
        }
      >
        <NeedsConnection>
          <DeliveryProblemsBanner />
        </NeedsConnection>
        {offlineWrites ? children : <NeedsConnection>{children}</NeedsConnection>}
      </AppShell>
    </>
  );
}
