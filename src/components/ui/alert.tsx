import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

// shadcn/ui Alert, minus its built-in role: callers pass role="alert" or
// role="status" where the screen announced one before, so roles don't change.
const alertVariants = cva(
  'flex items-start gap-3 rounded-xl px-4 py-3 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-card text-card-foreground',
        info: 'bg-accent text-accent-foreground',
        destructive: 'bg-destructive-soft text-destructive-soft-foreground',
        warning: 'bg-warning-soft text-warning-soft-foreground',
        success: 'bg-success-soft text-success-soft-foreground',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}
