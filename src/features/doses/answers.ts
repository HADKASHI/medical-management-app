import { useSyncExternalStore } from 'react';
import { rememberedOwner } from '@/lib/offlineAccess';
import { queryClient } from '@/lib/queryClient';
import { createAnswerQueue, createAnswerStore, type Answer } from './answerQueue';
import { applyAnswer, type ListedDose } from './dueDoses';
import { sendAnswer } from './sendAnswer';

// Tabs of the same app share the saved queue: one sends at a time, and each
// reads it again when another changes it.
const LOCK = 'medical-management-answers';
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(LOCK);

/** This device's Answers on their way to the server. */
export const answerQueue = createAnswerQueue({
  store: createAnswerStore(),
  send: sendAnswer,
  ownerId: rememberedOwner,
  isOnline: () => navigator.onLine,
  onAnswered: (answer) => applyAnswer(queryClient, answer),
  exclusively: async (task) => {
    if (navigator.locks) await navigator.locks.request(LOCK, task);
    else await task();
  },
  announce: () => channel?.postMessage('changed'),
});

if (channel) channel.onmessage = () => void answerQueue.refresh();

/** The queue as the screens show it. */
export function useAnswers() {
  const { waiting, messages, sending } = useSyncExternalStore(
    answerQueue.subscribe,
    answerQueue.getSnapshot,
  );
  return {
    waiting,
    messages,
    // An Answer on its first way out isn't worth showing as waiting: online it
    // is gone in a moment.
    unsent: sending ? waiting.filter((answer) => answer.failed) : waiting,
  };
}

/** Sends in the background; anything that fails stays in the queue. */
export function sendWaitingAnswers(): void {
  answerQueue.flush().catch((error: unknown) => console.warn('Sending Answers failed', error));
}

function newAnswer(fields: Omit<Answer, 'id' | 'ownerId' | 'tappedAt'>, tappedAt: string): Answer {
  const ownerId = rememberedOwner();
  if (!ownerId) throw new Error('Sign in to log Doses.');
  return { id: crypto.randomUUID(), ownerId, tappedAt, ...fields };
}

export const doseTitle = (item: { name: string; strength: string | null }) =>
  item.strength ? `${item.name} ${item.strength}` : item.name;

/** Taken or Skip for each Dose, tapped now. Resolves once saved on the device. */
export async function answerDoses(doses: ListedDose[], status: Answer['status']): Promise<void> {
  const tappedAt = new Date().toISOString();
  await answerQueue.add(
    doses.map((dose) =>
      newAnswer(
        {
          status,
          dose: { doseScheduleId: dose.dose_schedule_id, dueAt: dose.due_at },
          stockItemId: dose.stock_item_id,
          title: doseTitle(dose),
          unit: dose.unit,
          amount: dose.amount,
        },
        tappedAt,
      ),
    ),
  );
  sendWaitingAnswers();
}

/** Logs an As Needed Dose taken now. Resolves once saved on the device. */
export async function logAsNeededDose(
  item: { id: string; name: string; strength: string | null; unit: string },
  amount: number,
): Promise<void> {
  await answerQueue.add([
    newAnswer(
      {
        status: 'taken',
        dose: null,
        stockItemId: item.id,
        title: doseTitle(item),
        unit: item.unit,
        amount,
      },
      new Date().toISOString(),
    ),
  ]);
  sendWaitingAnswers();
}
