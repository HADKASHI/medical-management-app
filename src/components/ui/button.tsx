import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

// shadcn/ui Button. Default and lg sizes are 44 px+ tall: a comfortable tap target.
const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-xl transition-[transform,filter,background-color] active:scale-[0.97] text-base font-medium whitespace-nowrap select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-linear-to-b from-primary-from to-primary-to text-primary-foreground shadow-md shadow-primary/25 inset-shadow-[0_1px_0_rgb(255_255_255/0.25)] active:brightness-95',
        soft: 'bg-accent text-accent-foreground active:brightness-95',
        secondary: 'bg-secondary text-secondary-foreground active:bg-secondary/70',
        outline: 'border border-input bg-card text-foreground shadow-xs active:bg-muted',
        ghost: 'text-primary active:bg-muted',
        destructive: 'bg-destructive text-destructive-foreground active:bg-destructive/85',
        'destructive-outline':
          'border border-destructive/40 bg-card text-destructive active:bg-destructive-soft',
        link: 'h-auto px-0 text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-11 px-4',
        sm: 'h-9 rounded-md px-3 text-sm',
        lg: 'h-12 px-5 text-[17px]',
        icon: 'size-11',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  type = 'button',
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
