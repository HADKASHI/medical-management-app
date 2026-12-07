import { formatAppDateTime, todayInApp } from '@/lib/time';
import { useExportAllData, useLastBackup } from './backups';

/** Saves a JSON document as a file download. */
function saveJsonFile(fileName: string, doc: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/** Settings: when the last backup ran, and "Export all data". */
export function BackupSection() {
  const lastBackup = useLastBackup();
  const exportData = useExportAllData();

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Backups and export</h2>
      {lastBackup.data !== undefined && (
        <p>
          Last backup: {lastBackup.data === null ? 'never' : formatAppDateTime(lastBackup.data)}
        </p>
      )}
      <button
        type="button"
        disabled={exportData.isPending}
        className="block rounded border border-gray-300 px-4 py-2 disabled:opacity-50"
        onClick={() =>
          exportData.mutate(undefined, {
            onSuccess: (doc) => saveJsonFile(`medical-export-${todayInApp()}.json`, doc),
          })
        }
      >
        Export all data
      </button>
      {(lastBackup.error ?? exportData.error) && (
        <p role="alert" className="text-red-700">
          {(lastBackup.error ?? exportData.error)!.message}
        </p>
      )}
    </section>
  );
}
