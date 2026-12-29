import type { RunOut } from './runOutDate';
import type { StockItem, StockItemKind } from './stockItems';
import type { RunOutFor } from './useRunOutDates';

/** What the row and the search both show an item as: its name and strength. */
export function stockItemTitle(item: Pick<StockItem, 'name' | 'strength'>): string {
  return item.strength ? `${item.name} ${item.strength}` : item.name;
}

/** At or below its Low-Stock Threshold, by the same rule as the Low Stock Alert. */
export function isLowStock(item: StockItem): boolean {
  return !item.archived_at && item.quantity <= item.low_stock_threshold;
}

/** What the owner narrows the list by. An item must meet all three to show. */
export type StockFilter = { search: string; kind: StockItemKind | 'all'; lowOnly: boolean };

export const NO_FILTER: StockFilter = { search: '', kind: 'all', lowOnly: false };

export function matchesFilter(item: StockItem, { search, kind, lowOnly }: StockFilter): boolean {
  return (
    (kind === 'all' || item.kind === kind) &&
    (!lowOnly || isLowStock(item)) &&
    matchesSearch(item, search)
  );
}

/** Whether every word of the search is somewhere in the item's title, ignoring case. */
function matchesSearch(item: StockItem, search: string): boolean {
  const title = stockItemTitle(item).toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => title.includes(word));
}

export type StockSort = 'name' | 'run-out';

/**
 * The items in the chosen order. They come in by name, and the sort is stable,
 * so ties stay by name, as does the whole list while Run-Out Dates are unknown.
 */
export function sortStockItems(
  items: StockItem[],
  sort: StockSort,
  runOut: RunOutFor,
): StockItem[] {
  if (sort === 'name') return items;
  return items
    .map((item) => ({ item, rank: runOutRank(runOut(item)) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

/** Out now, then by days left, then more than a year, then no estimate. */
function runOutRank(runOut: RunOut | undefined): number {
  switch (runOut?.kind) {
    case 'out-now':
      return -1;
    case 'date':
      return runOut.daysLeft;
    case 'beyond-a-year':
      return Number.MAX_SAFE_INTEGER - 1;
    default:
      return Number.MAX_SAFE_INTEGER;
  }
}
