import type { FormEvent } from 'react';
import {
  useStartBackupEnrolment,
  useVerifiedFactorCount,
  useVerifyBackupEnrolment,
} from './authenticators';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loading, Section } from '@/components/Page';

/**
 * The second, backup TOTP factor, saved offline. Sign-in accepts a code from
 * either factor. If both are lost, the project admin removes them in the
 * Supabase dashboard.
 */
export function BackupAuthenticator() {
  const factors = useVerifiedFactorCount();
  const start = useStartBackupEnrolment();
  const verify = useVerifyBackupEnrolment();
  const enrolment = start.data;
  const error = factors.error ?? start.error ?? verify.error;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!enrolment) return;
    const code = String(new FormData(e.currentTarget).get('code'));
    verify.mutate({ factorId: enrolment.factorId, code });
  }

  let body;
  if (factors.isPending) body = <Loading />;
  else if ((factors.data ?? 0) >= 2) body = <p>Main and backup authenticators are set up.</p>;
  else if (!enrolment)
    body = (
      <>
        <p>Add a backup authenticator and keep it offline, in case the main one is lost.</p>
        <Button variant="outline" disabled={start.isPending} onClick={() => start.mutate()}>
          Add backup authenticator
        </Button>
      </>
    );
  else
    body = (
      <form onSubmit={submit} className="space-y-3">
        <p>
          Scan this code with the backup authenticator, or enter the key below, then type the code
          it shows.
        </p>
        <img
          src={enrolment.qrCode}
          alt="Backup authenticator QR code"
          className="h-48 w-48 rounded-xl bg-white p-2"
        />
        <p className="rounded-lg bg-muted px-3 py-2 font-mono text-sm break-all">
          {enrolment.secret}
        </p>
        <Label>
          Authentication code
          <Input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            required
          />
        </Label>
        <Button type="submit" className="w-full" disabled={verify.isPending}>
          Verify backup
        </Button>
      </form>
    );

  return (
    <Section title="Authenticators">
      {body}
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
    </Section>
  );
}
