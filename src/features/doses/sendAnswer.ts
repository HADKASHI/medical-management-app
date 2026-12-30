import { isConnectionError } from '@/lib/connection';
import { getSupabase } from '@/lib/supabase';
import type { Answer, AnswerResult, SendResult } from './answerQueue';

/** Long enough for a slow connection, short enough not to block the queue. */
const TIMEOUT_MS = 10_000;

/** Reads an RPC response: handled, to be sent again, or never delivered. */
export function toSendResult({
  data,
  error,
}: {
  data: unknown;
  error: { code: string; message: string } | null;
}): SendResult {
  if (error) {
    if (isConnectionError(error)) return { kind: 'no-connection' };
    // Class 22 (data exception) and 23 (constraint): sending it again can't help.
    return /^2[23]/.test(error.code)
      ? { kind: 'done', result: { outcome: 'refused', reason: 'invalid' } }
      : { kind: 'retry' };
  }
  const result = data as AnswerResult | { outcome: 'not_due' };
  return result.outcome === 'not_due' ? { kind: 'retry' } : { kind: 'done', result };
}

/** Sends one Answer to the database function that applies it. */
export async function sendAnswer(answer: Answer): Promise<SendResult> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const supabase = getSupabase();
  try {
    return toSendResult(
      answer.dose
        ? await supabase
            .rpc('answer_dose', {
              answer_id: answer.id,
              status: answer.status,
              tapped_at: answer.tappedAt,
              dose_schedule_id: answer.dose.doseScheduleId,
              due_at: answer.dose.dueAt,
            })
            .abortSignal(signal)
        : await supabase
            .rpc('answer_as_needed_dose', {
              answer_id: answer.id,
              stock_item_id: answer.stockItemId,
              amount: answer.amount,
              tapped_at: answer.tappedAt,
            })
            .abortSignal(signal),
    );
  } catch {
    return { kind: 'no-connection' };
  }
}
