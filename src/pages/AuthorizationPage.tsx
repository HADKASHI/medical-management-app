import { RefreshCw } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  AuthorizationForm,
  type AuthorizationDraft,
} from '@/features/authorizations/AuthorizationForm';
import {
  useArchiveAuthorization,
  useAuthorizations,
  useDeleteAuthorization,
  useSaveAuthorization,
  type Authorization,
  type AuthorizationInput,
} from '@/features/authorizations/authorizations';
import { useStockItems } from '@/features/stock/stockItems';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/alert';
import { EmptyState, Loading, Page } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';

/** A Renewal starts from the old Authorization, with new dates still to enter. */
function renewalDraft(old: Authorization): AuthorizationDraft {
  return {
    type: old.type,
    reference_number: old.reference_number,
    covers: old.covers,
    stock_item_id: old.stock_item_id,
    issued_on: null,
    expires_on: null,
  };
}

/**
 * Create an Authorization (`/authorizations/new`), edit, archive or delete one
 * (`/authorizations/:id`), or renew one (`/authorizations/:id/renew`).
 */
export function AuthorizationPage({ renew = false }: { renew?: boolean }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const authorizations = useAuthorizations();
  const stockItems = useStockItems();
  const save = useSaveAuthorization();
  const archive = useArchiveAuthorization();
  const remove = useDeleteAuthorization();
  const authorization = id ? authorizations.data?.find((a) => a.id === id) : undefined;
  const error = save.error ?? archive.error ?? remove.error;
  const backToList = () => navigate('/authorizations');

  if (id && authorizations.isPending) return <Loading />;
  if (id && !authorization) {
    return (
      <Page back={{ to: '/authorizations', label: 'Authorizations' }}>
        <EmptyState>Authorization not found.</EmptyState>
      </Page>
    );
  }

  const selectable = (stockItems.data ?? []).filter(
    (item) => !item.archived_at || item.id === authorization?.stock_item_id,
  );
  const editing = authorization && !renew ? authorization : undefined;
  const initial = authorization && renew ? renewalDraft(authorization) : authorization;

  function handleSubmit(input: AuthorizationInput) {
    if (editing) save.mutate({ id: editing.id, input }, { onSuccess: backToList });
    else
      save.mutate(
        { input: renew ? { ...input, renews_authorization_id: authorization!.id } : input },
        { onSuccess: backToList },
      );
  }

  const heading = renew
    ? 'Renew Authorization'
    : editing
      ? 'Edit Authorization'
      : 'New Authorization';

  return (
    <Page title={heading} back={{ to: '/authorizations', label: 'Authorizations' }}>
      {(editing?.renewed || editing?.archived_at) && (
        <div className="flex gap-2">
          {editing.renewed && <Badge variant="secondary">Renewed</Badge>}
          {editing.archived_at && <Badge variant="secondary">Archived</Badge>}
        </div>
      )}
      <Card className="animate-rise p-4">
        <AuthorizationForm
          key={heading}
          initial={initial}
          stockItems={selectable}
          submitting={save.isPending}
          onSubmit={handleSubmit}
        />
      </Card>
      {editing && (
        <div className="grid grid-cols-2 gap-2">
          {!editing.renewed && !editing.archived_at && (
            <Button asChild variant="soft" className="col-span-2">
              <Link to={`/authorizations/${editing.id}/renew`}>
                <RefreshCw aria-hidden />
                Renew
              </Link>
            </Button>
          )}
          {!editing.archived_at && (
            <Button
              variant="outline"
              disabled={archive.isPending}
              onClick={() => archive.mutate(editing.id, { onSuccess: backToList })}
            >
              Archive
            </Button>
          )}
          <Button
            variant="destructive-outline"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm('Delete this Authorization? Only for one entered by mistake.'))
                remove.mutate(editing.id, { onSuccess: backToList });
            }}
          >
            Delete
          </Button>
        </div>
      )}
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
    </Page>
  );
}
