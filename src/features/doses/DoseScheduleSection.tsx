import { useState } from 'react';
import { NeedsConnection } from '@/components/OfflineGuard';
import { Loading, Section } from '@/components/Page';
import { Alert } from '@/components/ui/alert';
import { versionOn } from '@/features/stock/runOutDate';
import type { StockItem } from '@/features/stock/stockItems';
import { todayInApp } from '@/lib/time';
import { DoseScheduleForm } from './DoseScheduleForm';
import {
  useCurrentDoseSchedule,
  useDoseScheduleVersions,
  useSaveDoseSchedule,
} from './doseSchedules';
import { LogDoseForm } from './LogDoseForm';

/**
 * A medication's current Dose Schedule; saving starts a new version. While the
 * version in force today is As Needed, Doses are logged here, also offline.
 */
export function DoseScheduleSection({ item }: { item: StockItem }) {
  const schedule = useCurrentDoseSchedule(item.id);
  const { data: versions } = useDoseScheduleVersions();
  const asNeeded = versionOn(todayInApp(), versions?.get(item.id) ?? [])?.pattern === 'as_needed';
  const save = useSaveDoseSchedule();
  const [saved, setSaved] = useState(false);
  const error = schedule.error ?? save.error;

  return (
    <Section title="Dose Schedule">
      {schedule.isPending ? (
        <Loading />
      ) : (
        <NeedsConnection>
          <DoseScheduleForm
            initial={schedule.data}
            submitting={save.isPending}
            onSubmit={(input) => {
              setSaved(false);
              save.mutate({ stockItemId: item.id, input }, { onSuccess: () => setSaved(true) });
            }}
          />
        </NeedsConnection>
      )}
      {asNeeded && <LogDoseForm item={item} />}
      {saved && (
        <Alert role="status" variant="success">
          Schedule saved.
        </Alert>
      )}
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
    </Section>
  );
}
