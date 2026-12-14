import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDeliveryProblems, useDismissDeliveryProblems } from './pushQueries';

/**
 * Shown while any push or invite has permanently failed (stack.md#keepalive-
 * and-monitoring). Dismissing deletes the failed rows; details are in the
 * Supabase function logs.
 */
export function DeliveryProblemsBanner() {
  const problems = useDeliveryProblems();
  const dismiss = useDismissDeliveryProblems();
  if (!problems.data) return null;

  return (
    <div
      role="alert"
      className="flex items-center gap-2 bg-destructive-soft py-1 pr-1 pl-4 text-sm font-medium text-destructive-soft-foreground"
    >
      <TriangleAlert className="size-4 shrink-0" aria-hidden />
      <span className="flex-1">
        Delivery problems: {problems.data} {problems.data === 1 ? 'message' : 'messages'} could not
        be sent.
      </span>
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive-soft-foreground underline"
        disabled={dismiss.isPending}
        onClick={() => dismiss.mutate()}
      >
        Dismiss
      </Button>
    </div>
  );
}
