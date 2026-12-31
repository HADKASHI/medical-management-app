import { useState } from 'react';
import { fromLocalInput, toLocalInput } from './dateTime';

const DEFAULT_LENGTH_MS = 60 * 60 * 1000;

function lengthBetween(startsAt: string, endsAt: string): number {
  return Date.parse(fromLocalInput(endsAt)) - Date.parse(fromLocalInput(startsAt));
}

/**
 * The start and end inputs of an Appointment (`datetime-local` values, Israel
 * time). Moving the start moves the end with it, keeping the length: one hour
 * until the owner picks an end. An end picked before there is a valid start
 * for it stays put while it is after the start.
 */
export function useAppointmentTimes(initial?: { starts_at: string; ends_at: string }) {
  const [startsAt, setStartsAt] = useState(initial ? toLocalInput(initial.starts_at) : '');
  const [endsAt, setEndsAt] = useState(initial ? toLocalInput(initial.ends_at) : '');
  // null: the end was picked without a valid start, so it has no length to keep
  const [length, setLength] = useState<number | null>(
    initial ? Date.parse(initial.ends_at) - Date.parse(initial.starts_at) : DEFAULT_LENGTH_MS,
  );

  function changeStart(value: string) {
    setStartsAt(value);
    if (!value) return;
    if (length === null && endsAt && lengthBetween(value, endsAt) > 0) return;
    const ends = Date.parse(fromLocalInput(value)) + (length ?? DEFAULT_LENGTH_MS);
    setEndsAt(toLocalInput(new Date(ends).toISOString()));
  }

  function changeEnd(value: string) {
    setEndsAt(value);
    if (!value) return;
    const picked = startsAt ? lengthBetween(startsAt, value) : 0;
    setLength(picked > 0 ? picked : null);
  }

  return { startsAt, endsAt, changeStart, changeEnd };
}
