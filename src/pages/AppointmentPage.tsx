import { useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AppointmentForm } from '@/features/appointments/AppointmentForm';
import {
  useAppointments,
  useCancelAppointment,
  useDeleteAppointment,
  useDuplicateAppointment,
  useSaveAppointment,
  type Appointment,
  type AppointmentInput,
} from '@/features/appointments/appointments';
import { formatDateTime, fromLocalInput } from '@/features/appointments/dateTime';
import { useAppointmentTimes } from '@/features/appointments/useAppointmentTimes';
import { useAuthorizations } from '@/features/authorizations/authorizations';
import { addAppWeeks } from '@/lib/time';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState, Loading, Page, Section } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';

/**
 * Create an Appointment (`/appointments/new`), or edit, cancel, duplicate,
 * delete and write the Visit Summary of one (`/appointments/:id`).
 */
export function AppointmentPage() {
  const { id } = useParams();
  // A fresh screen per Appointment (e.g. after Duplicate opens the copy), so
  // the forms start from that Appointment's values.
  return <AppointmentScreen key={id ?? 'new'} id={id} />;
}

function AppointmentScreen({ id }: { id: string | undefined }) {
  const navigate = useNavigate();
  const appointments = useAppointments();
  const save = useSaveAppointment();
  const cancel = useCancelAppointment();
  const remove = useDeleteAppointment();
  const authorizations = useAuthorizations();
  const appointment = id ? appointments.data?.find((a) => a.id === id) : undefined;
  const error = save.error ?? cancel.error ?? remove.error;

  if (id && appointments.isPending) return <Loading />;
  if (id && !appointment) {
    return (
      <Page back={{ to: '/appointments', label: 'Appointments' }}>
        <EmptyState>Appointment not found.</EmptyState>
      </Page>
    );
  }

  function handleSubmit(input: AppointmentInput) {
    save.mutate({ id: appointment?.id, input }, { onSuccess: () => navigate('/appointments') });
  }

  const cancelled = appointment?.status === 'cancelled';

  return (
    <Page
      title={appointment ? 'Edit Appointment' : 'New Appointment'}
      back={{ to: '/appointments', label: 'Appointments' }}
    >
      {cancelled && <Badge variant="secondary">Cancelled</Badge>}
      {appointment?.status === 'done' && <Badge variant="success">Done</Badge>}
      <Card className="animate-rise p-4">
        <AppointmentForm
          initial={appointment}
          authorizations={authorizations.data}
          submitting={save.isPending}
          onSubmit={handleSubmit}
        />
      </Card>
      {appointment && (
        <div className="grid grid-cols-2 gap-2">
          {!cancelled && (
            <Button
              variant="outline"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate(appointment.id)}
            >
              Cancel Appointment
            </Button>
          )}
          <Button
            variant="destructive-outline"
            className={cancelled ? 'col-span-2' : undefined}
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm('Delete this Appointment for good?')) {
                remove.mutate(appointment.id, { onSuccess: () => navigate('/appointments') });
              }
            }}
          >
            Delete
          </Button>
        </div>
      )}
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
      {appointment?.status === 'done' && <VisitSummarySection appointment={appointment} />}
      {appointment && <DuplicateSection appointment={appointment} />}
    </Page>
  );
}

/** The owner's notes on what happened, written after the visit. */
function VisitSummarySection({ appointment }: { appointment: Appointment }) {
  const save = useSaveAppointment();
  const [summary, setSummary] = useState(appointment.visit_summary ?? '');

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    save.mutate({ id: appointment.id, input: { visit_summary: summary.trim() || null } });
  }

  return (
    <Section title="Visit Summary">
      <form onSubmit={handleSubmit} className="space-y-2">
        <Label>
          What happened at the visit
          <Textarea rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} />
        </Label>
        <Button type="submit" className="w-full" disabled={save.isPending}>
          Save Visit Summary
        </Button>
        {save.isSuccess && (
          <Alert role="status" variant="success">
            Visit Summary saved.
          </Alert>
        )}
        {save.error && (
          <Alert role="alert" variant="destructive">
            {save.error.message}
          </Alert>
        )}
      </form>
    </Section>
  );
}

/** Copy the Appointment to new times, a week later by default. */
function DuplicateSection({ appointment }: { appointment: Appointment }) {
  const navigate = useNavigate();
  const duplicate = useDuplicateAppointment();
  // the same Israel wall-clock time a week later, even across a daylight-saving change
  const later = (iso: string) => addAppWeeks(iso, 1);
  const { startsAt, endsAt, changeStart, changeEnd } = useAppointmentTimes({
    starts_at: later(appointment.starts_at),
    ends_at: later(appointment.ends_at),
  });
  const [invalid, setInvalid] = useState<string | null>(null);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const starts = fromLocalInput(startsAt);
    const ends = fromLocalInput(endsAt);
    if (ends <= starts) {
      setInvalid('The end must be after the start.');
      return;
    }
    setInvalid(null);
    duplicate.mutate(
      { id: appointment.id, starts_at: starts, ends_at: ends },
      { onSuccess: (copyId) => navigate(`/appointments/${copyId}`) },
    );
  }

  return (
    <Section title="Duplicate">
      <p className="text-sm text-muted-foreground">
        Copies this Appointment from {formatDateTime(appointment.starts_at)} to new times, without
        its Visit Summary.
      </p>
      <form onSubmit={handleSubmit} className="space-y-2">
        <Label>
          New start
          <Input
            type="datetime-local"
            required
            value={startsAt}
            onChange={(e) => changeStart(e.target.value)}
          />
        </Label>
        <Label>
          New end
          <Input
            type="datetime-local"
            required
            value={endsAt}
            onChange={(e) => changeEnd(e.target.value)}
          />
        </Label>
        {(invalid ?? duplicate.error) && (
          <Alert role="alert" variant="destructive">
            {invalid ?? duplicate.error?.message}
          </Alert>
        )}
        <Button type="submit" className="w-full" disabled={duplicate.isPending}>
          Duplicate
        </Button>
      </form>
    </Section>
  );
}
