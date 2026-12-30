import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { Section } from '@/components/Page';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { answerQueue } from '@/features/doses/answers';

/**
 * Sign out, here or everywhere. It deletes what is saved on the device, so
 * waiting Dose Answers are sent first, and the owner is asked if any are left.
 */
export function SessionSection({
  onSignOut,
}: {
  onSignOut: (everywhere: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<{ unsent: number; everywhere: boolean } | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setWarning(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-out failed');
    } finally {
      setBusy(false);
    }
  }

  const start = (everywhere: boolean) =>
    run(async () => {
      await answerQueue.flush().catch(() => {});
      const unsent = answerQueue.getSnapshot().waiting.length;
      if (unsent > 0) setWarning({ unsent, everywhere });
      else await onSignOut(everywhere);
    });

  return (
    <Section title="Session">
      <div className="grid gap-2">
        <Button variant="outline" disabled={busy} onClick={() => void start(false)}>
          <LogOut aria-hidden />
          Sign out
        </Button>
        <Button variant="destructive-outline" disabled={busy} onClick={() => void start(true)}>
          Sign out everywhere
        </Button>
      </div>
      {warning && (
        <Alert role="alert" variant="warning" className="flex-col">
          <p>
            {warning.unsent === 1
              ? '1 unsent Dose will be lost.'
              : `${warning.unsent} unsent Doses will be lost.`}
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void run(() => onSignOut(warning.everywhere))}>
              Sign out anyway
            </Button>
            <Button size="sm" variant="outline" onClick={() => setWarning(null)}>
              Cancel
            </Button>
          </div>
        </Alert>
      )}
      {error && (
        <Alert role="alert" variant="destructive">
          {error}
        </Alert>
      )}
    </Section>
  );
}
