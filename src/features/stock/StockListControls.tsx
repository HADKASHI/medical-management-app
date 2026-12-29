import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { StockFilter, StockSort } from './stockListView';

const KINDS: { value: StockFilter['kind']; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'medication', label: 'Medications' },
  { value: 'supply', label: 'Supplies' },
];

/** Search and sort, with the Kind and Low Stock filters under them. */
export function StockListControls({
  filter,
  onFilterChange,
  sort,
  onSortChange,
}: {
  filter: StockFilter;
  onFilterChange: (filter: StockFilter) => void;
  sort: StockSort;
  onSortChange: (sort: StockSort) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Label>
          Search
          <Input
            type="search"
            value={filter.search}
            onChange={(event) => onFilterChange({ ...filter, search: event.target.value })}
          />
        </Label>
        <Label>
          Sort by
          <NativeSelect
            value={sort}
            onChange={(event) => onSortChange(event.target.value as StockSort)}
          >
            <option value="name">Name</option>
            <option value="run-out">Run-Out Date</option>
          </NativeSelect>
        </Label>
      </div>
      <div className="flex items-center gap-2">
        <div
          role="group"
          aria-label="Kind"
          className="flex min-w-0 flex-1 gap-1 rounded-xl bg-secondary p-1"
        >
          {KINDS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter.kind === value}
              className={`h-9 flex-auto rounded-lg px-1 text-sm font-medium transition-colors ${filter.kind === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}`}
              onClick={() => onFilterChange({ ...filter, kind: value })}
            >
              {label}
            </button>
          ))}
        </div>
        <Button
          variant={filter.lowOnly ? 'default' : 'outline'}
          className="px-3 text-sm"
          aria-pressed={filter.lowOnly}
          onClick={() => onFilterChange({ ...filter, lowOnly: !filter.lowOnly })}
        >
          Low Stock
        </Button>
      </div>
    </div>
  );
}
