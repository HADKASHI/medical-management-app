import { useEffect, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { BackupOverdueBanner } from '@/features/backups/BackupOverdueBanner';
import { AppBadge } from '@/features/badge/AppBadge';
import { DeliveryProblemsBanner } from '@/features/push/DeliveryProblemsBanner';
import { currentAuthStep, getSupabase } from '@/lib/supabase';
import { AppShell } from './AppShell';
import { OfflineGuard } from './OfflineGuard';

/**
 * Renders its children only for a session that passed TOTP (aal2); anything
 * less goes to Sign in. RLS enforces the same rule on every table, so this is
 * only about showing the right screen. Signed-in screens are read-only offline
 * (OfflineGuard). The "Backup overdue" banner sits above every one of them,
 * and a "Delivery problems" banner while a push or invite has permanently failed.
 * The Home Screen badge is brought up to date whenever the app is open.
 * All of it sits in the AppShell, with the bottom tab bar.
 */
export function RequireAal2({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'checking' | 'allowed' | 'denied'>('checking');

  useEffect(() => {
    let active = true;
    currentAuthStep().then((step) => {
      if (active) setState(step === 'done' ? 'allowed' : 'denied');
    });
    const { data } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && active) setState('denied');
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  if (state === 'checking') return null;
  if (state === 'denied') return <Navigate to="/sign-in" replace />;
  return (
    <>
      <AppBadge />
      <AppShell banners={<BackupOverdueBanner />}>
        <OfflineGuard>
          <DeliveryProblemsBanner />
          {children}
        </OfflineGuard>
      </AppShell>
    </>
  );
}
