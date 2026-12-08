-- Guard: public.claim_outbox() must claim every outbox kind and add the
-- badge to push rows. Slices that each `create or replace` it can silently
-- drop each other's lines.
begin;
select plan(4);

create temporary table claim_def as
select pg_get_functiondef('public.claim_outbox(integer)'::regprocedure) as def;

select ok(
  (select def from claim_def) like '%app.badge_count(c.owner_id)%',
  'claim_outbox sets the badge from the badge count'
);
select ok(
  (select def from claim_def) like '%''badge''%',
  'claim_outbox returns the badge in the push payload'
);
select ok(
  (select def from claim_def) like '%where app.outbox_due(o)%'
    and (select def from claim_def) not like '%o.kind =%',
  'claim_outbox claims due rows of every kind, without filtering on kind'
);
select ok(
  (select array_agg(e::text order by e::text) from unnest(enum_range(null::public.outbox_kind)) e)
    = array['invite', 'push'],
  'the outbox has exactly the push and invite kinds that claim_outbox claims'
);

select * from finish();
rollback;
