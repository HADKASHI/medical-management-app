import { useNavigate, useParams } from 'react-router';
import { DoseScheduleSection } from '@/features/doses/DoseScheduleSection';
import { StockChangesSection } from '@/features/stock/StockChangesSection';
import { StockItemForm } from '@/features/stock/StockItemForm';
import { useArchiveStockItem, useSaveStockItem, useStockItems } from '@/features/stock/stockItems';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { EmptyState, Loading, Page } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { NeedsConnection } from '@/components/OfflineGuard';
import { Card } from '@/components/ui/card';

/** Create a Stock Item (`/stock/new`) or edit and archive one (`/stock/:id`). */
export function StockItemPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const items = useStockItems();
  const save = useSaveStockItem();
  const archive = useArchiveStockItem();
  const item = id ? items.data?.find((i) => i.id === id) : undefined;
  const error = save.error ?? archive.error;

  if (id && items.isPending) return <Loading />;
  if (id && !item) {
    return (
      <Page back={{ to: '/stock', label: 'Stock' }}>
        <EmptyState>Stock Item not found.</EmptyState>
      </Page>
    );
  }

  const onSuccess = () => navigate('/stock');

  // Offline, only logging an As Needed Dose works here (DoseScheduleSection).
  return (
    <Page
      title={item ? 'Edit Stock Item' : 'New Stock Item'}
      back={{ to: '/stock', label: 'Stock' }}
    >
      <NeedsConnection className="space-y-4">
        {item?.archived_at && <Badge variant="secondary">Archived</Badge>}
        <Card className="animate-rise p-4">
          {item ? (
            <StockItemForm
              initial={item}
              submitting={save.isPending}
              onSubmit={(edit) => save.mutate({ id: item.id, input: edit }, { onSuccess })}
            />
          ) : (
            <StockItemForm
              submitting={save.isPending}
              onSubmit={(input) => save.mutate({ input }, { onSuccess })}
            />
          )}
        </Card>
        {item && !item.archived_at && (
          <Button
            variant="destructive-outline"
            className="w-full"
            disabled={archive.isPending}
            onClick={() => archive.mutate(item.id, { onSuccess: () => navigate('/stock') })}
          >
            Archive
          </Button>
        )}
        {error && (
          <Alert role="alert" variant="destructive">
            {error.message}
          </Alert>
        )}
        {item && !item.archived_at && <StockChangesSection item={item} />}
      </NeedsConnection>
      {item && item.kind === 'medication' && !item.archived_at && (
        <DoseScheduleSection item={item} />
      )}
    </Page>
  );
}
