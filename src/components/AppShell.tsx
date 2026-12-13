import { Bell, CalendarDays, House, Package, Pill, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';

const tabs: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'Home', icon: House },
  { to: '/due-doses', label: 'Due Doses', icon: Pill },
  { to: '/stock', label: 'Stock', icon: Package },
  { to: '/appointments', label: 'Appointments', icon: CalendarDays },
  { to: '/alerts', label: 'Alerts', icon: Bell },
];

/**
 * The signed-in frame: content padded clear of the notch and home indicator
 * (safe-area insets of the installed PWA), and a bottom tab bar to the
 * everyday screens. Authorizations, Reports and Settings are on Home.
 */
export function AppShell({ banners, children }: { banners: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[calc(6rem+env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)]">
      {banners}
      {children}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 px-[max(0.75rem,env(safe-area-inset-left))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <ul className="mx-auto flex max-w-xl rounded-[1.75rem] bg-card/75 p-1.5 shadow-lg ring-1 shadow-black/10 ring-card-ring backdrop-blur-xl backdrop-saturate-150">
          {tabs.map(({ to, label, icon: Icon }) => (
            <li key={to} className="flex-1">
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex h-14 flex-col items-center justify-center gap-0.5 rounded-[1.375rem] text-[10.5px] font-medium transition-colors',
                    isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground',
                  )
                }
              >
                <Icon className="size-6" strokeWidth={1.75} aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
