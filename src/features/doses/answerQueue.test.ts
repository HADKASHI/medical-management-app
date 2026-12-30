import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import {
  createAnswerQueue,
  createAnswerStore,
  type Answer,
  type AnswerResult,
  type SendResult,
} from './answerQueue';

let stores = 0;

function answer(id: string, overrides: Partial<Answer> = {}): Answer {
  return {
    id,
    ownerId: 'owner',
    status: 'taken',
    tappedAt: '2026-01-05T06:02:00.000Z',
    dose: { doseScheduleId: 's1', dueAt: '2026-01-05T06:00:00+00:00' },
    stockItemId: 'i1',
    title: 'Medication A',
    unit: 'pill',
    amount: 1,
    ...overrides,
  };
}

const done = (result: AnswerResult = { outcome: 'saved' }): SendResult => ({
  kind: 'done',
  result,
});

function setUp({
  send = vi.fn(async (): Promise<SendResult> => done()),
  online = true,
  owner = 'owner' as string | null,
  store = createAnswerStore(`test-${(stores += 1)}`),
} = {}) {
  const connection = { online };
  const onAnswered = vi.fn(async () => {});
  const make = () =>
    createAnswerQueue({
      store,
      send,
      ownerId: () => owner,
      isOnline: () => connection.online,
      onAnswered,
    });
  return { queue: make(), reopen: make, send, connection, onAnswered, store };
}

const waitingIds = (queue: ReturnType<typeof setUp>['queue']) =>
  queue.getSnapshot().waiting.map((a) => a.id);

describe('answer queue', () => {
  it('sends an Answer and forgets it once the server confirms', async () => {
    const { queue, send, onAnswered } = setUp();

    await queue.add([answer('a')]);
    await queue.flush();

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    expect(onAnswered).toHaveBeenCalledTimes(1);
    expect(waitingIds(queue)).toEqual([]);
  });

  it('keeps Answers while offline, through closing the app, and sends them in tap order', async () => {
    const { queue, reopen, send, connection } = setUp({ online: false });
    await queue.add([answer('a'), answer('b')]);
    await queue.add([answer('c')]);
    await queue.flush();
    expect(send).not.toHaveBeenCalled();

    const next = reopen();
    await next.refresh();
    expect(waitingIds(next)).toEqual(['a', 'b', 'c']);

    connection.online = true;
    await next.flush();
    expect(send.mock.calls.map((c) => (c as unknown as [Answer])[0].id)).toEqual(['a', 'b', 'c']);
    expect(waitingIds(next)).toEqual([]);
  });

  it('keeps an Answer with the same id when the connection fails, and stops trying the rest', async () => {
    const results: SendResult[] = [{ kind: 'no-connection' }, done(), done()];
    const send = vi.fn(async () => results.shift()!);
    const { queue } = setUp({ send });
    await queue.add([answer('a'), answer('b')]);

    await queue.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(waitingIds(queue)).toEqual(['a', 'b']);

    await queue.flush();
    expect(send.mock.calls.map((c) => (c as unknown as [Answer])[0].id)).toEqual(['a', 'a', 'b']);
    expect(waitingIds(queue)).toEqual([]);
  });

  it('lets later Answers past one the server cannot take yet', async () => {
    const send = vi.fn(async (a: Answer): Promise<SendResult> =>
      a.id === 'a' ? { kind: 'retry' } : done(),
    );
    const { queue } = setUp({ send: send as never });
    await queue.add([answer('a'), answer('b')]);

    await queue.flush();

    expect(waitingIds(queue)).toEqual(['a']);
  });

  it('sends an Answer added while it was sending, and never sends one twice at once', async () => {
    let release = () => {};
    const send = vi.fn(
      () => new Promise<SendResult>((resolve) => (release = () => resolve(done()))),
    );
    const { queue } = setUp({ send });
    await queue.add([answer('a')]);
    const first = queue.flush();
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));

    await queue.add([answer('b')]);
    const second = queue.flush();
    release();
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    release();
    await Promise.all([first, second]);

    expect(send).toHaveBeenCalledTimes(2);
    expect(waitingIds(queue)).toEqual([]);
  });

  it('undoes an Answer only until its sending starts', async () => {
    const send = vi.fn(async (): Promise<SendResult> => ({ kind: 'no-connection' }));
    const { queue, connection } = setUp({ send, online: false });
    await queue.add([answer('a'), answer('b')]);

    expect(await queue.undo('b')).toBe(true);
    expect(waitingIds(queue)).toEqual(['a']);

    connection.online = true;
    await queue.flush(); // may have reached the server
    expect(queue.getSnapshot().waiting[0]?.attempted).toBe(true);
    expect(await queue.undo('a')).toBe(false);
    expect(waitingIds(queue)).toEqual(['a']);
  });

  it('keeps a message until it is dismissed, also after closing the app', async () => {
    const results: AnswerResult[] = [
      { outcome: 'refused', reason: 'no_dose' },
      { outcome: 'saved' },
      { outcome: 'saved', stock_counted_at: '2026-01-05T07:00:00+00:00' },
      { outcome: 'kept_other', other_status: 'skipped', other_answered_at: '2026-01-05T06:01:00Z' },
    ];
    const send = vi.fn(async () => done(results.shift()!));
    const { queue, reopen } = setUp({ send });
    await queue.add(['a', 'b', 'c', 'd'].map((id) => answer(id)));
    await queue.flush();

    const next = reopen();
    await next.refresh();
    expect(next.getSnapshot().messages.map((m) => m.answer.id)).toEqual(['a', 'c', 'd']);

    await next.dismiss('a');
    expect(next.getSnapshot().messages.map((m) => m.answer.id)).toEqual(['c', 'd']);
  });

  it("keeps another account's Answers to itself: neither shown nor sent", async () => {
    const { queue, store } = setUp({ online: false });
    await queue.add([answer('a')]);

    const other = setUp({ store, owner: 'someone-else' });
    await other.queue.flush();
    expect(other.send).not.toHaveBeenCalled();
    expect(waitingIds(other.queue)).toEqual([]);

    const back = setUp({ store });
    await back.queue.flush();
    expect(back.send).toHaveBeenCalledTimes(1);
  });

  it("clearing removes the signed-in owner's Answers and messages only", async () => {
    const { queue, store } = setUp({ online: false });
    await queue.add([answer('a'), answer('b', { ownerId: 'someone-else' })]);

    await queue.clear();

    expect((await store.read()).waiting.map((a) => a.id)).toEqual(['b']);
  });

  it('does not report an Answer as recorded when the device cannot save it', async () => {
    const { store } = setUp();
    const broken = { ...store, update: async () => Promise.reject(new Error('disk full')) };
    const { queue } = setUp({ store: broken });

    await expect(queue.add([answer('a')])).rejects.toThrow('disk full');
    expect(waitingIds(queue)).toEqual([]);
  });

  it('tells its listeners about every change', async () => {
    const { queue } = setUp();
    const listener = vi.fn();
    queue.subscribe(listener);

    await queue.add([answer('a')]);

    expect(listener).toHaveBeenCalled();
  });
});
