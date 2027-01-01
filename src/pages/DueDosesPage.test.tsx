import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Answer, AnswerMessage } from '@/features/doses/answerQueue';
import type { ListedDose } from '@/features/doses/dueDoses';
import { DueDosesPage } from './DueDosesPage';

const snoozeDose = vi.fn();
const answerDoses = vi.fn(async () => {});
const undo = vi.fn(async () => true);
const dismiss = vi.fn(async () => {});
let list: ListedDose[];
let reminderDoseIds: string[] | undefined;
let answers: { waiting: Answer[]; unsent: Answer[]; messages: AnswerMessage[] };

vi.mock('@/features/doses/dueDoses', async (original) => ({
  ...(await original<object>()),
  useDoseList: () => ({ data: list, isPending: false, error: null }),
  useReminderDoseIds: () => ({ data: reminderDoseIds }),
  useSnoozeDose: () => ({ mutate: snoozeDose, isPending: false, error: null }),
}));
vi.mock('@/features/doses/answers', () => ({
  useAnswers: () => answers,
  answerDoses: (...args: unknown[]) => answerDoses(...(args as [])),
  answerQueue: {
    undo: (...args: unknown[]) => undo(...(args as [])),
    dismiss: (...args: unknown[]) => dismiss(...(args as [])),
  },
}));

const dose = (id: string, name: string, fields: Partial<ListedDose> = {}): ListedDose => ({
  dose_id: id,
  dose_schedule_id: `s-${id}`,
  due_at: '2026-01-05T06:00:00Z',
  window_ends_at: '2026-01-07T06:00:00Z',
  amount: 1,
  stock_item_id: `i-${id}`,
  name,
  strength: null,
  unit: 'pill',
  ...fields,
});
const answer = (id: string, fields: Partial<Answer> = {}): Answer => ({
  id,
  ownerId: 'owner',
  status: 'taken',
  tappedAt: '2026-01-05T06:02:00Z',
  dose: { doseScheduleId: 's-d1', dueAt: '2026-01-05T06:00:00Z' },
  stockItemId: 'i-d1',
  title: 'Medication A',
  unit: 'pill',
  amount: 1,
  ...fields,
});

function renderPage(path = '/due-doses') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <DueDosesPage />
    </MemoryRouter>,
  );
}
const listed = () =>
  within(screen.getByRole('list', { name: 'Pending Doses' }))
    .getAllByRole('listitem')
    .map((li) => li.getAttribute('aria-label'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-05T06:05:00Z') });
  list = [dose('d1', 'Medication A'), dose('d2', 'Medication B', { amount: 2 })];
  reminderDoseIds = undefined;
  answers = { waiting: [], unsent: [], messages: [] };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('Due Doses', () => {
  it('All taken answers every pending Dose', async () => {
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'All taken' }));

    expect(answerDoses).toHaveBeenCalledWith(list, 'taken');
    expect(await screen.findByRole('status')).toHaveTextContent('All taken.');
  });

  it('takes or skips one Dose', async () => {
    renderPage();

    const second = screen.getByRole('listitem', { name: /Medication B/ });
    expect(within(second).getByText('2 pill')).toBeInTheDocument();
    fireEvent.click(within(second).getByRole('button', { name: 'Taken' }));
    expect(answerDoses).toHaveBeenLastCalledWith([list[1]], 'taken');
    expect(await screen.findByRole('status')).toHaveTextContent('Medication B due 08:00 taken.');

    fireEvent.click(within(second).getByRole('button', { name: 'Skip' }));
    expect(answerDoses).toHaveBeenLastCalledWith([list[1]], 'skipped');
  });

  it('lists two pending Doses of one Stock Item, told apart by due time', async () => {
    vi.setSystemTime(new Date('2026-01-06T06:05:00Z'));
    const next = { due_at: '2026-01-06T06:00:00Z', window_ends_at: '2026-01-08T06:00:00Z' };
    list = [list[0]!, { ...list[0]!, dose_id: 'd3', ...next }];
    renderPage();

    expect(listed()).toEqual([
      'Medication A, due Mon 5 Jan, 08:00',
      'Medication A, due Tue 6 Jan, 08:00',
    ]);
    const [older, newer] = screen.getAllByRole('button', { name: 'Taken' });
    expect(older).toHaveAccessibleDescription(/Medication A .*due Mon 5 Jan, 08:00/);
    expect(newer).toHaveAccessibleDescription(/Medication A .*due Tue 6 Jan, 08:00/);
    fireEvent.click(older!);
    expect(answerDoses).toHaveBeenLastCalledWith([list[0]], 'taken');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Medication A due Mon 5 Jan, 08:00 taken.',
    );
  });

  it('says so when the Answer could not be saved on the device', async () => {
    answerDoses.mockRejectedValueOnce(new Error('disk full'));
    renderPage();

    fireEvent.click(screen.getByRole('button', { name: 'All taken' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('disk full');
  });

  it("lists only that push's still-pending Doses when opened from a Reminder", () => {
    reminderDoseIds = ['d2'];
    renderPage('/due-doses?reminder=r1');

    expect(listed()).toEqual(['Medication B, due Mon 5 Jan, 08:00']);
    fireEvent.click(screen.getByRole('button', { name: 'All taken' }));
    expect(answerDoses).toHaveBeenLastCalledWith([list[1]], 'taken');
    expect(screen.getByRole('link', { name: 'All due Doses' })).toHaveAttribute(
      'href',
      '/due-doses',
    );
  });

  it('lists every due Dose for a Reminder whose Doses are not saved, offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderPage('/due-doses?reminder=r1');

    expect(listed()).toEqual([
      'Medication A, due Mon 5 Jan, 08:00',
      'Medication B, due Mon 5 Jan, 08:00',
    ]);
  });

  it('snoozes one Dose, but not offline or before the server has it', () => {
    list = [list[0]!, dose('d2', 'Medication B', { dose_id: null })];
    renderPage();

    const button = (name: RegExp) =>
      within(screen.getByRole('listitem', { name })).getByRole('button', { name: 'Snooze' });
    fireEvent.click(button(/Medication A/));
    expect(snoozeDose).toHaveBeenCalledWith('d1', expect.anything());
    expect(button(/Medication B/)).toBeDisabled();

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent(window, new Event('offline'));
    expect(button(/Medication A/)).toBeDisabled();
    expect(screen.getByRole('button', { name: 'All taken' })).toBeEnabled();
  });

  it('shows an answered Dose as waiting to send, with Undo until sending starts', () => {
    const waiting = [answer('a'), answer('b', { title: 'Medication C', attempted: true })];
    answers = { waiting, unsent: waiting, messages: [] };
    renderPage();

    expect(listed()).toEqual(['Medication B, due Mon 5 Jan, 08:00']);
    const section = screen.getByRole('list', { name: 'Waiting to send' });
    expect(within(section).getByText('Medication A due 08:00, taken 08:02')).toBeInTheDocument();
    expect(within(section).getByText('Medication C due 08:00, taken 08:02')).toBeInTheDocument();
    const undoButtons = within(section).getAllByRole('button', { name: /Undo/ });
    expect(undoButtons).toHaveLength(1);
    fireEvent.click(undoButtons[0]!);
    expect(undo).toHaveBeenCalledWith('a');
  });

  it('tells two waiting Answers of one Stock Item apart, so Undo takes back the right one', () => {
    const earlier = { doseScheduleId: 's-d1', dueAt: '2026-01-04T18:00:00Z' };
    const waiting = [answer('a', { dose: earlier }), answer('b')];
    answers = { waiting, unsent: waiting, messages: [] };
    renderPage();

    const undoOf = (label: string) => screen.getByRole('button', { name: `Undo ${label}` });
    expect(undoOf('Medication A due Sun 4 Jan, 20:00, taken 08:02')).toBeInTheDocument();
    fireEvent.click(undoOf('Medication A due 08:00, taken 08:02'));
    expect(undo).toHaveBeenCalledWith('b');
  });

  it('shows what needs attention until the owner taps OK', async () => {
    answers.messages = [{ answer: answer('a'), result: { outcome: 'refused', reason: 'no_dose' } }];
    renderPage();

    const section = screen.getByRole('list', { name: 'Needs your attention' });
    expect(section).toHaveTextContent('Medication A due 08:00, taken 08:02, was not saved');
    fireEvent.click(within(section).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(dismiss).toHaveBeenCalledWith('a'));
  });
});
