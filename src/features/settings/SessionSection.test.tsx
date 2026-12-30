import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionSection } from './SessionSection';

const flush = vi.fn(async () => {});
const onSignOut = vi.fn(async () => {});
let left: unknown[];

vi.mock('@/features/doses/answers', () => ({
  answerQueue: { flush: () => flush(), getSnapshot: () => ({ waiting: left }) },
}));

beforeEach(() => {
  vi.clearAllMocks();
  left = [];
});

describe('signing out', () => {
  it('sends waiting Doses first, then signs out', async () => {
    render(<SessionSection onSignOut={onSignOut} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(onSignOut).toHaveBeenCalledWith(false));
    expect(flush).toHaveBeenCalledTimes(1);
  });

  it('warns before losing unsent Doses, and can be cancelled', async () => {
    left = [{}, {}];
    render(<SessionSection onSignOut={onSignOut} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out everywhere' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('2 unsent Doses will be lost.');
    expect(onSignOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sign out everywhere' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out anyway' }));
    await waitFor(() => expect(onSignOut).toHaveBeenCalledWith(true));
  });

  it('shows why signing out failed', async () => {
    onSignOut.mockRejectedValueOnce(new Error('no connection'));
    render(<SessionSection onSignOut={onSignOut} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('no connection');
  });
});
