import { Package, Pill, Plus, SearchX } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { RunOut } from '@/features/stock/runOutDate';
import { RunOutLabel } from '@/features/stock/RunOutLabel';
import { useStockItems, type StockItem } from '@/features/stock/stockItems';
import {
  isLowStock,
  matchesFilter,
  NO_FILTER,
  sortStockItems,
  stockItemTitle,
} from '@/features/stock/stockListView';
import { StockListControls } from '@/features/stock/StockListControls';
import { WaitingUnits } from '@/features/stock/WaitingUnits';
import { useStockSort } from '@/features/stock/useStockSort';
import { useRunOutDates, type RunOutFor } from '@/features/stock/useRunOutDates';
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
  const [filter, setFilter] = useState(NO_FILTER);
  const [sort, setSort] = useStockSort();
  const matching = data?.filter((item) => matchesFilter(item, filter)) ?? [];
  const nothingMatches = data !== undefined && data.length > 0 && matching.length === 0;
  const archived = matching.filter((item) => item.archived_at);
  const { runOut, error: runOutError } = useRunOutDates();
  const active = sortStockItems(
    matching.filter((item) => !item.archived_at),
    sort,
    runOut,
  );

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
      {data && data.length > 0 && (
        <StockListControls
          filter={filter}
          onFilterChange={setFilter}
          sort={sort}
          onSortChange={setSort}
        />
      )}
      {data?.every((item) => item.archived_at) && !nothingMatches && (
        <EmptyState icon={<Package aria-hidden />}>No Stock Items yet.</EmptyState>
      )}
      {nothingMatches && (
        <>
          <EmptyState icon={<SearchX aria-hidden />}>No Stock Items match.</EmptyState>
          <Button variant="outline" className="w-full" onClick={() => setFilter(NO_FILTER)}>
            Clear
          </Button>
        </>
      )}
      {runOutError && (
        <Alert role="alert" variant="destructive">
          Could not load Run-Out Dates: {runOutError.message}
        </Alert>
      )}
      {active.length > 0 && <StockList label="Active" items={active} runOut={runOut} />}
      {archived.length > 0 && (
        <section className="space-y-2">
          <h2 className={groupTitleClass}>Archived</h2>
          <StockList label="Archived" items={archived} runOut={runOut} />
        </section>
      )}
    </Page>
  );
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
  const title = stockItemTitle(item);
  const negative = item.quantity < 0;
  const low = !negative && isLowStock(item);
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
        <WaitingUnits item={item} />
        <RunOutLabel runOut={runOut} />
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
