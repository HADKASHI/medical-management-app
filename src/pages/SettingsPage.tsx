import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router';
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
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Loading, Page, Section } from '@/components/Page';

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
    <Page title="Settings">
      <NotificationsSection />
      <DailyAlertTimeSection />
      <LeadTimesSection />
      <WorkCalendarSection />
      <BackupAuthenticator />
      <BackupSection />
      <Section title="Session">
        <div className="grid gap-2">
          <Button variant="outline" disabled={busy} onClick={() => handleSignOut(false)}>
            <LogOut aria-hidden />
            Sign out
          </Button>
          <Button variant="destructive-outline" disabled={busy} onClick={() => handleSignOut(true)}>
            Sign out everywhere
          </Button>
        </div>
        {error && (
          <Alert role="alert" variant="destructive">
            {error}
          </Alert>
        )}
      </Section>
    </Page>
  );
}

function LeadTimesSection() {
  const settings = useSettings();
  const save = useSaveLeadDays();
  const days = settings.data?.authorization_lead_days;

  return (
    <Section title="Authorization lead times">
      <p className="text-sm text-muted-foreground">
        An Authorization enters the Alerts list at the first notice and stays until it is renewed or
        archived.
      </p>
      {settings.isPending && <Loading />}
      {days && (
        <LeadTimesForm
          key={days.join(',')}
          value={days}
          submitting={save.isPending}
          onSubmit={(next) => save.mutate(next)}
        />
      )}
      {save.isSuccess && (
        <Alert role="status" variant="success">
          Lead times saved.
        </Alert>
      )}
      {(settings.error ?? save.error) && (
        <Alert role="alert" variant="destructive">
          {(settings.error ?? save.error)!.message}
        </Alert>
      )}
    </Section>
  );
}

function DailyAlertTimeSection() {
  const settings = useSettings();
  const save = useSaveDailyAlertTime();
  const time = settings.data?.daily_alert_time;

  return (
    <Section title="Daily Alert Time">
      <p className="text-sm text-muted-foreground">
        Low Stock and Authorization Alerts due that day come as one notification at this time
        (Israel time).
      </p>
      {settings.isPending && <Loading />}
      {time && (
        <DailyAlertTimeForm
          key={time}
          value={time}
          submitting={save.isPending}
          onSubmit={(next) => save.mutate(next)}
        />
      )}
      {save.isSuccess && (
        <Alert role="status" variant="success">
          Daily Alert Time saved.
        </Alert>
      )}
      {(settings.error ?? save.error) && (
        <Alert role="alert" variant="destructive">
          {(settings.error ?? save.error)!.message}
        </Alert>
      )}
    </Section>
  );
}

function WorkCalendarSection() {
  const settings = useSettings();
  const save = useSaveWorkCalendarEmail();

  return (
    <Section title="Work calendar">
      <p className="text-sm text-muted-foreground">
        New Appointments with &ldquo;Send to work calendar&rdquo; on are sent to this address as a
        &ldquo;Personal appointment&rdquo; invite, including the Travel Buffers. Leave it empty to
        send none.
      </p>
      {settings.isPending && <Loading />}
      {settings.data && (
        <WorkCalendarForm
          key={settings.data.work_calendar_email ?? ''}
          value={settings.data.work_calendar_email}
          submitting={save.isPending}
          onSubmit={(address) => save.mutate(address)}
        />
      )}
      {save.isSuccess && (
        <Alert role="status" variant="success">
          Work address saved.
        </Alert>
      )}
      {(settings.error ?? save.error) && (
        <Alert role="alert" variant="destructive">
          {(settings.error ?? save.error)!.message}
        </Alert>
      )}
    </Section>
  );
}
