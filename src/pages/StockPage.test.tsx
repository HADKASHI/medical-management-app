import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScheduleVersion } from '@/features/stock/runOutDate';
import type { StockItem } from '@/features/stock/stockItems';
import { StockPage } from './StockPage';

// By name, as the database returns them.
const items: StockItem[] = [
  stockItem({ id: '1', name: 'Medication A', strength: '50 mg', quantity: -2.5, unit: 'pill' }),
  stockItem({
    id: '3',
    name: 'Medication B',
    strength: '50 mg',
    quantity: 2,
    archived_at: '2026-03-10T07:00:00Z',
  }),
  stockItem({ id: '4', name: 'Medication C', quantity: 0.5 }),
  stockItem({ id: '5', name: 'Medication D', quantity: 22 }),
  stockItem({ id: '6', name: 'Medication E' }),
  stockItem({ id: '7', name: 'Medication F', quantity: 11 }),
  stockItem({ id: '8', name: 'Medication G', quantity: 1000 }),
  stockItem({ id: '2', name: 'Supply A', kind: 'supply', quantity: 40, unit: 'strip' }),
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
  ['8', [oncePerMorning]],
  ['2', [oncePerMorning]],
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

let stockItems = items;

vi.mock('@/features/stock/stockItems', () => ({
  useStockItems: () => ({ data: stockItems, isPending: false, error: null }),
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

afterEach(() => {
  localStorage.clear();
  stockItems = items;
});

function renderPage() {
  render(
    <MemoryRouter>
      <StockPage />
    </MemoryRouter>,
  );
}

/** The names shown in a section, in order; undefined when the section is hidden. */
function namesIn(section: 'Active' | 'Archived') {
  const list = screen.queryByRole('list', { name: section });
  return list
    ? within(list)
        .getAllByRole('link')
        .map((link) => link.textContent)
    : undefined;
}

function search(text: string) {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: text } });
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

  it("shows each item's Run-Out Date on its row, red when close", () => {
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

  it('shows the Run-Out Date of a supply', () => {
    renderPage();

    const supply = screen.getByRole('listitem', { name: /Supply A/ });
    expect(within(supply).getByText('runs out in ~41 days (Tue 23 Mar)')).toBeInTheDocument();
  });
});

describe('Stock list: search', () => {
  it('finds active and Archived items by words of their name and strength, in any order', () => {
    renderPage();

    search(' 50 MED ');

    expect(namesIn('Active')).toEqual(['Medication A 50 mg']);
    expect(namesIn('Archived')).toEqual(['Medication B 50 mg']);
  });

  it('hides a section with no matches', () => {
    renderPage();

    search('supply');

    expect(namesIn('Active')).toEqual(['Supply A']);
    expect(namesIn('Archived')).toBeUndefined();
    expect(screen.queryByRole('heading', { name: 'Archived' })).not.toBeInTheDocument();

    search('medication b');

    expect(namesIn('Active')).toBeUndefined();
    expect(namesIn('Archived')).toEqual(['Medication B 50 mg']);
  });
});

describe('Stock list: nothing matches', () => {
  it('says so, and Clear brings the list back', () => {
    renderPage();
    expect(screen.queryByText('No Stock Items match.')).not.toBeInTheDocument();

    search('nothing like this');

    expect(screen.getByText('No Stock Items match.')).toBeInTheDocument();
    expect(namesIn('Active')).toBeUndefined();
    expect(namesIn('Archived')).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(screen.queryByText('No Stock Items match.')).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('');
    expect(namesIn('Active')).toHaveLength(7);
    expect(namesIn('Archived')).toHaveLength(1);
  });
});

describe('Stock list: sort', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    // Wed 10 Feb 2027, 12:00 in Asia/Jerusalem.
    vi.setSystemTime(new Date('2027-02-10T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    scheduleQuery = { data: schedules, error: null };
  });

  const byName = [
    'Medication A 50 mg',
    'Medication C',
    'Medication D',
    'Medication E',
    'Medication F',
    'Medication G',
    'Supply A',
  ];

  function sortBy(value: 'name' | 'run-out') {
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), { target: { value } });
  }

  it('starts by name, and by Run-Out Date puts the soonest first and items without one last', () => {
    renderPage();
    expect(namesIn('Active')).toEqual(byName);

    sortBy('run-out');

    expect(namesIn('Active')).toEqual([
      'Medication A 50 mg', // out now
      'Medication C', // tomorrow
      'Medication F', // ~22 days
      'Medication D', // ~23 days
      'Supply A', // ~41 days
      'Medication G', // more than a year
      'Medication E', // no estimate yet
    ]);
    expect(namesIn('Archived')).toEqual(['Medication B 50 mg']);
  });

  it('remembers the sort on this device, but not the search', () => {
    renderPage();
    sortBy('run-out');
    search('medication');

    cleanup();
    renderPage();

    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('run-out');
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('');
    expect(namesIn('Active')?.slice(0, 3)).toEqual([
      'Medication A 50 mg',
      'Medication C',
      'Medication F',
    ]);
  });

  it('stays by name while Run-Out Dates are not there', () => {
    scheduleQuery = { data: undefined, error: null };
    renderPage();

    sortBy('run-out');

    expect(namesIn('Active')).toEqual(byName);
  });
});

describe('Stock list: filters', () => {
  function press(name: string) {
    fireEvent.click(screen.getByRole('button', { name }));
  }

  it('shows one Kind, in both sections', () => {
    renderPage();
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');

    press('Supplies');

    expect(screen.getByRole('button', { name: 'Supplies' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(namesIn('Active')).toEqual(['Supply A']);
    expect(namesIn('Archived')).toBeUndefined();

    press('Medications');

    expect(namesIn('Active')).toHaveLength(6);
    expect(namesIn('Active')).not.toContain('Supply A');
    expect(namesIn('Archived')).toEqual(['Medication B 50 mg']);

    press('All');

    expect(namesIn('Active')).toHaveLength(7);
  });

  it('shows only Low Stock items: negative ones too, Archived ones never', () => {
    renderPage();

    press('Low Stock');

    expect(namesIn('Active')).toEqual(['Medication A 50 mg', 'Medication C']);
    expect(namesIn('Archived')).toBeUndefined();

    press('Low Stock');

    expect(namesIn('Active')).toHaveLength(7);
  });

  it('combines with the search, and Clear resets everything but the sort', () => {
    renderPage();
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), {
      target: { value: 'run-out' },
    });
    press('Low Stock');
    press('Medications');
    search('50 mg');
    expect(namesIn('Active')).toEqual(['Medication A 50 mg']);

    press('Supplies');
    expect(screen.getByText('No Stock Items match.')).toBeInTheDocument();
    press('Clear');

    expect(namesIn('Active')).toHaveLength(7);
    expect(namesIn('Archived')).toHaveLength(1);
    expect(screen.getByRole('searchbox', { name: 'Search' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Sort by' })).toHaveValue('run-out');
  });
});

describe('Stock list: no Stock Items', () => {
  it('has nothing to search, sort or filter', () => {
    stockItems = [];
    renderPage();

    expect(screen.getByText('No Stock Items yet.')).toBeInTheDocument();
    expect(screen.queryByText('No Stock Items match.')).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
