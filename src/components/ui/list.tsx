import { ChevronRight } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';

/** An inset grouped list (iOS style): rows on one card, hairlines between. */
export const listClass =
  'animate-rise divide-y divide-border overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-card-ring empty:hidden';

/** A list row: 56 px+ tall. Give it `relative` content with a RowLink to make all of it tappable. */
export const rowClass = 'relative flex min-h-14 items-center gap-3 px-4 py-3';

/**
 * The row's main link. Its accessible name stays its own text, but an
 * overlay makes the whole row the tap target.
 */
export function RowLink({ className, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        'font-medium text-foreground after:absolute after:inset-0 after:content-[""] active:after:bg-muted/60',
        className,
      )}
      {...props}
    />
  );
}

export function RowChevron() {
  return <ChevronRight className="size-5 shrink-0 text-muted-foreground/60" aria-hidden />;
}

/** A small icon tile at the start of a row. */
export function RowIcon({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground [&_svg]:size-5',
        className,
      )}
      {...props}
    />
  );
}

/** The small heading above a grouped list. */
export const groupTitleClass =
  'px-4 pt-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase';

/** "Add …" in a screen's header: a round primary button. */
export const addButtonClass = 'h-10 rounded-full px-4 text-sm';
