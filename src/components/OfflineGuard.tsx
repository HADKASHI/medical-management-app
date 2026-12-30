import { TriangleAlert, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useAnswers } from '@/features/doses/answers';
import { useOnline } from '@/lib/connection';
import { cn } from '@/lib/utils';

const bannerClass =
  'flex items-center justify-center gap-2 bg-warning-soft px-4 py-2 text-center text-sm font-medium text-warning-soft-foreground';

/**
 * Above every signed-in screen: that the app is offline, and that a sent Dose
 * Answer needs the owner's attention (stack.md#offline-dose-logging).
 */
export function AnswerBanners() {
  const online = useOnline();
  const { unsent, messages } = useAnswers();
  return (
    <>
      {!online && (
        <div role="status" className={bannerClass}>
          <WifiOff className="size-4 shrink-0" aria-hidden />
          {unsent.length > 0
            ? `Offline: you can still log Doses. ${unsent.length} waiting to send.`
            : 'Offline: showing saved data. You can still log Doses.'}
        </div>
      )}
      {messages.length > 0 && (
        <Link to="/due-doses" className={cn(bannerClass, 'underline underline-offset-2')}>
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          {messages.length === 1
            ? '1 Dose needs your attention'
            : `${messages.length} Doses need your attention`}
        </Link>
      )}
    </>
  );
}

/**
 * Everything but Dose logging needs the network: disables the form controls
 * inside while offline. Links keep working, so saved screens can be browsed.
 */
export function NeedsConnection({
  className = 'contents',
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const online = useOnline();
  return (
    <fieldset disabled={!online} className={className}>
      {children}
    </fieldset>
  );
}
