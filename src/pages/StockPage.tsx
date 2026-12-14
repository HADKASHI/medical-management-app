import { Link } from 'react-router';
import { useDoseScheduleVersions } from '@/features/doses/doseSchedules';
import { runOutDate, type RunOut } from '@/features/stock/runOutDate';
import { useStockItems, type StockItem } from '@/features/stock/stockItems';
import { useNow } from '@/lib/useNow';

export function StockPage() {
  const { data, isPending, error } = useStockItems();
  const active = data?.filter((item) => !item.archived_at) ?? [];
  const archived = data?.filter((item) => item.archived_at) ?? [];
  const { runOut, error: runOutError } = useRunOutDates();

  return (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Stock</h1>
      <Link to="/stock/new" className="underline">
        Add Stock Item
      </Link>
      {isPending && <p>Loading…</p>}
      {error && (
        <p role="alert" className="text-red-700">
          {error.message}
        </p>
      )}
      {runOutError && (
        <p role="alert" className="text-red-700">
          Could not load Run-Out Dates: {runOutError.message}
        </p>
      )}
      <StockList label="Active" items={active} runOut={runOut} />
      {archived.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Archived</h2>
          <StockList label="Archived" items={archived} runOut={runOut} />
        </section>
      )}
      <Link to="/" className="underline">
        Home
      </Link>
    </main>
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
    <ul aria-label={label} className="divide-y divide-gray-200">
      {items.map((item) => (
        <StockRow key={item.id} item={item} runOut={runOut(item)} />
      ))}
    </ul>
  );
}

function StockRow({ item, runOut }: { item: StockItem; runOut?: RunOut }) {
  const title = item.strength ? `${item.name} ${item.strength}` : item.name;
  const negative = item.quantity < 0;
  return (
    <li aria-label={title} className="flex items-center justify-between gap-2 py-2">
      <Link to={`/stock/${item.id}`} className="underline">
        {title}
      </Link>
      <span className="text-right">
        <span className={negative ? 'font-semibold text-red-700' : undefined}>
          {item.quantity} {item.unit}
        </span>
        {negative && <span className="block text-sm text-red-700">Negative: do a Stock Count</span>}
        {runOut?.label && (
          <span
            data-red={runOut.red}
            className={`block text-sm ${runOut.red ? 'font-semibold text-red-700' : 'text-gray-600'}`}
          >
            {runOut.label}
          </span>
        )}
      </span>
    </li>
  );
}
