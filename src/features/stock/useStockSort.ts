import { useState } from 'react';
import type { StockSort } from './stockListView';

const STORAGE_KEY = 'stock-sort';

/**
 * The stock list's sort, remembered on this device. Where the browser blocks
 * storage, the choice still works until the owner leaves the page.
 */
export function useStockSort(): [StockSort, (sort: StockSort) => void] {
  const [sort, setSort] = useState<StockSort>(storedSort);
  return [
    sort,
    (next) => {
      setSort(next);
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Not remembered.
      }
    },
  ];
}

function storedSort(): StockSort {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'run-out' ? 'run-out' : 'name';
  } catch {
    return 'name';
  }
}
