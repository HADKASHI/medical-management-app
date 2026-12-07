import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { BackupSection } from '@/features/backups/BackupSection';
import { NotificationsSection } from '@/features/push/NotificationsSection';
import { browserPushCleanup } from '@/features/push/pushQueries';
import { BackupAuthenticator } from '@/features/settings/BackupAuthenticator';
import { DailyAlertTimeForm } from '@/features/settings/DailyAlertTimeForm';
import { LeadTimesForm } from '@/features/settings/LeadTimesForm';
import {
  useSaveDailyAlertTime,
  useSaveLeadDays,
  useSaveWorkCalendarEmail,
  useSettings,
} from '@/features/settings/settings';
import { WorkCalendarForm } from '@/features/settings/WorkCalendarForm';
import { queryCachePersister, queryClient } from '@/lib/queryClient';
import { signOut } from '@/lib/session';
import { getSupabase } from '@/lib/supabase';

const buttonClass = 'block rounded border border-gray-300 px-4 py-2 disabled:opacity-50';

export function SettingsPage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut(everywhere: boolean) {
    setBusy(true);
    setError(null);
    try {
      await signOut(
        {
          auth: getSupabase().auth,
          queryClient,
          persister: queryCachePersister,
          push: browserPushCleanup,
        },
        { everywhere },
      );
      navigate('/sign-in', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-out failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <NotificationsSection />
      <DailyAlertTimeSection />
      <LeadTimesSection />
      <WorkCalendarSection />
      <BackupAuthenticator />
      <BackupSection />
      <h2 className="text-lg font-semibold">Session</h2>
      <button
        type="button"
        disabled={busy}
        className={buttonClass}
        onClick={() => handleSignOut(false)}
      >
        Sign out
      </button>
      <button
        type="button"
        disabled={busy}
        className={buttonClass}
        onClick={() => handleSignOut(true)}
      >
        Sign out everywhere
      </button>
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
      <Link to="/" className="underline">
        Home
      </Link>
    </main>
  );
}

function LeadTimesSection() {
  const settings = useSettings();
  const save = useSaveLeadDays();
  const days = settings.data?.authorization_lead_days;

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Authorization lead times</h2>
      <p className="text-sm text-gray-600">
        An Authorization enters the Alerts list at the first notice and stays until it is renewed or
        archived.
      </p>
      {settings.isPending && <p>Loading…</p>}
      {days && (
        <LeadTimesForm
          key={days.join(',')}
          value={days}
          submitting={save.isPending}
          onSubmit={(next) => save.mutate(next)}
        />
      )}
      {save.isSuccess && <p role="status">Lead times saved.</p>}
      {(settings.error ?? save.error) && (
        <p role="alert" className="text-red-700">
          {(settings.error ?? save.error)!.message}
        </p>
      )}
    </section>
  );
}

function DailyAlertTimeSection() {
  const settings = useSettings();
  const save = useSaveDailyAlertTime();
  const time = settings.data?.daily_alert_time;

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Daily Alert Time</h2>
      <p className="text-sm text-gray-600">
        Low Stock and Authorization Alerts due that day come as one notification at this time
        (Israel time).
      </p>
      {settings.isPending && <p>Loading…</p>}
      {time && (
        <DailyAlertTimeForm
          key={time}
          value={time}
          submitting={save.isPending}
          onSubmit={(next) => save.mutate(next)}
        />
      )}
      {save.isSuccess && <p role="status">Daily Alert Time saved.</p>}
      {(settings.error ?? save.error) && (
        <p role="alert" className="text-red-700">
          {(settings.error ?? save.error)!.message}
        </p>
      )}
    </section>
  );
}

function WorkCalendarSection() {
  const settings = useSettings();
  const save = useSaveWorkCalendarEmail();

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Work calendar</h2>
      <p className="text-sm text-gray-600">
        New Appointments with &ldquo;Send to work calendar&rdquo; on are sent to this address as a
        &ldquo;Personal appointment&rdquo; invite, including the Travel Buffers. Leave it empty to
        send none.
      </p>
      {settings.isPending && <p>Loading…</p>}
      {settings.data && (
        <WorkCalendarForm
          key={settings.data.work_calendar_email ?? ''}
          value={settings.data.work_calendar_email}
          submitting={save.isPending}
          onSubmit={(address) => save.mutate(address)}
        />
      )}
      {save.isSuccess && <p role="status">Work address saved.</p>}
      {(settings.error ?? save.error) && (
        <p role="alert" className="text-red-700">
          {(settings.error ?? save.error)!.message}
        </p>
      )}
    </section>
  );
}
