import {
  Bell,
  CalendarDays,
  ChartColumn,
  FileCheck,
  Package,
  Pill,
  Settings,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import { Page } from '@/components/Page';
import { formatInApp } from '@/lib/time';

const sections: { to: string; label: string; icon: LucideIcon; tint: string }[] = [
  { to: '/alerts', label: 'Alerts', icon: Bell, tint: 'from-amber-400 to-orange-500' },
  { to: '/due-doses', label: 'Due Doses', icon: Pill, tint: 'from-primary-from to-primary-to' },
  { to: '/stock', label: 'Stock', icon: Package, tint: 'from-sky-400 to-blue-600' },
  {
    to: '/appointments',
    label: 'Appointments',
    icon: CalendarDays,
    tint: 'from-violet-400 to-indigo-600',
  },
  {
    to: '/authorizations',
    label: 'Authorizations',
    icon: FileCheck,
    tint: 'from-emerald-400 to-green-600',
  },
  { to: '/reports', label: 'Reports', icon: ChartColumn, tint: 'from-pink-400 to-rose-600' },
  { to: '/settings', label: 'Settings', icon: Settings, tint: 'from-slate-400 to-slate-600' },
];

export function HomePage() {
  return (
    <Page title="Medical Management" eyebrow={formatInApp(new Date().toISOString(), 'EEEE d MMMM')}>
      <ul className="grid grid-cols-2 gap-3">
        {sections.map(({ to, label, icon: Icon, tint }, index) => (
          <li key={to} className="animate-rise" style={{ animationDelay: `${index * 40}ms` }}>
            <Link
              to={to}
              className="flex h-full min-h-28 flex-col justify-between gap-3 rounded-2xl bg-card p-4 font-semibold shadow-sm ring-1 ring-card-ring transition-transform active:scale-[0.97]"
            >
              <span
                className={`grid size-11 place-items-center rounded-xl bg-linear-to-br ${tint} text-white shadow-md`}
              >
                <Icon className="size-6" aria-hidden />
              </span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}
