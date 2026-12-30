import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { answerQueue } from '@/features/doses/answers';
import { useRecordStockCount } from './stockChanges';
import type { StockItem } from './stockItems';

/**
 * Sets the quantity to what was counted. Doses taken before a count are taken
 * to be in it, so waiting ones are sent first; if that fails, the owner is
 * warned that they won't be subtracted.
 */
export function StockCountForm({
  item,
  onSaved,
}: {
  item: Pick<StockItem, 'id' | 'name' | 'unit'>;
  onSaved: () => void;
}) {
  const count = useRecordStockCount(item.id);
  const [counted, setCounted] = useState('');
  const [sending, setSending] = useState(false);
  const [unsent, setUnsent] = useState(0);

  function save() {
    setUnsent(0);
    count.mutate(Number(counted), {
      onSuccess: () => {
        setCounted('');
        onSaved();
      },
    });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    await answerQueue.flush().catch(() => {});
    setSending(false);
    const left = answerQueue
      .getSnapshot()
      .waiting.filter((answer) => answer.stockItemId === item.id && answer.status === 'taken');
    if (left.length > 0) setUnsent(left.length);
    else save();
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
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
      <Button type="submit" className="w-full" disabled={count.isPending || sending || unsent > 0}>
        Save Stock Count
      </Button>
      {unsent > 0 && (
        <Alert role="alert" variant="warning" className="flex-col">
          <p>
            {unsent === 1 ? '1 Dose' : `${unsent} Doses`} of {item.name}{' '}
            {unsent === 1 ? 'hasn’t' : 'haven’t'} been sent. This count will replace the stock
            number, and {unsent === 1 ? 'it' : 'they'} won’t be subtracted from it.
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={save}>
              Save anyway
            </Button>
            <Button size="sm" variant="outline" onClick={() => setUnsent(0)}>
              Cancel
            </Button>
          </div>
        </Alert>
      )}
      {count.error && (
        <Alert role="alert" variant="destructive">
          {count.error.message}
        </Alert>
      )}
    </form>
  );
}
