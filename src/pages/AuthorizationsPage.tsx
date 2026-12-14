import { FileCheck, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { useAuthorizations, type Authorization } from '@/features/authorizations/authorizations';
import { authorizationTitle } from '@/features/authorizations/labels';
import { EmptyState, Loading, Page } from '@/components/Page';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  addButtonClass,
  groupTitleClass,
  listClass,
  RowChevron,
  RowIcon,
  RowLink,
  rowClass,
} from '@/components/ui/list';

/** Current Authorizations, then renewed and Archived ones, soonest expiry first. */
export function AuthorizationsPage() {
  const { data, isPending, error } = useAuthorizations();
  const all = data ?? [];
  const current = all.filter((a) => !a.renewed && !a.archived_at);
  const renewed = all.filter((a) => a.renewed && !a.archived_at);
  const archived = all.filter((a) => a.archived_at);

  return (
    <Page
      title="Authorizations"
      action={
        <Button asChild className={addButtonClass}>
          <Link to="/authorizations/new">
            <Plus aria-hidden />
            Add<span className="sr-only"> Authorization</span>
          </Link>
        </Button>
      }
    >
      {isPending && <Loading />}
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
      {data && current.length === 0 && (
        <EmptyState icon={<FileCheck aria-hidden />}>No current Authorizations.</EmptyState>
      )}
      <AuthorizationList label="Current" items={current} />
      {renewed.length > 0 && (
        <section className="space-y-2">
          <h2 className={groupTitleClass}>Renewed</h2>
          <AuthorizationList label="Renewed" items={renewed} />
        </section>
      )}
      {archived.length > 0 && (
        <section className="space-y-2">
          <h2 className={groupTitleClass}>Archived</h2>
          <AuthorizationList label="Archived" items={archived} />
        </section>
      )}
    </Page>
  );
}

function AuthorizationList({ label, items }: { label: string; items: Authorization[] }) {
  return (
    <ul aria-label={label} className={listClass}>
      {items.map((a) => {
        const title = authorizationTitle(a);
        const muted = a.renewed || a.archived_at;
        return (
          <li key={a.id} aria-label={`${title}: ${a.covers}`} className={rowClass}>
            <RowIcon className={muted ? 'bg-muted text-muted-foreground' : undefined}>
              <FileCheck aria-hidden />
            </RowIcon>
            <span className="min-w-0 flex-1">
              <RowLink to={`/authorizations/${a.id}`} className="block truncate">
                {title}
              </RowLink>
              <span className="block text-sm text-muted-foreground">
                {a.covers} · expires {a.expires_on}
              </span>
            </span>
            <RowChevron />
          </li>
        );
      })}
    </ul>
  );
}
