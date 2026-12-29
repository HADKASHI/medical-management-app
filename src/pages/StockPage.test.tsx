import { act, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScheduleVersion } from '@/features/stock/runOutDate';
import type { StockItem } from '@/features/stock/stockItems';
import { StockPage } from './StockPage';

const items: StockItem[] = [
  stockItem({ id: '1', name: 'Medication A', strength: '50 mg', quantity: -2.5, unit: 'pill' }),
  stockItem({ id: '2', name: 'Supply A', kind: 'supply', quantity: 40, unit: 'strip' }),
  stockItem({ id: '3', name: 'Medication B', archived_at: '2026-03-10T07:00:00Z' }),
  stockItem({ id: '4', name: 'Medication C', quantity: 0.5 }),
  stockItem({ id: '5', name: 'Medication D', quantity: 22 }),
  stockItem({ id: '6', name: 'Medication E' }),
  stockItem({ id: '7', name: 'Medication F', quantity: 11 }),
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

const asNeeded: ScheduleVersion = {
  ...oncePerMorning,
  pattern: 'as_needed',
  effective_from: '2026-06-01',
  dose_times: [],
};

const schedules = new Map([
  ['4', [oncePerMorning]],
  ['5', [oncePerMorning]],
  ['6', [asNeeded]],
  ['7', [asNeeded]],
]);

let scheduleQuery: { data?: typeof schedules; error: Error | null } = {
  data: schedules,
  error: null,
};

vi.mock('@/features/doses/doseSchedules', () => ({
  useDoseScheduleVersions: () => scheduleQuery,
}));

// Medication F: 30 pills in the last 60 days. Medication E: none.
const asNeededDoses = new Map([['7', [{ taken_at: '2027-01-15T10:00:00Z', amount: 30 }]]]);

let asNeededQuery: { data?: typeof asNeededDoses; error: Error | null } = {
  data: asNeededDoses,
  error: null,
};

vi.mock('@/features/doses/dueDoses', () => ({
  useRecentAsNeededDoses: () => asNeededQuery,
}));

vi.mock('@/features/stock/stockItems', () => ({
  useStockItems: () => ({ data: items, isPending: false, error: null }),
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

function renderPage() {
  render(
    <MemoryRouter>
      <StockPage />
    </MemoryRouter>,
  );
}

describe('Stock list', () => {
  it('flags a negative quantity', () => {
    renderPage();

    const negative = screen.getByRole('listitem', { name: /Medication A/ });
    expect(within(negative).getByText('-2.5 pill')).toBeInTheDocument();
    expect(within(negative).getByText('Negative: do a Stock Count')).toBeInTheDocument();

    const positive = screen.getByRole('listitem', { name: /Supply A/ });
    expect(within(positive).getByText('40 strip')).toBeInTheDocument();
    expect(within(positive).queryByText(/Negative/)).not.toBeInTheDocument();
  });

  it('shows Archived items separately from active ones', () => {
    renderPage();

    const active = screen.getByRole('list', { name: 'Active' });
    const archived = screen.getByRole('list', { name: 'Archived' });
    expect(within(active).queryByText(/Medication B/)).not.toBeInTheDocument();
    expect(within(archived).getByText(/Medication B/)).toBeInTheDocument();
  });
});

describe('Stock list: Run-Out Date', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    // Wed 10 Feb 2027, 12:00 in Asia/Jerusalem.
    vi.setSystemTime(new Date('2027-02-10T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    scheduleQuery = { data: schedules, error: null };
    asNeededQuery = { data: asNeededDoses, error: null };
  });

  it("shows each medication's Run-Out Date on its row, red when close", () => {
    renderPage();

    const soon = screen.getByRole('listitem', { name: /Medication C/ });
    expect(within(soon).getByText('runs out tomorrow')).toHaveAttribute('data-red', 'true');

    const later = screen.getByRole('listitem', { name: /Medication D/ });
    expect(within(later).getByText('runs out in ~23 days (Fri 5 Mar)')).toHaveAttribute(
      'data-red',
      'false',
    );
  });

  it('keeps the Run-Out Date current while the page stays open', () => {
    renderPage();
    const soon = screen.getByRole('listitem', { name: /Medication C/ });
    expect(within(soon).getByText('runs out tomorrow')).toBeInTheDocument();

    // 12:00 → 00:30 the next day in Asia/Jerusalem.
    act(() => vi.advanceTimersByTime(12.5 * 60 * 60 * 1000));

    expect(within(soon).getByText('runs out today')).toBeInTheDocument();
  });

  it('says so when the Dose Schedules fail to load', () => {
    scheduleQuery = { data: undefined, error: new Error('network down') };

    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not load Run-Out Dates: network down',
    );
    const soon = screen.getByRole('listitem', { name: /Medication C/ });
    expect(within(soon).queryByText(/runs out/)).not.toBeInTheDocument();
  });

  it('estimates an As Needed medication from its Doses, or hints to log some', () => {
    renderPage();

    const withDoses = screen.getByRole('listitem', { name: /Medication F/ });
    expect(within(withDoses).getByText('runs out in ~22 days (Thu 4 Mar)')).toBeInTheDocument();

    const withoutDoses = screen.getByRole('listitem', { name: /Medication E/ });
    expect(
      within(withoutDoses).getByText('No estimate yet: log Doses to get one'),
    ).toBeInTheDocument();
  });

  it('says so when the As Needed Doses fail to load, rather than "No estimate yet"', () => {
    asNeededQuery = { data: undefined, error: new Error('network down') };

    renderPage();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not load Run-Out Dates: network down',
    );
    expect(screen.queryByText(/No estimate yet/)).not.toBeInTheDocument();
  });

  it('shows no Run-Out Date for a supply', () => {
    renderPage();

    const supply = screen.getByRole('listitem', { name: /Supply A/ });
    expect(within(supply).queryByText(/runs out|Out now|Not scheduled/)).not.toBeInTheDocument();
  });
});
