import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackupSection } from './BackupSection';

const exportDoc = { format_version: 1, exported_at: '2026-01-09T22:30:00Z', stock_items: [] };

vi.mock('./backups', () => ({
  useLastBackup: () => ({ data: '2026-01-09T01:01:00Z', isPending: false, error: null }),
  useExportAllData: () => ({
    mutate: (_: unknown, options: { onSuccess: (doc: unknown) => void }) =>
      options.onSuccess(exportDoc),
    isPending: false,
    error: null,
  }),
}));

describe('Backup section in Settings', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 00:30 on 10 January in Israel, still the 9th in UTC
    vi.setSystemTime(new Date('2026-01-09T22:30:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows the last backup time', () => {
    render(<BackupSection />);

    expect(screen.getByText('Last backup: Fri, 9 Jan 2026, 03:01')).toBeInTheDocument();
  });

  it('saves the export as medical-export-YYYY-MM-DD.json', async () => {
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return 'blob:export';
    });
    URL.revokeObjectURL = vi.fn();
    const saved: { download: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push({ download: this.download, href: this.href });
    });

    render(<BackupSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Export all data' }));

    expect(saved).toEqual([{ download: 'medical-export-2026-01-10.json', href: 'blob:export' }]);
    expect(blobs[0]!.type).toBe('application/json');
    expect(JSON.parse(await blobs[0]!.text())).toEqual(exportDoc);
  });
});
