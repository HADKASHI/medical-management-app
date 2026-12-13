import { useEnablePush, useSendTestNotification } from './pushQueries';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { Section } from '@/components/Page';

const enableMessages = {
  enabled: 'Notifications are on for this device.',
  denied: 'Notifications are blocked. Allow them in the device settings.',
  unsupported:
    'This device or browser cannot receive notifications. On iPhone, add the app to the Home Screen first.',
} as const;

/** Settings → Notifications: enable push from a tap, and send a test push. */
export function NotificationsSection() {
  const enable = useEnablePush();
  const test = useSendTestNotification();
  const error = enable.error ?? test.error;

  return (
    <Section title="Notifications">
      <Button variant="outline" disabled={enable.isPending} onClick={() => enable.mutate()}>
        Enable notifications
      </Button>
      {enable.data && (
        <Alert role="status" variant="success">
          {enableMessages[enable.data]}
        </Alert>
      )}
      <Button variant="outline" disabled={test.isPending} onClick={() => test.mutate()}>
        Send test notification
      </Button>
      {test.isSuccess && (
        <Alert role="status" variant="success">
          Test notification sent to every device.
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
