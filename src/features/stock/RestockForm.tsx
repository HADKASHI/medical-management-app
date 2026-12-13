import { useState, type FormEvent } from 'react';
import type { RestockInput } from './stockChanges';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * Record a Restock in Units or in packs. Packs need the Stock Item's Pack
 * Size; the form shows the Units they come to, and the database converts them
 * the same way when it records the Restock. It can be filed under one of the
 * offered Authorizations.
 */
export function RestockForm({
  packSize,
  unit,
  today,
  authorizations = [],
  submitting = false,
  onSubmit,
}: {
  packSize: number | null;
  unit: string;
  /** Today's date (YYYY-MM-DD), the default Restock date. */
  today: string;
  /** The Authorizations this Restock may be filled under. */
  authorizations?: { id: string; label: string }[];
  submitting?: boolean;
  onSubmit: (input: RestockInput) => void;
}) {
  const [inPacks, setInPacks] = useState(false);
  const [amount, setAmount] = useState('');
  const [restockedOn, setRestockedOn] = useState(today);
  const [note, setNote] = useState('');
  const [authorizationId, setAuthorizationId] = useState('');
  const packsAllowed = packSize != null;
  const usePacks = inPacks && packsAllowed;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const value = Number(amount);
    onSubmit({
      ...(usePacks ? { packs: value } : { quantity: value }),
      restocked_on: restockedOn,
      note: note.trim() || null,
      ...(authorizationId ? { authorization_id: authorizationId } : {}),
    });
    setAmount('');
    setNote('');
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="sr-only">Enter in</legend>
        <label className="flex h-11 items-center gap-2 rounded-xl border border-input bg-card px-3 text-base has-checked:border-primary has-checked:bg-accent has-checked:text-accent-foreground has-disabled:opacity-50 [&_input]:size-4">
          <input
            type="radio"
            name="restock-in"
            checked={!usePacks}
            onChange={() => setInPacks(false)}
          />{' '}
          Units
        </label>
        <label className="flex h-11 items-center gap-2 rounded-xl border border-input bg-card px-3 text-base has-checked:border-primary has-checked:bg-accent has-checked:text-accent-foreground has-disabled:opacity-50 [&_input]:size-4">
          <input
            type="radio"
            name="restock-in"
            disabled={!packsAllowed}
            checked={usePacks}
            onChange={() => setInPacks(true)}
          />{' '}
          Packs
        </label>
      </fieldset>
      {!packsAllowed && (
        <p className="text-sm text-muted-foreground">Set a Pack Size to restock in packs.</p>
      )}
      <Label>
        {usePacks ? 'Number of packs' : `Units (${unit})`}
        <Input
          type="number"
          step="any"
          min="0"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </Label>
      {usePacks && amount !== '' && (
        <p>
          = {Number(amount) * packSize!} {unit}
        </p>
      )}
      <Label>
        Date
        <Input
          type="date"
          required
          value={restockedOn}
          onChange={(e) => setRestockedOn(e.target.value)}
        />
      </Label>
      <Label>
        Note
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Label>
      {authorizations.length > 0 && (
        <Label>
          Authorization
          <NativeSelect
            value={authorizationId}
            onChange={(e) => setAuthorizationId(e.target.value)}
          >
            <option value="">None</option>
            {authorizations.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </NativeSelect>
        </Label>
      )}
      <Button type="submit" className="w-full" disabled={submitting}>
        Restock
      </Button>
    </form>
  );
}
