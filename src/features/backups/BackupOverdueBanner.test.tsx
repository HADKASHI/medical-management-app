import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackupOverdueBanner } from './BackupOverdueBanner';

const backup = vi.hoisted(() => ({ lastBackupAt: null as string | null, isPending: false }));

vi.mock('./backups', () => ({
  useLastBackup: () => ({
    data: backup.isPending ? undefined : backup.lastBackupAt,
    isPending: backup.isPending,
    error: null,
  }),
}));

describe('Backup overdue banner', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-10T09:00:00Z'));
    backup.isPending = false;
  });
  afterEach(() => vi.useRealTimers());

  it('shows when last_backup_at is more than 3 days old', () => {
    backup.lastBackupAt = '2026-01-07T08:59:00Z';
    render(<BackupOverdueBanner />);

    expect(screen.getByText(/Backup overdue/)).toHaveTextContent(
      'Backup overdue: the last backup was on Wed, 7 Jan 2026, 10:59.',
    );
  });

  it('stays hidden while the last backup is at most 3 days old', () => {
    backup.lastBackupAt = '2026-01-07T09:00:00Z';
    render(<BackupOverdueBanner />);

    expect(screen.queryByText(/Backup overdue/)).not.toBeInTheDocument();
  });

  it('shows when there has never been a backup', () => {
    backup.lastBackupAt = null;
    render(<BackupOverdueBanner />);

    expect(screen.getByText('Backup overdue: there is no backup yet.')).toBeInTheDocument();
  });

  it('stays hidden until the last backup time has loaded', () => {
    backup.isPending = true;
    render(<BackupOverdueBanner />);

    expect(screen.queryByText(/Backup overdue/)).not.toBeInTheDocument();
  });
});
