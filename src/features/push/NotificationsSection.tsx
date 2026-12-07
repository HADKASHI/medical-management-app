import { useEnablePush, useSendTestNotification } from './pushQueries';

const buttonClass = 'block rounded border border-gray-300 px-4 py-2 disabled:opacity-50';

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
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Notifications</h2>
      <button
        type="button"
        className={buttonClass}
        disabled={enable.isPending}
        onClick={() => enable.mutate()}
      >
        Enable notifications
      </button>
      {enable.data && <p role="status">{enableMessages[enable.data]}</p>}
      <button
        type="button"
        className={buttonClass}
        disabled={test.isPending}
        onClick={() => test.mutate()}
      >
        Send test notification
      </button>
      {test.isSuccess && <p role="status">Test notification sent to every device.</p>}
      {error && (
        <p role="alert" className="text-red-700">
          {error.message}
        </p>
      )}
    </section>
  );
}
