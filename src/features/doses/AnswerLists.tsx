import { Clock, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Section } from '@/components/Page';
import { useNow } from '@/lib/useNow';
import { answerQueue, useAnswers } from './answers';
import { answerLabel, messageText } from './answerText';

/** What the owner should know about sent Answers, each kept until they tap OK. */
export function AnswerMessages() {
  const { messages } = useAnswers();
  const now = useNow();
  if (messages.length === 0) return null;
  return (
    <Section title="Needs your attention">
      <ul aria-label="Needs your attention" className="space-y-3">
        {messages.map((message) => (
          <li key={message.answer.id} className="flex items-start gap-3 text-sm">
            <TriangleAlert
              className="mt-0.5 size-4 shrink-0 text-warning-soft-foreground"
              aria-hidden
            />
            <p className="min-w-0 flex-1">{messageText(message, now)}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void answerQueue.dismiss(message.answer.id)}
            >
              OK
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Answers saved on this device that the server doesn't have yet. */
export function WaitingAnswers() {
  const { unsent } = useAnswers();
  const now = useNow();
  if (unsent.length === 0) return null;
  return (
    <Section title="Waiting to send">
      <ul aria-label="Waiting to send" className="space-y-2">
        {unsent.map((answer) => {
          const label = answerLabel(answer, now);
          return (
            <li key={answer.id} className="flex min-h-9 items-center gap-3 text-sm">
              <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <p className="min-w-0 flex-1">{label}</p>
              {!answer.attempted && (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Undo ${label}`}
                  onClick={() => void answerQueue.undo(answer.id)}
                >
                  Undo
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
