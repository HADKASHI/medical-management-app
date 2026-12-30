// The queue every Dose Answer goes through, online or offline (ADR 0006,
// docs/spec/stack.md#offline-dose-logging). An Answer is saved on the device
// first, sent while the app is open, and forgotten only once the server has
// handled it. Its id lets the server recognise a repeat, so sending again
// after a lost reply is safe. No domain rule lives here: the server decides.
import { createStore, get, update } from 'idb-keyval';

/** Taken or Skip for a Dose, or an As Needed log, and when the owner tapped. */
export interface Answer {
  /** Made on the device; the server handles each id once. */
  id: string;
  ownerId: string;
  status: 'taken' | 'skipped';
  tappedAt: string;
  /** The scheduled Dose; null for an As Needed log. */
  dose: { doseScheduleId: string; dueAt: string } | null;
  stockItemId: string;
  /** For the screen: "Medication A 50 mg". */
  title: string;
  unit: string;
  amount: number;
  /** Sending has started at least once, so the server may already have it. */
  attempted?: boolean;
  /** A try to send it has failed. */
  failed?: boolean;
}

/** What answer_dose() and answer_as_needed_dose() return, except not_due. */
export interface AnswerResult {
  outcome: 'saved' | 'replaced_other' | 'kept_other' | 'refused';
  reason?: string;
  other_status?: 'taken' | 'skipped';
  other_answered_at?: string;
  /** A Stock Count later than the tap already includes the Dose. */
  stock_counted_at?: string;
}

export type SendResult =
  | { kind: 'done'; result: AnswerResult }
  /** Not handled; the next Answer may still go through. */
  | { kind: 'retry' }
  | { kind: 'no-connection' };

/** Something about a sent Answer the owner should know, kept until dismissed. */
export interface AnswerMessage {
  answer: Answer;
  result: AnswerResult;
}

interface QueueState {
  waiting: Answer[];
  messages: AnswerMessage[];
}

export interface AnswerStore {
  read(): Promise<QueueState>;
  /** Changes the saved state in one transaction, also across tabs. */
  update(change: (state: QueueState) => QueueState): Promise<void>;
}

const EMPTY: QueueState = { waiting: [], messages: [] };
const STATE_KEY = 'state';

/** The queue's own IndexedDB database, so clearing the query cache never touches it. */
export function createAnswerStore(name = 'medical-management-answers'): AnswerStore {
  const db = createStore(name, 'answers');
  return {
    read: async () => (await get<QueueState>(STATE_KEY, db)) ?? EMPTY,
    update: (change) => update<QueueState>(STATE_KEY, (state) => change(state ?? EMPTY), db),
  };
}

export interface QueueSnapshot extends QueueState {
  /** Answers are being sent right now. */
  sending: boolean;
}

export interface AnswerQueueDeps {
  store: AnswerStore;
  send(answer: Answer): Promise<SendResult>;
  /** The signed-in owner; other accounts' Answers are neither shown nor sent. */
  ownerId(): string | null;
  isOnline(): boolean;
  /** Called before a handled Answer leaves the queue, to update what is shown. */
  onAnswered(answer: Answer, result: AnswerResult): Promise<void>;
  /** Runs `task` while no other tab is sending. */
  exclusively?(task: () => Promise<void>): Promise<void>;
  /** Tells other tabs the queue changed. */
  announce?(): void;
}

export type AnswerQueue = ReturnType<typeof createAnswerQueue>;

export function createAnswerQueue({
  store,
  send,
  ownerId,
  isOnline,
  onAnswered,
  exclusively = (task) => task(),
  announce = () => {},
}: AnswerQueueDeps) {
  let snapshot: QueueSnapshot = { ...EMPTY, sending: false };
  let running: Promise<void> | null = null;
  let again = false;
  const listeners = new Set<() => void>();

  function show(next: Partial<QueueSnapshot>) {
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener();
  }

  /** Reads the saved queue again, e.g. after another tab changed it. */
  async function refresh(): Promise<void> {
    const saved = await store.read();
    const owner = ownerId();
    show({
      waiting: saved.waiting.filter((a) => a.ownerId === owner),
      messages: saved.messages.filter((m) => m.answer.ownerId === owner),
    });
  }

  async function change(fn: (state: QueueState) => QueueState): Promise<void> {
    await store.update(fn);
    await refresh();
    announce();
  }

  const patch = (id: string, fields: Partial<Answer>) =>
    change((s) => ({
      ...s,
      waiting: s.waiting.map((a) => (a.id === id ? { ...a, ...fields } : a)),
    }));

  async function sendAll(): Promise<void> {
    const tried = new Set<string>();
    for (;;) {
      await refresh();
      const next = snapshot.waiting.find((a) => !tried.has(a.id));
      if (!next || !isOnline()) return;
      tried.add(next.id);
      await patch(next.id, { attempted: true });
      // Undone just before that: it is gone.
      if (!snapshot.waiting.some((a) => a.id === next.id)) continue;

      const sent = await send(next);
      if (sent.kind !== 'done') {
        await patch(next.id, { failed: true });
        if (sent.kind === 'no-connection') return;
        continue;
      }
      await onAnswered(next, sent.result);
      await change((s) => ({
        waiting: s.waiting.filter((a) => a.id !== next.id),
        messages: needsAttention(sent.result)
          ? [...s.messages, { answer: next, result: sent.result }]
          : s.messages,
      }));
    }
  }

  /** Sends everything waiting, in tap order. Safe to call at any time. */
  function flush(): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    running = exclusively(async () => {
      show({ sending: true });
      do {
        again = false;
        await sendAll();
      } while (again);
    }).finally(() => {
      running = null;
      show({ sending: false });
      // Asked for again after the last look at the queue.
      if (again) {
        again = false;
        return flush();
      }
    });
    return running;
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    refresh,
    flush,
    /** Saves Answers on the device; rejects if it can't. Sending is flush(). */
    add: (answers: Answer[]) => change((s) => ({ ...s, waiting: [...s.waiting, ...answers] })),
    /** Takes back an Answer; false once its sending has started. */
    async undo(id: string): Promise<boolean> {
      let undone = false;
      await change((s) => {
        const waiting = s.waiting.filter((a) => a.id !== id || a.attempted);
        undone = waiting.length < s.waiting.length;
        return { ...s, waiting };
      });
      return undone;
    },
    dismiss: (id: string) =>
      change((s) => ({ ...s, messages: s.messages.filter((m) => m.answer.id !== id) })),
    /** Forgets the signed-in owner's Answers and messages (sign-out). */
    clear() {
      const owner = ownerId();
      return change((s) => ({
        waiting: s.waiting.filter((a) => a.ownerId !== owner),
        messages: s.messages.filter((m) => m.answer.ownerId !== owner),
      }));
    },
  };
}

function needsAttention(result: AnswerResult): boolean {
  return result.outcome !== 'saved' || result.stock_counted_at !== undefined;
}
