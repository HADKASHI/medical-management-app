import { formatAppDateTime, todayInApp } from '@/lib/time';
import { useExportAllData, useLastBackup } from './backups';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Section } from '@/components/Page';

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
    <Section title="Backups and export">
      {lastBackup.data !== undefined && (
        <p>
          Last backup: {lastBackup.data === null ? 'never' : formatAppDateTime(lastBackup.data)}
        </p>
      )}
      <Button
        variant="outline"
        disabled={exportData.isPending}
        onClick={() =>
          exportData.mutate(undefined, {
            onSuccess: (doc) => saveJsonFile(`medical-export-${todayInApp()}.json`, doc),
          })
        }
      >
        Export all data
      </Button>
      {(lastBackup.error ?? exportData.error) && (
        <Alert role="alert" variant="destructive">
          {(lastBackup.error ?? exportData.error)!.message}
        </Alert>
      )}
    </Section>
  );
}
