import { useState, type FormEvent } from 'react';
import { todayInApp } from '@/lib/time';
import { useAuthorizations } from '@/features/authorizations/authorizations';
import { authorizationTitle } from '@/features/authorizations/labels';
import { RestockForm } from './RestockForm';
import { RunOutLabel } from './RunOutLabel';
import { useRecordRestock, useRecordStockCount } from './stockChanges';
import type { StockItem } from './stockItems';
import { useRunOutDates } from './useRunOutDates';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Section } from '@/components/Page';

/** A Stock Item's quantity, and the two ways the owner changes it: Restock and Stock Count. */
export function StockChangesSection({ item }: { item: StockItem }) {
  const restock = useRecordRestock(item.id);
  const count = useRecordStockCount(item.id);
  const authorizations = useAuthorizations();
  const { runOut, error: runOutError } = useRunOutDates();
  // Current Authorizations for this Stock Item, or for no Stock Item.
  const fillableUnder = (authorizations.data ?? [])
    .filter((a) => !a.archived_at && !a.renewed)
    .filter((a) => a.stock_item_id === item.id || a.stock_item_id === null)
    .map((a) => ({ id: a.id, label: `${authorizationTitle(a)}: ${a.covers}` }));
  const [counted, setCounted] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const error = restock.error ?? count.error;
  const negative = item.quantity < 0;

  function handleCount(event: FormEvent) {
    event.preventDefault();
    setDone(null);
    count.mutate(Number(counted), {
      onSuccess: () => {
        setCounted('');
        setDone('Stock Count saved.');
      },
    });
  }

  return (
    <Section title="Stock">
      <p>
        In stock:{' '}
        <span className={negative ? 'font-semibold text-destructive' : undefined}>
          {item.quantity} {item.unit}
        </span>
        {negative && (
          <span className="block text-sm text-destructive">Negative: do a Stock Count</span>
        )}
        <RunOutLabel runOut={runOut(item)} />
      </p>
      {runOutError && item.kind === 'medication' && (
        <Alert role="alert" variant="destructive">
          Could not load Run-Out Dates: {runOutError.message}
        </Alert>
      )}

      <h3 className="border-t pt-4 font-semibold">Restock</h3>
      <RestockForm
        packSize={item.pack_size}
        unit={item.unit}
        today={todayInApp()}
        authorizations={fillableUnder}
        submitting={restock.isPending}
        onSubmit={(input) => {
          setDone(null);
          restock.mutate(input, { onSuccess: () => setDone('Restock saved.') });
        }}
      />

      <h3 className="border-t pt-4 font-semibold">Stock Count</h3>
      <form onSubmit={handleCount} className="space-y-3">
        <Label>
          Counted ({item.unit})
          <Input
            type="number"
            step="any"
            min="0"
            required
            value={counted}
            onChange={(e) => setCounted(e.target.value)}
          />
        </Label>
        <Button type="submit" className="w-full" disabled={count.isPending}>
          Save Stock Count
        </Button>
      </form>

      {done && (
        <Alert role="status" variant="success">
          {done}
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
