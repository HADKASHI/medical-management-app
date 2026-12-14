import { Package, Pill, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { useDoseScheduleVersions } from '@/features/doses/doseSchedules';
import { runOutDate, type RunOut } from '@/features/stock/runOutDate';
import { useStockItems, type StockItem } from '@/features/stock/stockItems';
import { useNow } from '@/lib/useNow';
import { Alert } from '@/components/ui/alert';
import { EmptyState, Loading, Page } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  addButtonClass,
  groupTitleClass,
  listClass,
  RowChevron,
  RowIcon,
  RowLink,
  rowClass,
} from '@/components/ui/list';

export function StockPage() {
  const { data, isPending, error } = useStockItems();
  const active = data?.filter((item) => !item.archived_at) ?? [];
  const archived = data?.filter((item) => item.archived_at) ?? [];
  const { runOut, error: runOutError } = useRunOutDates();

  return (
    <Page
      title="Stock"
      action={
        <Button asChild className={addButtonClass}>
          <Link to="/stock/new">
            <Plus aria-hidden />
            Add<span className="sr-only"> Stock Item</span>
          </Link>
        </Button>
      }
    >
      {isPending && <Loading />}
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
      {data && active.length === 0 && (
        <EmptyState icon={<Package aria-hidden />}>No Stock Items yet.</EmptyState>
      )}
      {runOutError && (
        <Alert role="alert" variant="destructive">
          Could not load Run-Out Dates: {runOutError.message}
        </Alert>
      )}
      <StockList label="Active" items={active} runOut={runOut} />
      {archived.length > 0 && (
        <section className="space-y-2">
          <h2 className={groupTitleClass}>Archived</h2>
          <StockList label="Archived" items={archived} runOut={runOut} />
        </section>
      )}
    </Page>
  );
}

type RunOutFor = (item: StockItem) => RunOut | undefined;

/**
 * Each item's Run-Out Date, against one clock for the whole page. `runOut`
 * gives undefined while the Dose Schedules load or if loading them failed.
 */
function useRunOutDates(): { runOut: RunOutFor; error: Error | null } {
  const { data: schedules, error } = useDoseScheduleVersions();
  const now = useNow();
  return {
    runOut: (item) => schedules && runOutDate(item, schedules.get(item.id) ?? [], now),
    error,
  };
}

function StockList({
  label,
  items,
  runOut,
}: {
  label: string;
  items: StockItem[];
  runOut: RunOutFor;
}) {
  return (
    <ul aria-label={label} className={listClass}>
      {items.map((item) => (
        <StockRow key={item.id} item={item} runOut={runOut(item)} />
      ))}
    </ul>
  );
}

function StockRow({ item, runOut }: { item: StockItem; runOut?: RunOut }) {
  const title = item.strength ? `${item.name} ${item.strength}` : item.name;
  const negative = item.quantity < 0;
  const low = !negative && !item.archived_at && item.quantity <= item.low_stock_threshold;
  return (
    <li aria-label={title} className={rowClass}>
      <RowIcon
        className={
          negative
            ? 'bg-destructive-soft text-destructive-soft-foreground'
            : low
              ? 'bg-warning-soft text-warning-soft-foreground'
              : undefined
        }
      >
        {item.kind === 'medication' ? <Pill aria-hidden /> : <Package aria-hidden />}
      </RowIcon>
      <span className="min-w-0 flex-1">
        <RowLink to={`/stock/${item.id}`} className="block truncate">
          {title}
        </RowLink>
        {negative && (
          <span className="block text-sm text-destructive">Negative: do a Stock Count</span>
        )}
        {low && (
          <Badge variant="warning" className="mt-0.5">
            Low Stock
          </Badge>
        )}
        {runOut?.label && (
          <span
            data-red={runOut.red}
            className={`block text-sm ${runOut.red ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}
          >
            {runOut.label}
          </span>
        )}
      </span>
      <span
        className={
          negative
            ? 'font-semibold text-destructive tabular-nums'
            : 'text-muted-foreground tabular-nums'
        }
      >
        {item.quantity} {item.unit}
      </span>
      <RowChevron />
    </li>
  );
}
