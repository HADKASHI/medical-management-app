import { useState } from 'react';
import { Link } from 'react-router';
import { authorizationTypeLabels } from '@/features/authorizations/labels';
import { useMonthDoses, type MonthDose, type MonthDoseReport } from '@/features/reports/monthDoses';
import { useRenewalChains, type RenewalChain } from '@/features/reports/renewals';
import { useVisits, type Visit } from '@/features/reports/visits';
import { useStockItems, type StockItem } from '@/features/stock/stockItems';
import { formatInApp, todayInApp } from '@/lib/time';
import { Alert } from '@/components/ui/alert';
import { NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { EmptyState, Loading, Page } from '@/components/Page';
import { Badge } from '@/components/ui/badge';

/** The first of the current month in the owner's time zone: "2026-02-01". */
function currentMonth() {
  return `${todayInApp().slice(0, 7)}-01`;
}

/** The first of the month `delta` months from `month` ("YYYY-MM-01"). */
function addMonths(month: string, delta: number) {
  const [year, monthIndex] = [Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta];
  const date = new Date(Date.UTC(year, monthIndex, 1));
  return date.toISOString().slice(0, 10);
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}T00:00:00Z`));
}

const TABS = ['Doses', 'Renewals', 'Visits'] as const;

export function ReportsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Doses');
  return (
    <Page title="Reports">
      <div
        role="tablist"
        aria-label="Reports"
        className="grid grid-cols-3 gap-1 rounded-xl bg-secondary p-1"
      >
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            className={`h-9 rounded-lg text-sm font-medium transition-colors ${tab === name ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}`}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={tab} className="space-y-4">
        {tab === 'Doses' && <DosesTab />}
        {tab === 'Renewals' && <RenewalsTab />}
        {tab === 'Visits' && <VisitsTab />}
      </div>
    </Page>
  );
}

function StockItemFilter({
  items,
  value,
  onChange,
}: {
  items: StockItem[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Label>
      Stock Item
      <NativeSelect value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="all">All</option>
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </NativeSelect>
    </Label>
  );
}

function DosesTab() {
  const { data: items, error: itemsError } = useStockItems();
  const latest = currentMonth();
  const [month, setMonth] = useState(latest);
  const [itemId, setItemId] = useState('all');
  const { data: report, isPending, error } = useMonthDoses(month);
  const filtered = (items ?? []).filter((item) => itemId === 'all' || item.id === itemId);

  return (
    <>
      <StockItemFilter items={items ?? []} value={itemId} onChange={setItemId} />
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous month"
          onClick={() => setMonth(addMonths(month, -1))}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <span className="flex-1 text-center text-lg font-semibold">{monthLabel(month)}</span>
        <Button
          variant="outline"
          size="icon"
          aria-label="Next month"
          disabled={month >= latest}
          onClick={() => setMonth(addMonths(month, 1))}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
      {(itemsError ?? error) && (
        <Alert role="alert" variant="destructive">
          {(itemsError ?? error)?.message}
        </Alert>
      )}
      <Remaining items={filtered.filter((item) => !item.archived_at)} />
      {isPending && <Loading />}
      {report && <DoseHistory month={month} items={filtered} report={report} />}
      <Legend />
    </>
  );
}

function Legend() {
  const entries = [
    ['taken', 'Taken'],
    ['skipped', 'Skipped'],
    ['missed', 'Missed'],
    ['pending', 'Pending'],
    ['none', 'No Dose due'],
  ] as const;
  return (
    <ul
      aria-label="Legend"
      className="flex flex-wrap gap-x-4 gap-y-2 px-1 text-sm text-muted-foreground"
    >
      {entries.map(([status, label]) => (
        <li key={status} className="flex items-center gap-1">
          <span className={`block size-3 rounded-sm border ${STATUS_CLASS[status]}`} />
          {label}
        </li>
      ))}
      <li className="w-full font-semibold text-destructive">Red: at or below threshold</li>
    </ul>
  );
}

/** A quantity as it is, negatives with a real minus sign: "−2 pill". */
function formatQuantity(quantity: number, unit: string) {
  return `${quantity < 0 ? `−${-quantity}` : quantity} ${unit}`;
}

function Remaining({ items }: { items: StockItem[] }) {
  return (
    <div className="animate-rise overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-card-ring">
      <table
        aria-label="Remaining"
        className="w-full text-left text-sm [&_td]:px-4 [&_td]:py-2.5 [&_th]:px-4 [&_th]:py-2.5"
      >
        <thead className="bg-muted text-xs tracking-wider text-muted-foreground uppercase">
          <tr>
            <th>Item</th>
            <th>Left</th>
            <th>Red at or below</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const red = item.quantity <= item.low_stock_threshold;
            return (
              <tr
                key={item.id}
                data-red={red}
                className={red ? 'border-t font-semibold text-destructive' : 'border-t'}
              >
                <td>{item.name}</td>
                <td>{formatQuantity(item.quantity, item.unit)}</td>
                <td>{item.low_stock_threshold}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const STATUS_CLASS: Record<MonthDose['status'] | 'none', string> = {
  taken: 'bg-green-600 border-green-600',
  skipped: 'bg-slate-400 border-slate-400',
  missed: 'bg-red-600 border-red-600',
  pending: 'bg-amber-300 border-amber-400',
  none: 'border-border bg-muted',
};

/** Every local date of the month: "2026-02-01" … "2026-02-28". */
function daysOf(month: string) {
  const next = addMonths(month, 1);
  const days: string[] = [];
  for (let day = month; day < next;) {
    days.push(day);
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    day = date.toISOString().slice(0, 10);
  }
  return days;
}

function DoseHistory({
  month,
  items,
  report,
}: {
  month: string;
  items: StockItem[];
  report: MonthDoseReport;
}) {
  const shown = items.filter(
    (item) =>
      report.schedules.some((s) => s.stock_item_id === item.id) ||
      report.doses.some((d) => d.stock_item_id === item.id),
  );
  return (
    <div className="space-y-4">
      {shown.map((item) => (
        <DoseHistoryCard
          key={item.id}
          month={month}
          item={item}
          doses={report.doses.filter((d) => d.stock_item_id === item.id)}
          times={[
            ...new Set(
              report.schedules
                .filter((s) => s.stock_item_id === item.id)
                .flatMap((s) => s.times.map((t) => t.slice(0, 5))),
            ),
          ].sort()}
        />
      ))}
    </div>
  );
}

function DoseHistoryCard({
  month,
  item,
  doses,
  times,
}: {
  month: string;
  item: StockItem;
  doses: MonthDose[];
  /** "08:00", the Dose Times in force on any day of the month */
  times: string[];
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // looked up each time: its status can change, and another month's Dose isn't shown
  const selected = doses.find((d) => d.id === selectedId);
  const scheduled = doses.filter((d) => d.dose_schedule_id !== null);
  const asNeeded = doses.filter((d) => d.dose_schedule_id === null);
  const count = (status: MonthDose['status']) =>
    scheduled.filter((d) => d.status === status).length;
  const byCell = new Map(scheduled.map((d) => [`${d.local_date} ${d.local_time.slice(0, 5)}`, d]));
  const days = daysOf(month);

  return (
    <section
      aria-label={item.name}
      className="animate-rise space-y-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-card-ring"
    >
      <h2 className="text-lg font-semibold">{item.name}</h2>
      {times.length > 0 && (
        <>
          <p className="flex gap-2 text-sm">
            <Badge variant="success">Taken {count('taken')}</Badge>
            <Badge variant="secondary">Skipped {count('skipped')}</Badge>
            <Badge variant="destructive">Missed {count('missed')}</Badge>
          </p>
          <div className="overflow-x-auto">
            <table className="border-separate border-spacing-0.5">
              <thead>
                <tr>
                  <th />
                  {days.map((day) => (
                    <th key={day} className="text-xs font-normal">
                      {Number(day.slice(8))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {times.map((time) => (
                  <tr key={time}>
                    <th scope="row" className="pr-1 text-xs font-normal">
                      {time}
                    </th>
                    {days.map((day) => {
                      const dose = byCell.get(`${day} ${time}`);
                      const status = dose?.status ?? 'none';
                      return (
                        <td key={day} data-status={status}>
                          {dose ? (
                            <button
                              type="button"
                              aria-label={`${day} ${time} ${status}`}
                              className={`block size-4 rounded-sm border ${STATUS_CLASS[status]}`}
                              onClick={() => setSelectedId(dose.id)}
                            />
                          ) : (
                            <span
                              className={`block size-4 rounded-sm border ${STATUS_CLASS.none}`}
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {(times.length === 0 || asNeeded.length > 0) && (
        <div>
          <p>
            Taken {asNeeded.length} {asNeeded.length === 1 ? 'time' : 'times'}
          </p>
          <ul className="text-sm">
            {asNeeded.map((d) => (
              <li key={d.id}>
                {formatLocalDate(d.local_date)} {d.local_time.slice(0, 5)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {selected && (
        <Alert role="status" variant="info">
          {selected.local_date}, due {selected.local_time.slice(0, 5)}: {selected.status}
          {selected.automatically_taken
            ? ', marked automatically'
            : selected.taken_at && `, taken at ${formatLocalTime(selected.taken_at)}`}
        </Alert>
      )}
    </section>
  );
}

/** A timestamp in the owner's time zone: "3 Feb, 08:05". */
function formatLocalTime(at: string) {
  return formatInApp(at, 'd MMM, HH:mm');
}

/** "2026-02-03" as "3 Feb", or with `withYear` "3 Feb 2026". */
function formatLocalDate(day: string, withYear = false) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(withYear && { year: 'numeric' }),
  }).format(new Date(`${day}T00:00:00Z`));
}

/** Whole days from `from` to `to`, both "YYYY-MM-DD". */
function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function daysLeftLabel(days: number) {
  if (days < 0) return `Expired ${-days} ${-days === 1 ? 'day' : 'days'} ago`;
  return `${days} ${days === 1 ? 'day' : 'days'} left`;
}

function RenewalsTab() {
  const { data: items, error: itemsError } = useStockItems();
  const { data: chains, isPending, error } = useRenewalChains();
  const [itemId, setItemId] = useState('all');
  const today = todayInApp();
  const shown = (chains ?? []).filter(
    (chain) => itemId === 'all' || chain.links.some((link) => link.stock_item_id === itemId),
  );

  return (
    <>
      <StockItemFilter items={items ?? []} value={itemId} onChange={setItemId} />
      {(itemsError ?? error) && (
        <Alert role="alert" variant="destructive">
          {(itemsError ?? error)?.message}
        </Alert>
      )}
      {isPending && <Loading />}
      {chains && shown.length === 0 && <EmptyState>No Authorizations.</EmptyState>}
      {shown.map((chain) => (
        <RenewalCard key={chain.current.id} chain={chain} today={today} />
      ))}
    </>
  );
}

function RenewalCard({ chain, today }: { chain: RenewalChain; today: string }) {
  const { current, links } = chain;
  const daysLeft = daysBetween(today, current.expires_on);
  const red = daysLeft < 30;
  const previous = links.length - 1;
  return (
    <section
      aria-label={current.covers}
      className="animate-rise space-y-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-card-ring"
    >
      <h2 className="text-lg font-semibold">{current.covers}</h2>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span>Expires {formatLocalDate(current.expires_on, true)}</span>
        <span data-red={red} className={red ? 'font-semibold text-destructive' : 'text-foreground'}>
          {daysLeftLabel(daysLeft)}
        </span>
        <span>{authorizationTypeLabels[current.type]}</span>
        <span>
          {previous} previous {previous === 1 ? 'Renewal' : 'Renewals'}
        </span>
        {current.archived_at && <span>Archived</span>}
      </p>
      <ol aria-label="Renewal chain" className="space-y-2 border-l-2 border-primary/40 pl-3">
        {links.map((link) => (
          <li key={link.id}>
            <p>
              <span className="font-medium">{link.reference_number}</span>{' '}
              {link.issued_on ? formatLocalDate(link.issued_on, true) : '?'} →{' '}
              {formatLocalDate(link.expires_on, true)}{' '}
              <span className="text-sm text-muted-foreground">
                {link.renewed ? 'renewed' : 'current'}
              </span>
            </p>
            {link.restocks.length > 0 && (
              <ul aria-label={`Restocks under ${link.reference_number}`} className="pl-3 text-sm">
                {link.restocks.map((restock) => (
                  <li key={restock.id}>
                    {formatLocalDate(restock.restocked_on, true)}: {restock.quantity} {restock.unit}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A timestamp's date in the owner's time zone: "5 Feb 2026". */
function formatVisitDate(at: string) {
  return formatInApp(at, 'd MMM yyyy');
}

function VisitsTab() {
  const { data: visits, isPending, error } = useVisits();
  // Past visits: done Appointments, newest first (cancelled ones are left out).
  const past = (visits ?? []).filter((visit) => visit.status === 'done');
  const providers = [
    ...new Set(past.flatMap((visit) => (visit.provider ? [visit.provider] : []))),
  ].sort((a, b) => a.localeCompare(b));
  const [provider, setProvider] = useState('all');
  const shown = past.filter((visit) => provider === 'all' || visit.provider === provider);

  return (
    <>
      <Label>
        Provider
        <NativeSelect value={provider} onChange={(event) => setProvider(event.target.value)}>
          <option value="all">All</option>
          {providers.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </NativeSelect>
      </Label>
      {error && (
        <Alert role="alert" variant="destructive">
          {error.message}
        </Alert>
      )}
      {isPending && <Loading />}
      {visits && shown.length === 0 && <EmptyState>No past visits.</EmptyState>}
      {shown.map((visit) => (
        <VisitCard key={visit.id} visit={visit} />
      ))}
    </>
  );
}

function VisitCard({ visit }: { visit: Visit }) {
  return (
    <section
      aria-label={visit.title}
      className="animate-rise space-y-2 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-card-ring"
    >
      <h2 className="text-lg font-semibold">{visit.title}</h2>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span>{formatVisitDate(visit.starts_at)}</span>
        {visit.provider && <span>{visit.provider}</span>}
        {visit.authorization && <span>{visit.authorization.reference_number}</span>}
      </p>
      {visit.visit_summary ? (
        <p className="whitespace-pre-wrap">{visit.visit_summary}</p>
      ) : (
        <p className="flex flex-wrap gap-x-2">
          <span className="text-muted-foreground">No visit summary yet</span>
          <Link to={`/appointments/${visit.id}`} className="font-medium text-primary">
            Add Visit Summary
          </Link>
        </p>
      )}
    </section>
  );
}
