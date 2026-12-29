import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScheduleVersion } from '@/features/stock/runOutDate';
import type { StockItem } from '@/features/stock/stockItems';
import { StockItemPage } from './StockItemPage';

const items: StockItem[] = [
  stockItem({ id: '1', name: 'Medication A', quantity: 0.5 }),
  stockItem({ id: '2', name: 'Medication B', quantity: 22 }),
  stockItem({ id: '3', name: 'Supply A', kind: 'supply', unit: 'strip' }),
  stockItem({ id: '4', name: 'Medication C', archived_at: '2027-01-10T07:00:00Z' }),
];

const oncePerMorning: ScheduleVersion = {
  pattern: 'daily',
  weekdays: null,
  interval_days: null,
  effective_from: '2027-01-01',
  effective_to: null,
  created_at: '2027-01-01T06:00:00Z',
  dose_times: [{ time_of_day: '08:00:00', amount: 1 }],
};

const schedules = new Map(items.map((item) => [item.id, [oncePerMorning]]));

let scheduleQuery: { data?: typeof schedules; error: Error | null } = {
  data: schedules,
  error: null,
};

const anyRunOutText = /runs out|Out now|Not scheduled|more than a year/;

const idleMutation = { mutate: vi.fn(), isPending: false, error: null };

vi.mock('@/features/doses/doseSchedules', () => ({
  useDoseScheduleVersions: () => scheduleQuery,
  useCurrentDoseSchedule: () => ({ data: null, isPending: false, error: null }),
  useSaveDoseSchedule: () => idleMutation,
}));

vi.mock('@/features/doses/dueDoses', () => ({
  useRecentAsNeededDoses: () => ({ data: new Map(), error: null }),
}));

vi.mock('@/features/stock/stockItems', () => ({
  useStockItems: () => ({ data: items, isPending: false, error: null }),
  useSaveStockItem: () => idleMutation,
  useArchiveStockItem: () => idleMutation,
}));

vi.mock('@/features/stock/stockChanges', () => ({
  useRecordRestock: () => idleMutation,
  useRecordStockCount: () => idleMutation,
}));

vi.mock('@/features/authorizations/authorizations', () => ({
  useAuthorizations: () => ({ data: [], isPending: false, error: null }),
}));

function stockItem(overrides: Partial<StockItem>): StockItem {
  return {
    id: '0',
    owner_id: '00000000-0000-4000-8000-00000000000a',
    name: 'Item',
    kind: 'medication',
    strength: null,
    unit: 'pill',
    quantity: 10,
    low_stock_threshold: 5,
    pack_size: null,
    archived_at: null,
    created_at: '2026-03-01T07:00:00Z',
    ...overrides,
  };
}

function renderPage(id: string) {
  render(
    <MemoryRouter initialEntries={[`/stock/${id}`]}>
      <Routes>
        <Route path="/stock/:id" element={<StockItemPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Stock Item page: Run-Out Date', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    // Wed 10 Feb 2027, 12:00 in Asia/Jerusalem.
    vi.setSystemTime(new Date('2027-02-10T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    scheduleQuery = { data: schedules, error: null };
  });

  it("shows a medication's Run-Out Date, red when close", () => {
    renderPage('1');

    expect(screen.getByText('runs out tomorrow')).toHaveAttribute('data-red', 'true');
  });

  it('is not red when the Run-Out Date is further away', () => {
    renderPage('2');

    expect(screen.getByText('runs out in ~23 days (Fri 5 Mar)')).toHaveAttribute(
      'data-red',
      'false',
    );
  });

  it.each([
    ['a supply', '3', 'Supply A'],
    ['an Archived item', '4', 'Medication C'],
  ])('shows none for %s', (_kind, id, name) => {
    renderPage(id);

    expect(screen.getByDisplayValue(name)).toBeInTheDocument();
    expect(screen.queryByText(anyRunOutText)).not.toBeInTheDocument();
  });

  it('says so when the Dose Schedules fail to load', () => {
    scheduleQuery = { data: undefined, error: new Error('network down') };

    renderPage('1');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not load Run-Out Dates: network down',
    );
    expect(screen.queryByText(anyRunOutText)).not.toBeInTheDocument();
  });

  it('does not report that failure for a supply, which never has a Run-Out Date', () => {
    scheduleQuery = { data: undefined, error: new Error('network down') };

    renderPage('3');

    expect(screen.getByDisplayValue('Supply A')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
