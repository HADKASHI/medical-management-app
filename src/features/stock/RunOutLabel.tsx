import type { RunOut } from './runOutDate';

/** A Run-Out Date's text, red when close; nothing when there is none to show. */
export function RunOutLabel({ runOut }: { runOut: RunOut | undefined }) {
  if (!runOut?.label) return null;
  return (
    <span
      data-red={runOut.red}
      className={`block text-sm ${runOut.red ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}
    >
      {runOut.label}
    </span>
  );
}
