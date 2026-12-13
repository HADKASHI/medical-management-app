import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * A screen's <main>: a large title (h1), an optional action beside it, and
 * the content below in a 16 px gutter.
 */
export function Page({
  title,
  eyebrow,
  subtitle,
  action,
  className,
  children,
  ...props
}: Omit<ComponentProps<'main'>, 'title'> & {
  title?: ReactNode;
  /** Small caps line above the title, such as today's date. */
  eyebrow?: ReactNode;
  /** A muted line under the title. */
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <main className={cn('mx-auto max-w-xl space-y-4 px-4 pt-6 pb-6', className)} {...props}>
      {title !== undefined && (
        <header className="flex min-h-11 animate-rise items-end justify-between gap-3">
          <div className="min-w-0">
            {eyebrow && (
              <p className="text-xs font-semibold tracking-wider text-primary uppercase">
                {eyebrow}
              </p>
            )}
            <h1 className="text-title font-bold tracking-tight">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </main>
  );
}

/** "Loading…" in the muted style every screen uses. */
export function Loading() {
  return <p className="py-8 text-center text-muted-foreground">Loading…</p>;
}

/** A quiet "nothing here" card. */
export function EmptyState({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex animate-rise flex-col items-center gap-2 rounded-2xl bg-card ring-1 ring-card-ring px-4 py-10 text-center text-muted-foreground [&_svg]:size-8 [&_svg]:text-muted-foreground/60">
      {icon}
      <p>{children}</p>
    </div>
  );
}
