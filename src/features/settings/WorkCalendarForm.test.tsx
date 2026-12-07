import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WorkCalendarForm } from './WorkCalendarForm';

function save(address: string) {
  fireEvent.change(screen.getByLabelText('Work email address'), { target: { value: address } });
  fireEvent.click(screen.getByRole('button', { name: 'Save work address' }));
}

describe('Work calendar address form', () => {
  it('shows the saved address', () => {
    render(<WorkCalendarForm value="user@example.com" onSubmit={vi.fn()} />);

    expect(screen.getByLabelText('Work email address')).toHaveValue('user@example.com');
  });

  it('saves a trimmed email address', () => {
    const onSubmit = vi.fn();
    render(<WorkCalendarForm value={null} onSubmit={onSubmit} />);

    save('  user@example.com ');

    expect(onSubmit).toHaveBeenCalledWith('user@example.com');
  });

  it('saves an empty address as none, which turns invites off', () => {
    const onSubmit = vi.fn();
    render(<WorkCalendarForm value="user@example.com" onSubmit={onSubmit} />);

    save('');

    expect(onSubmit).toHaveBeenCalledWith(null);
  });

  it('rejects something that is not an email address', () => {
    const onSubmit = vi.fn();
    render(<WorkCalendarForm value={null} onSubmit={onSubmit} />);

    save('user at example');

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an email address');
  });
});
