# Several separate accounts, with no sharing and no sign-up

The specs were written for one owner. The app now has more than one account: several people can each have one, and each sees only their own data. We add no roles, sharing or admin screen. Every row already carries an `owner_id` that row-level security checks, and links between rows must stay within one owner, so separate accounts need no change to the schema, while sharing would change both. "Owner" keeps its name and means the signed-in person whose data it is.

## Considered Options

- **Sharing data between accounts**: it would need new access rules on every table, and nothing in the specs calls for it.
- **Self sign-up**: it would open a public app holding medical data to anyone. The project admin adds the few accounts by hand instead.
- **An admin screen**: the Supabase dashboard already does the job.

## Consequences

- The project admin can read every owner's data through the Supabase dashboard. Each person should know that before they get an account ([privacy-security.md](../spec/privacy-security.md#who-can-see-the-data)).
- Work Calendar Invites reach only the address the Resend account is registered on ([ADR 0005](0005-invites-from-resend-test-sender-no-domain.md)), so in practice one account can use them. Another would need a domain of our own.
- Some things stay shared by all accounts: the time zone (Asia/Jerusalem), the daily backup, which covers everyone, and its "Backup overdue" banner.

The steps are in [stack.md](../spec/stack.md#adding-an-account).
