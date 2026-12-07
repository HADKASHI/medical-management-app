# Invites are sent from Resend's test sender, with no domain of our own

Work Calendar Invites go out through the Resend HTTP API from Resend's built-in sender `onboarding@resend.dev`, and the app has no domain of its own. Resend only lets that sender deliver to the Resend account's own address, so the production Resend account is registered on the owner's work address. That address is exactly where invites need to go. The Copilot calendar instruction in work Outlook is scoped to `onboarding@resend.dev`. A proof of concept in the real work mailbox ([#33](https://github.com/HADKASHI/medical-management-app/issues/33)) showed that Exchange treats the message as a meeting request and that Copilot applies it with no clicks: `METHOD:REQUEST` was accepted, a higher `SEQUENCE` moved the meeting without a duplicate, and `METHOD:CANCEL` removed it. This replaces the plan for one `.com` at Cloudflare Registrar with a `cal.` sending subdomain. That plan cost about US$10.50/year plus DNS setup, which buys nothing the invites need. No free subdomain host was usable: deSEC has suspended free sign-ups, and the others are slow to approve or have poor mail reputation.

## Considered Options

- **Own `.com` with a `cal.` subdomain, SPF, DKIM and DMARC**: the original plan. It is fully under our control and keeps the Resend account on a personal address, but it costs money and needs DNS setup for no gain in what invites can do.
- **Free subdomain (deSEC `dedyn.io`, eu.org, is-a.dev, FreeDNS)**: deSEC sign-ups are suspended, eu.org approval takes weeks, and the shared hosts have poor reputation with corporate mail filters.
- **Mailgun raw MIME**: not needed, because Resend's attachment form is already treated as an invite.

## Consequences

- The Resend account depends on the work mailbox. It needs 2FA, and the employer's systems can see Resend's account emails. Losing the job also ends the need for invites.
- The keepalive Worker's alert email can only go to the work address, from the same sender.
- We rely on a sender Resend offers for testing. If Resend limits it, the fallback is to buy a `.com`, verify a `cal.` subdomain in Resend, change the `from` address, and re-scope the Copilot instruction. No other part of the app changes.
- There are no DNS records, no SPF/DKIM/DMARC of our own, and the frontend is served from its `*.workers.dev` address.
