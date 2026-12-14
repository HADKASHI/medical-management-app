import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * A form field: the label text above its control, both inside one <label>
 * so the control's accessible name stays the label text.
 */
export function Label({ className, ...props }: ComponentProps<'label'>) {
  return (
    <label
      data-slot="label"
      className={cn('grid gap-1.5 text-sm font-medium text-foreground', className)}
      {...props}
    />
  );
}

/** A checkbox or radio with its label beside it, as one 44 px tap target. */
export function CheckLabel({ className, ...props }: ComponentProps<'label'>) {
  return (
    <label
      data-slot="check-label"
      className={cn(
        'flex min-h-11 items-center gap-3 text-base [&_input]:size-5 [&_input]:shrink-0',
        className,
      )}
      {...props}
    />
  );
}
