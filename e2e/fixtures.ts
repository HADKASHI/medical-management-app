import { randomUUID } from 'node:crypto';
import { test as base, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { Secret, TOTP } from 'otpauth';
import postgres from 'postgres';

export interface Owner {
  email: string;
  password: string;
  /** A current code from the owner's authenticator. */
  totpCode(): string;
}

const OWNER_EMAIL = 'user@example.com';

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (is the local Supabase stack running?)`);
  return value;
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } } as const;

/**
 * The owner's account on the local stack, set up for each test with a fresh
 * password and one verified TOTP factor. Sign-up is disabled, so it is made
 * with the admin API, as the project admin adds each account in production.
 * An existing account is reused rather than deleted, since the owner's rows
 * reference it: data from earlier tests stays, so tests use unique names.
 */
async function createOwner(): Promise<Owner> {
  const url = env('SUPABASE_URL');
  const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY'), noSession);

  const password = randomUUID();
  const { data: list, error: listError } = await admin.auth.admin.listUsers();
  if (listError) throw listError;
  const existing = list.users.find((u) => u.email === OWNER_EMAIL);
  if (existing) {
    const { error: updateError } = await admin.auth.admin.updateUserById(existing.id, {
      password,
    });
    if (updateError) throw updateError;
    const { data: factors, error: factorsError } = await admin.auth.admin.mfa.listFactors({
      userId: existing.id,
    });
    if (factorsError) throw factorsError;
    for (const factor of factors.factors) {
      const { error } = await admin.auth.admin.mfa.deleteFactor({
        userId: existing.id,
        id: factor.id,
      });
      if (error) throw error;
    }
  } else {
    const { error: createError } = await admin.auth.admin.createUser({
      email: OWNER_EMAIL,
      password,
      email_confirm: true,
    });
    if (createError) throw createError;
  }

  const owner = createClient(url, env('SUPABASE_ANON_KEY'), noSession);
  const { error: signInError } = await owner.auth.signInWithPassword({
    email: OWNER_EMAIL,
    password,
  });
  if (signInError) throw signInError;
  const { data: factor, error: enrolError } = await owner.auth.mfa.enroll({ factorType: 'totp' });
  if (enrolError) throw enrolError;

  const totp = new TOTP({ secret: Secret.fromBase32(factor.totp.secret) });
  const { error: verifyError } = await owner.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code: totp.generate(),
  });
  if (verifyError) throw verifyError;
  await owner.auth.signOut({ scope: 'local' });

  return { email: OWNER_EMAIL, password, totpCode: () => totp.generate() };
}

/** Signs the owner in through the real UI (password, then TOTP) and waits for Home. */
export async function signIn(page: Page, owner: Owner): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(owner.email);
  await page.getByLabel('Password').fill(owner.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Authentication code').fill(owner.totpCode());
  await page.getByRole('button', { name: 'Verify' }).click();
  await base.expect(page.getByRole('heading', { name: 'Medical Management' })).toBeVisible();
}

/**
 * Runs `fn` with a direct connection to the local database as `postgres`, for
 * setup the UI can't do, such as calling app.tick(). Closed afterwards.
 */
export async function withDatabase<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const sql = postgres(env('SUPABASE_DB_URL'), { max: 1, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end();
  }
}

/**
 * A medication with `quantity` pills (10 by default) and a daily Dose Time at the current minute
 * (Asia/Jerusalem), saved a minute ago; then one app.tick() makes that Dose due.
 */
export async function makeDoseDueNow(
  ownerEmail: string,
  name: string,
  quantity = 10,
): Promise<void> {
  await withDatabase(async (sql) => {
    await sql`
      with owner as (
        select id from auth.users where email = ${ownerEmail}
      ), item as (
        insert into public.stock_items (owner_id, name, kind, unit, quantity)
        select id, ${name}, 'medication', 'pill', ${quantity} from owner
        returning id, owner_id
      ), schedule as (
        insert into public.dose_schedules (owner_id, stock_item_id, pattern, effective_from, created_at)
        select owner_id, id, 'daily', (now() at time zone app.time_zone())::date, now() - interval '1 minute'
        from item
        returning id, owner_id
      )
      insert into public.dose_times (owner_id, dose_schedule_id, time_of_day, amount)
      select owner_id, id, date_trunc('minute', now() at time zone app.time_zone())::time, 1
      from schedule
    `;
    await sql`select app.tick()`;
  });
}

/**
 * For a Stock Item just created in the UI with a Dose Time at the current minute: as if it was saved
 * an hour ago, so that one app.tick() makes that Dose due.
 */
export async function backdateScheduleAndTick(name: string): Promise<void> {
  await withDatabase(async (sql) => {
    await sql`
      update public.dose_schedules s
      set created_at = s.created_at - interval '1 hour'
      from public.stock_items i
      where i.id = s.stock_item_id and i.name = ${name}
    `;
    await sql`select app.tick()`;
  });
}

export const test = base.extend<{ owner: Owner }>({
  // eslint-disable-next-line no-empty-pattern
  owner: async ({}, provide) => {
    await provide(await createOwner());
  },
});

export { expect } from '@playwright/test';
