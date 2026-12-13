import { BellOff, FileCheck, Package, TriangleAlert } from 'lucide-react';
import { useAlerts } from '@/features/alerts/alerts';
import { EmptyState, Loading, Page } from '@/components/Page';
import { Alert } from '@/components/ui/alert';
import { listClass, RowChevron, RowIcon, RowLink, rowClass } from '@/components/ui/list';

export function AlertsPage() {
  const { data, isPending, error } = useAlerts();

  return (
    <Page title="Alerts" subtitle={data?.length ? `${data.length} need attention` : undefined}>
      {isPending && <Loading />}
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
      {data?.length === 0 && <EmptyState icon={<BellOff aria-hidden />}>No Alerts.</EmptyState>}
      <ul aria-label="Alerts" className={listClass}>
        {data?.map((alert) => {
          const urgent = alert.needs_stock_count || alert.kind === 'authorization_expired';
          const Icon = urgent ? TriangleAlert : alert.authorization_id ? FileCheck : Package;
          return (
            <li
              key={`${alert.kind}-${alert.authorization_id ?? alert.stock_item_id}`}
              className={rowClass}
            >
              <RowIcon
                className={
                  urgent
                    ? 'bg-destructive-soft text-destructive-soft-foreground'
                    : 'bg-warning-soft text-warning-soft-foreground'
                }
              >
                <Icon aria-hidden />
              </RowIcon>
              <RowLink
                to={
                  alert.authorization_id
                    ? `/authorizations/${alert.authorization_id}`
                    : `/stock/${alert.stock_item_id}`
                }
                className={urgent ? 'flex-1 font-semibold text-destructive' : 'flex-1'}
              >
                {alert.message}
              </RowLink>
              <RowChevron />
            </li>
          );
        })}
      </ul>
    </Page>
  );
}
