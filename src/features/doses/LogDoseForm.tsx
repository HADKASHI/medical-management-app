import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { StockItem } from '@/features/stock/stockItems';
import { logAsNeededDose, useAnswers } from './answers';
import { answerTime } from './answerText';
import { useRecentAsNeededDoses } from './dueDoses';

/** Logging again this soon may be a second tap for the same Dose. */
const REPEAT_MS = 5 * 60_000;

/**
 * As Needed Stock Items: log a Dose when it is taken (created as taken, now).
 * Works offline. Two real Doses can look like a double tap, so a quick repeat
 * is asked about rather than dropped.
 */
export function LogDoseForm({
  item,
}: {
  item: Pick<StockItem, 'id' | 'name' | 'strength' | 'unit'>;
}) {
  const { data: recent } = useRecentAsNeededDoses();
  const { waiting } = useAnswers();
  const [amount, setAmount] = useState('1');
  const [saving, setSaving] = useState(false);
  const [logged, setLogged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repeatOf, setRepeatOf] = useState<{ taken_at: string; amount: number } | null>(null);

  function lastDose() {
    const unsent = waiting
      .filter((answer) => answer.stockItemId === item.id && answer.dose === null)
      .map((answer) => ({ taken_at: answer.tappedAt, amount: answer.amount }));
    return [...(recent?.get(item.id) ?? []), ...unsent]
      .filter((dose) => Date.now() - Date.parse(dose.taken_at) < REPEAT_MS)
      .sort((a, b) => Date.parse(b.taken_at) - Date.parse(a.taken_at))[0];
  }

  async function log() {
    setRepeatOf(null);
    setSaving(true);
    try {
      await logAsNeededDose(item, Number(amount));
      setLogged(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The Dose could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLogged(false);
    setError(null);
    const last = lastDose();
    if (last) setRepeatOf(last);
    else void log();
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
      <Button type="submit" className="w-full" disabled={saving || repeatOf !== null}>
        Log a dose
      </Button>
      {repeatOf && (
        <Alert role="alert" variant="warning" className="flex-col">
          <p>
            You logged {repeatOf.amount} {item.unit} at {answerTime(repeatOf.taken_at, new Date())}.
            Log another?
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void log()}>
              Yes, log another
            </Button>
            <Button size="sm" variant="outline" onClick={() => setRepeatOf(null)}>
              No
            </Button>
          </div>
        </Alert>
      )}
      {logged && (
        <Alert role="status" variant="success">
          Dose logged.
        </Alert>
      )}
      {error && (
        <Alert role="alert" variant="destructive">
          {error}
        </Alert>
      )}
    </form>
  );
}
