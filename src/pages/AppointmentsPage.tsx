import { CalendarDays, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { formatDateTime } from '@/features/appointments/dateTime';
import { useAppointments, type Appointment } from '@/features/appointments/appointments';
import { EmptyState, Loading, Page } from '@/components/Page';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  addButtonClass,
  groupTitleClass,
  listClass,
  RowChevron,
  RowIcon,
  RowLink,
  rowClass,
} from '@/components/ui/list';

/** Upcoming Appointments soonest first; past and cancelled ones newest first. */
export function AppointmentsPage() {
  const { data, isPending, error } = useAppointments();
  const upcoming = (data ?? []).filter((a) => a.status === 'scheduled').reverse();
  const past = (data ?? []).filter((a) => a.status !== 'scheduled');

  return (
    <Page
      title="Appointments"
      action={
        <Button asChild className={addButtonClass}>
          <Link to="/appointments/new">
            <Plus aria-hidden />
            Add<span className="sr-only"> Appointment</span>
          </Link>
        </Button>
      }
    >
      {isPending && <Loading />}
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
      {data && upcoming.length === 0 && (
        <EmptyState icon={<CalendarDays aria-hidden />}>No upcoming Appointments.</EmptyState>
      )}
      <AppointmentList label="Upcoming" appointments={upcoming} />
      {past.length > 0 && (
        <section className="space-y-2">
          <h2 className={groupTitleClass}>Past and cancelled</h2>
          <AppointmentList label="Past and cancelled" appointments={past} />
        </section>
      )}
    </Page>
  );
}

const statusLabel = { scheduled: 'Scheduled', done: 'Done', cancelled: 'Cancelled' } as const;
const statusVariant = { scheduled: 'default', done: 'success', cancelled: 'secondary' } as const;

function AppointmentList({ label, appointments }: { label: string; appointments: Appointment[] }) {
  return (
    <ul aria-label={label} className={listClass}>
      {appointments.map((a) => (
        <li key={a.id} aria-label={a.title} className={rowClass}>
          <RowIcon
            className={a.status === 'scheduled' ? undefined : 'bg-muted text-muted-foreground'}
          >
            <CalendarDays aria-hidden />
          </RowIcon>
          <span className="min-w-0 flex-1">
            <RowLink to={`/appointments/${a.id}`} className="block truncate">
              {a.title}
            </RowLink>
            <span className="block truncate text-sm text-muted-foreground">
              {formatDateTime(a.starts_at)}
              {a.provider && ` · ${a.provider}`}
            </span>
          </span>
          {a.status && <Badge variant={statusVariant[a.status]}>{statusLabel[a.status]}</Badge>}
          <RowChevron />
        </li>
      ))}
    </ul>
  );
}
