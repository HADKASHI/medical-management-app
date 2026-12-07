import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DailyAlertTimeForm } from './DailyAlertTimeForm';

describe('Daily Alert Time form', () => {
  it('shows the saved time as hours and minutes', () => {
    render(<DailyAlertTimeForm value="09:00:00" onSubmit={vi.fn()} />);

    expect(screen.getByLabelText('Daily Alert Time')).toHaveValue('09:00');
  });

  it('saves a new time', () => {
    const onSubmit = vi.fn();
    render(<DailyAlertTimeForm value="09:00:00" onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Daily Alert Time'), { target: { value: '18:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Daily Alert Time' }));

    expect(onSubmit).toHaveBeenCalledWith('18:30');
  });

  it('asks for a time when the field is empty', () => {
    const onSubmit = vi.fn();
    render(<DailyAlertTimeForm value="09:00:00" onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText('Daily Alert Time'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Daily Alert Time' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a time');
  });
});
