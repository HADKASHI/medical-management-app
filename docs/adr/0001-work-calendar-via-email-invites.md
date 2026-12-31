# Work calendar via email invites, not Microsoft Graph

Appointments must block the owner's work free/busy, but the work Microsoft 365 tenant won't let users register apps or consent to calendar access, and IT won't approve one. So the backend emails standard iCalendar invites (`METHOD:REQUEST`/`CANCEL`, a stable UID per appointment, an increasing SEQUENCE) to the work address. A Copilot calendar instruction in the owner's Outlook, scoped to the app's sender address, accepts them automatically. Invites carried the neutral title "Personal appointment" until [ADR 0008](0008-invites-carry-the-title.md); they now carry the Appointment's Title, and its other details stay in the app.

## Considered Options

- **Microsoft Graph on the work calendar**: blocked; the tenant needs admin consent and the account can't register apps.
- **ICS feed subscription**: read-only, separate overlay calendar, refreshes every few hours to over a day, and doesn't block free/busy.
- **Graph on a personal Outlook.com calendar**: real-time, but doesn't block work free/busy.

## Consequences

- The app needs a stable sender (the Copilot rule is scoped to it) and an email-sending service. It uses Resend's test sender with no domain of our own; see [ADR 0005](0005-invites-from-resend-test-sender-no-domain.md).
- The app can't tell whether an invite was accepted. If the Copilot instruction is removed or changes behaviour, invites just wait in the inbox for a manual accept.
- Updates (higher `SEQUENCE`) and cancellations (`METHOD:CANCEL`) are applied through the instruction. A proof of concept in work Outlook confirmed this before the build ([#33](https://github.com/HADKASHI/medical-management-app/issues/33)), and the invite slices re-check it with the app's own messages.
