-- The Daily Alert Time on the daylight-saving days in Asia/Jerusalem (2026):
-- spring forward Fri 27 March 02:00 -> 03:00, fall back Sun 25 October
-- 02:00 -> 01:00. A Daily Alert Time that doesn't exist moves forward by the
-- gap; one that happens twice pushes once, at the later occurrence
-- (data-model.md#dose_times).
begin;
select plan(4);

create temporary view pushes as
select payload ->> 'title' as title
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

select tests.as_owner();

insert into public.settings (daily_alert_time) values ('02:30');
select tests.at('2026-03-20 12:00 Asia/Jerusalem');
select tests.make_authorization(reference_number => 'RX-3002', expires_on => '2026-04-26');
select tests.tick_at('2026-03-27 01:59+02');
select tests.tick_at('2026-03-27 03:29+03');
select is_empty('select * from pushes', 'spring forward: no push before 03:30');
select tests.tick_at('2026-03-27 03:30+03');
select results_eq(
  'select title from pushes',
  $$ values ('1 Authorization expiring') $$,
  'spring forward: a Daily Alert Time of 02:30 becomes 03:30'
);
select pg_temp.clear_outbox();

update public.settings set daily_alert_time = '01:30';
select tests.at('2026-10-01 12:00 Asia/Jerusalem');
select tests.make_authorization(reference_number => 'RX-3003', expires_on => '2026-11-24');
select tests.tick_at('2026-10-25 01:30+03');  -- the first 01:30, still summer time
select is_empty('select * from pushes', 'fall back: no push at the first 01:30');
select tests.tick_at('2026-10-25 01:30+02');  -- the second 01:30, winter time
select tests.tick_at('2026-10-25 01:31+02');
select results_eq(
  'select title from pushes',
  $$ values ('1 Authorization expiring') $$,
  'fall back: a repeated Daily Alert Time pushes once, at the later occurrence'
);

select * from finish();
rollback;
