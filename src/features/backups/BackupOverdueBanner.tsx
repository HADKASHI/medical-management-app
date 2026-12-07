import { formatAppDateTime } from '@/lib/time';
import { useLastBackup } from './backups';

const OVERDUE_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

/** More than 3 days since the last backup, or none yet. */
function isOverdue(lastBackupAt: string | null, now: Date = new Date()): boolean {
  return lastBackupAt === null || +now - +new Date(lastBackupAt) > OVERDUE_AFTER_MS;
}

/**
 * Shown on every signed-in screen when the daily backup has not succeeded for
 * more than 3 days, or never has (backups-export.md#noticing-a-failure).
 */
export function BackupOverdueBanner() {
  const lastBackup = useLastBackup();
  if (lastBackup.data === undefined) return null;

  const last = lastBackup.data;
  if (!isOverdue(last)) return null;

  return (
    <div className="bg-red-100 px-4 py-2 text-center text-sm text-red-900">
      {last === null
        ? 'Backup overdue: there is no backup yet.'
        : `Backup overdue: the last backup was on ${formatAppDateTime(last)}.`}
    </div>
  );
}
