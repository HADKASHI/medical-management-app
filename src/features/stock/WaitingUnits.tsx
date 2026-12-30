import { useAnswers } from '@/features/doses/answers';
import type { StockItem } from './stockItems';

/** Units taken on this device that the server hasn't subtracted yet. */
export function WaitingUnits({ item }: { item: Pick<StockItem, 'id' | 'unit'> }) {
  const { unsent } = useAnswers();
  const units = unsent
    .filter((answer) => answer.stockItemId === item.id && answer.status === 'taken')
    .reduce((sum, answer) => sum + answer.amount, 0);
  if (units === 0) return null;
  return (
    <span className="block text-sm text-muted-foreground">
      {units} {item.unit} waiting to be subtracted
    </span>
  );
}
