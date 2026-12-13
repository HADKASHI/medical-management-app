import { ChevronLeft } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Link } from 'react-router';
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
  back,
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
  /** A back link above the title, e.g. { to: '/stock', label: 'Stock' }. */
  back?: { to: string; label: string };
}) {
  return (
    <main className={cn('mx-auto max-w-xl space-y-4 px-4 pt-6 pb-6', className)} {...props}>
      {back && (
        <Link
          to={back.to}
          className="-mb-2 -ml-1.5 inline-flex h-11 items-center gap-0.5 font-medium text-primary"
        >
          <ChevronLeft className="size-5" aria-hidden />
          {back.label}
        </Link>
      )}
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

/** A titled block of a screen on its own card, e.g. a form under a list. */
export function Section({
  title,
  description,
  className,
  children,
  ...props
}: Omit<ComponentProps<'section'>, 'title'> & { title: ReactNode; description?: ReactNode }) {
  return (
    <section
      className={cn(
        'animate-rise space-y-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-card-ring',
        className,
      )}
      {...props}
    >
      <h2 className="text-lg font-semibold">{title}</h2>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      {children}
    </section>
  );
}
