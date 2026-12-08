-- The time a Work Calendar Invite blocks: the Appointment widened by its
-- Travel Buffers (data-model.md#appointments). One definition, shared by the
-- invite payload and the update trigger.
begin;
select plan(2);

select tests.as_owner();
select tests.at('2026-03-10 09:00+02');
insert into public.appointments (
  title, starts_at, ends_at, buffer_before_minutes, buffer_after_minutes
) values ('Physiotherapy', '2026-03-12 10:00+02', '2026-03-12 10:45+02', 20, 30);

reset role;
select results_eq(
  $$ select w.starts_at, w.ends_at
     from public.appointments a, app.invite_window(a) w $$,
  $$ values ('2026-03-12 09:40+02'::timestamptz, '2026-03-12 11:15+02'::timestamptz) $$,
  'the window is the start less the before-buffer to the end plus the after-buffer'
);

select tests.as_owner();
select throws_ok(
  $$ select app.invite_window(a) from public.appointments a $$,
  '42501', null,
  'the owner''s session cannot call it directly'
);
reset role;

select * from finish();
rollback;
