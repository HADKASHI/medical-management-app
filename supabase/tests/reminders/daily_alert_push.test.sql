-- The Daily Alert Time push (alert-rules.md#daily-alert-time-push): all Alert
-- pushes due on a day go in one push of counts at the Daily Alert Time
-- (09:00 by default, Asia/Jerusalem wall clock), none when nothing is due.
-- Low Stock pushes at the first Daily Alert Time after it trips, then every 7
-- days while low; an Authorization on its 30, 7 and 0 day tiers only (the
-- current tier when created late), never once Expired.
begin;
select plan(12);

-- Every push queued so far (any owner): title and url, in order.
create temporary view pushes as
select owner_id, payload ->> 'title' as title, payload ->> 'url' as url
from public.outbox
where kind = 'push'
order by created_at, id;
grant select on pushes to authenticated;

create function pg_temp.clear_outbox() returns void language plpgsql as $$
begin
  reset role;
  delete from public.outbox;
  perform tests.as_owner();
end;
$$;

-- A Stock Item with a Low-Stock Threshold of 5.
create function pg_temp.make_item(name text, quantity numeric) returns uuid
language plpgsql as $$
declare
  new_id uuid;
begin
  new_id := tests.make_stock_item(name => make_item.name, quantity => make_item.quantity);
  update public.stock_items set low_stock_threshold = 5 where id = new_id;
  return new_id;
end;
$$;

create function pg_temp.ticks(days date[], at time default '09:00') returns void
language plpgsql as $$
declare
  d date;
begin
  foreach d in array days loop
    perform tests.tick_at((d + at) at time zone 'Asia/Jerusalem');
  end loop;
end;
$$;

select tests.as_owner();

-- Low Stock: first Daily Alert Time after it trips, then every 7 days ----------------

select tests.at('2026-03-01 08:00 Asia/Jerusalem');
select pg_temp.make_item('Medication A', 3);
select tests.tick_at('2026-03-01 08:59 Asia/Jerusalem');
select is_empty('select * from pushes', 'no Alert push before the Daily Alert Time');

select tests.tick_at('2026-03-01 09:00 Asia/Jerusalem');
select tests.tick_at('2026-03-01 09:01 Asia/Jerusalem');
select results_eq(
  'select owner_id, title, url from pushes',
  $$ values ('00000000-0000-4000-8000-00000000000a'::uuid, '1 item low', '/alerts') $$,
  'Low Stock pushes at the first Daily Alert Time after it trips, with a count only'
);
select pg_temp.clear_outbox();

select pg_temp.ticks(array['2026-03-02', '2026-03-03', '2026-03-07']::date[]);
select is_empty('select * from pushes',
  'no push on the days between, though the Alert is still in the list');

select pg_temp.ticks(array['2026-03-08']::date[]);
select pg_temp.ticks(array['2026-03-09', '2026-03-14']::date[]);
select pg_temp.ticks(array['2026-03-15']::date[]);
select results_eq(
  'select title from pushes',
  $$ values ('1 item low'), ('1 item low') $$,
  'then every 7 days while it stays low'
);
select pg_temp.clear_outbox();

-- tripping after the day's Daily Alert Time waits for the next one
select tests.at('2026-03-15 10:00 Asia/Jerusalem');
select pg_temp.make_item('Medication B', 2);
select tests.tick_at('2026-03-15 10:01 Asia/Jerusalem');
select pg_temp.ticks(array['2026-03-16']::date[]);
select results_eq(
  'select title from pushes',
  $$ values ('1 item low') $$,
  'tripped after 09:00: pushed at the next day''s Daily Alert Time'
);
select pg_temp.clear_outbox();

-- clearing re-arms: tripping again pushes at the next Daily Alert Time
select tests.at('2026-03-16 12:00 Asia/Jerusalem');
select public.record_restock(id, 20) from public.stock_items where name = 'Medication B';
select tests.at('2026-03-17 12:00 Asia/Jerusalem');
select public.record_stock_count(id, 1) from public.stock_items where name = 'Medication B';
select pg_temp.ticks(array['2026-03-18']::date[]);
select results_eq(
  'select title from pushes',
  $$ values ('1 item low') $$,
  'a Low Stock Alert that cleared and tripped again pushes at the next Daily Alert Time'
);
select pg_temp.clear_outbox();

-- an archived Stock Item pushes no more
select tests.at('2026-03-20 12:00 Asia/Jerusalem');
select public.archive_stock_item(id) from public.stock_items where name = 'Medication B';
select pg_temp.ticks(array['2026-03-22', '2026-03-25']::date[]);
select results_eq(
  'select title from pushes',
  $$ values ('1 item low') $$,
  'an archived Stock Item pushes no more (only Medication A, on its 7th day)'
);
select pg_temp.clear_outbox();

-- Authorizations: 30, 7 and 0 day tiers only; Expired never pushes -------------------

select tests.at('2026-04-01 08:00 Asia/Jerusalem');
select public.record_restock(id, 50) from public.stock_items where name = 'Medication A';
select tests.make_authorization(reference_number => 'RX-2001', expires_on => '2026-05-15');
-- 30 days before: 2026-04-15; 7 days: 2026-05-08; 0 days: 2026-05-15
select pg_temp.ticks(array[
  '2026-04-14', '2026-04-15', '2026-04-16', '2026-05-07', '2026-05-08', '2026-05-09',
  '2026-05-14', '2026-05-15', '2026-05-16', '2026-05-23'
]::date[]);
select results_eq(
  'select title from pushes',
  $$ values ('1 Authorization expiring'), ('1 Authorization expiring'),
            ('1 Authorization expiring') $$,
  'an Authorization pushes on its 30, 7 and 0 day tiers only, and never once Expired'
);
select pg_temp.clear_outbox();

select tests.at('2026-06-01 10:00 Asia/Jerusalem');
select tests.make_authorization(reference_number => 'RX-2002', expires_on => '2026-06-21');
select pg_temp.ticks(array['2026-06-02', '2026-06-03', '2026-06-13', '2026-06-14']::date[]);
select results_eq(
  'select title from pushes',
  $$ values ('1 Authorization expiring'), ('1 Authorization expiring') $$,
  'created late: only its current tier, at the next Daily Alert Time, then the next tier'
);
select pg_temp.clear_outbox();

-- one push of counts; none when nothing is due ----------------------------------------

select tests.at('2026-07-01 08:00 Asia/Jerusalem');
select pg_temp.make_item('Medication C', 1);
select pg_temp.make_item('Medication D', 0);
select tests.make_authorization(reference_number => 'RX-2003', expires_on => '2026-07-08');
select tests.make_authorization(reference_number => 'RX-2004', expires_on => '2026-07-31');
select pg_temp.ticks(array['2026-07-01', '2026-07-02']::date[]);
select results_eq(
  'select title, url from pushes',
  $$ values ('2 items low, 2 Authorizations expiring', '/alerts') $$,
  'all Alert pushes of a day are one push with counts only; none the next day'
);
select pg_temp.clear_outbox();

-- changing the Daily Alert Time moves the next push ----------------------------------

select tests.at('2026-07-03 08:00 Asia/Jerusalem');
insert into public.settings (daily_alert_time) values ('18:30')
on conflict (owner_id) do update set daily_alert_time = excluded.daily_alert_time;
select pg_temp.ticks(array['2026-07-08']::date[]);
select pg_temp.ticks(array['2026-07-08']::date[], '18:29');
select is_empty('select * from pushes', 'nothing at 09:00 once the Daily Alert Time is 18:30');
select pg_temp.ticks(array['2026-07-08']::date[], '18:30');
select results_eq(
  'select title from pushes',
  $$ values ('2 items low, 1 Authorization expiring') $$,
  'the push comes at the new Daily Alert Time'
);
select pg_temp.clear_outbox();

select * from finish();
rollback;
