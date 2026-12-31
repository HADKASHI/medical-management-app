import { HeartPulse } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { currentAuthStep, getSupabase, sessionHasEnded, type AuthStep } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Page } from '@/components/Page';
import { Card } from '@/components/ui/card';

/**
 * Email + password, then a TOTP code. With no verified factor yet, the second
 * step enrols one (scan the QR code or type the secret into an authenticator).
 */
export function SignInPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<AuthStep | 'loading'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    currentAuthStep().then((next) => {
      if (!active) return;
      // A saved session that can't be renewed offline is still signed in.
      if (next === 'done' || next === 'unreachable') navigate('/', { replace: true });
      else setStep(next);
    });
    return () => {
      active = false;
    };
  }, [navigate]);

  async function advance() {
    const next = await currentAuthStep();
    if (next === 'done') navigate('/', { replace: true });
    else setStep(next);
  }

  const run = useCallback(
    async (action: () => Promise<void>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
      } catch (e) {
        // The steps after the password need its session: without one, start over.
        if (step !== 'password' && (await sessionHasEnded(e))) {
          setStep('password');
          setError('Your session has ended. Sign in again.');
        } else {
          setError(e instanceof Error ? e.message : 'Something went wrong');
        }
      } finally {
        setBusy(false);
      }
    },
    [step],
  );

  return (
    <div className="min-h-dvh px-[env(safe-area-inset-left)] pt-[max(3rem,env(safe-area-inset-top))] pb-[env(safe-area-inset-bottom)]">
      <Page className="max-w-sm">
        <div className="flex animate-rise items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-linear-to-br from-primary-from to-primary-to text-primary-foreground shadow-lg shadow-primary/30">
            <HeartPulse className="size-7" aria-hidden />
          </span>
          <span className="text-sm font-semibold text-muted-foreground">Medical Management</span>
        </div>
        <h1 className="animate-rise text-title font-bold tracking-tight">Sign in</h1>
        <Card className="animate-rise space-y-4 p-4">
          {step === 'password' && (
            <PasswordStep
              busy={busy}
              onSubmit={(email, password) => run(() => signIn(email, password).then(advance))}
            />
          )}
          {step === 'totp' && (
            <TotpStep busy={busy} onSubmit={(code) => run(() => verifyTotp(code).then(advance))} />
          )}
          {step === 'enrol' && <EnrolStep busy={busy} run={run} onEnrolled={advance} />}
          {error && (
            <Alert role="alert" variant="destructive">
              {error}
            </Alert>
          )}
        </Card>
      </Page>
    </div>
  );
}

async function signIn(email: string, password: string) {
  const { error } = await getSupabase().auth.signInWithPassword({ email, password });
  if (error) throw error;
}

async function verifyTotp(code: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  if (data.totp.length === 0) throw new Error('No authenticator is set up');
  // The code may come from the main or the backup authenticator.
  let lastError: Error | null = null;
  for (const factor of data.totp) {
    const result = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (!result.error) return;
    lastError = result.error;
  }
  throw lastError;
}

function PasswordStep({
  busy,
  onSubmit,
}: {
  busy: boolean;
  onSubmit: (email: string, password: string) => void;
}) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    onSubmit(String(form.get('email')), String(form.get('password')));
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <Label>
        Email
        <Input name="email" type="email" autoComplete="username" required />
      </Label>
      <Label>
        Password
        <Input name="password" type="password" autoComplete="current-password" required />
      </Label>
      <Button type="submit" className="w-full" disabled={busy}>
        Sign in
      </Button>
    </form>
  );
}

function CodeField() {
  return (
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
  );
}

function TotpStep({ busy, onSubmit }: { busy: boolean; onSubmit: (code: string) => void }) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    onSubmit(String(new FormData(e.currentTarget).get('code')));
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <p className="text-muted-foreground">Enter the code from your authenticator.</p>
      <CodeField />
      <Button type="submit" className="w-full" disabled={busy}>
        Verify
      </Button>
    </form>
  );
}

interface Enrolment {
  factorId: string;
  qrCode: string;
  secret: string;
}

function EnrolStep({
  busy,
  run,
  onEnrolled,
}: {
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  onEnrolled: () => Promise<void>;
}) {
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const started = useRef(false);

  useEffect(() => {
    // Enrol once per visit, even when StrictMode runs effects twice.
    if (started.current) return;
    started.current = true;
    void run(async () => {
      const supabase = getSupabase();
      // Drop factors left unverified by an earlier, abandoned enrolment.
      const { data: factors } = await supabase.auth.mfa.listFactors();
      for (const factor of factors?.all ?? []) {
        if (factor.status === 'unverified')
          await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
      if (error) throw error;
      setEnrolment({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
    });
  }, [run]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!enrolment) return;
    const code = String(new FormData(e.currentTarget).get('code'));
    void run(async () => {
      const { error } = await getSupabase().auth.mfa.challengeAndVerify({
        factorId: enrolment.factorId,
        code,
      });
      if (error) throw error;
      await onEnrolled();
    });
  }

  if (!enrolment) return <p>Setting up your authenticator…</p>;
  return (
    <form onSubmit={submit} className="space-y-3">
      <p>
        Scan this code with your authenticator, or enter the key below, then type the code it shows.
      </p>
      <img
        src={enrolment.qrCode}
        alt="Authenticator QR code"
        className="h-48 w-48 rounded-xl bg-white p-2"
      />
      <p className="rounded-lg bg-muted px-3 py-2 font-mono text-sm break-all">
        {enrolment.secret}
      </p>
      <CodeField />
      <Button type="submit" className="w-full" disabled={busy}>
        Verify
      </Button>
    </form>
  );
}
