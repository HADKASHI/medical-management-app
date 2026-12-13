import { useState, type FormEvent } from 'react';
import { DoseScheduleForm } from './DoseScheduleForm';
import { useCurrentDoseSchedule, useSaveDoseSchedule } from './doseSchedules';
import { useLogAsNeededDose } from './dueDoses';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loading, Section } from '@/components/Page';

/** A medication's current Dose Schedule; saving starts a new version. */
export function DoseScheduleSection({ stockItemId }: { stockItemId: string }) {
  const schedule = useCurrentDoseSchedule(stockItemId);
  const save = useSaveDoseSchedule();
  const [saved, setSaved] = useState(false);
  const error = schedule.error ?? save.error;

  return (
    <Section title="Dose Schedule">
      {schedule.isPending ? (
        <Loading />
      ) : (
        <DoseScheduleForm
          initial={schedule.data}
          submitting={save.isPending}
          onSubmit={(input) => {
            setSaved(false);
            save.mutate({ stockItemId, input }, { onSuccess: () => setSaved(true) });
          }}
        />
      )}
      {schedule.data?.pattern === 'as_needed' && <LogDoseForm stockItemId={stockItemId} />}
      {saved && (
        <Alert role="status" variant="success">
          Schedule saved.
        </Alert>
      )}
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
    </Section>
  );
}

/** As Needed medications: log a Dose when it is taken (created as taken, now). */
function LogDoseForm({ stockItemId }: { stockItemId: string }) {
  const log = useLogAsNeededDose(stockItemId);
  const [amount, setAmount] = useState('1');
  const [logged, setLogged] = useState(false);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLogged(false);
    log.mutate(Number(amount), { onSuccess: () => setLogged(true) });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <h3 className="border-t pt-4 font-semibold">Log a dose</h3>
      <Label>
        Amount taken
        <Input
          type="number"
          step="any"
          min="0"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </Label>
      <Button type="submit" className="w-full" disabled={log.isPending}>
        Log a dose
      </Button>
      {logged && (
        <Alert role="status" variant="success">
          Dose logged.
        </Alert>
      )}
      {log.error && (
        <Alert role="alert" variant="destructive">
          {log.error.message}
        </Alert>
      )}
    </form>
  );
}
