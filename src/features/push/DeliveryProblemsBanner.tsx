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
      className="flex items-center justify-between gap-4 bg-red-100 px-4 py-2 text-sm text-red-900"
    >
      <span>
        Delivery problems: {problems.data} {problems.data === 1 ? 'message' : 'messages'} could not
        be sent.
      </span>
      <button
        type="button"
        className="underline disabled:opacity-50"
        disabled={dismiss.isPending}
        onClick={() => dismiss.mutate()}
      >
        Dismiss
      </button>
    </div>
  );
}
