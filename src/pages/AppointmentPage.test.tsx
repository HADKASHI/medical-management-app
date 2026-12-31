import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AppointmentPage } from './AppointmentPage';

const duplicate = vi.fn();

vi.mock('@/features/appointments/appointments', () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, error: null });
  return {
    useAppointments: () => ({
      data: [
        {
          id: 'p1',
          title: 'Physiotherapy',
          starts_at: '2026-03-12T08:00:00.000Z',
          ends_at: '2026-03-12T08:45:00.000Z',
          status: 'scheduled',
        },
      ],
      isPending: false,
      error: null,
    }),
    useSaveAppointment: mutation,
    useCancelAppointment: mutation,
    useDeleteAppointment: mutation,
    useDuplicateAppointment: () => ({ ...mutation(), mutate: duplicate }),
  };
});

vi.mock('@/features/authorizations/authorizations', () => ({
  useAuthorizations: () => ({ data: [], isPending: false, error: null }),
}));

describe('Appointment page', () => {
  it('keeps the length when the start of a duplicate moves', () => {
    render(
      <MemoryRouter initialEntries={['/appointments/p1']}>
        <Routes>
          <Route path="/appointments/:id" element={<AppointmentPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByLabelText('New end')).toHaveValue('2026-03-19T10:45');

    fireEvent.change(screen.getByLabelText('New start'), {
      target: { value: '2026-03-20T14:00' },
    });
    expect(screen.getByLabelText('New end')).toHaveValue('2026-03-20T14:45');

    fireEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    expect(duplicate).toHaveBeenCalledWith(
      { id: 'p1', starts_at: '2026-03-20T12:00:00.000Z', ends_at: '2026-03-20T12:45:00.000Z' },
      expect.anything(),
    );
  });
});
