# Work Calendar Invites carry the Appointment's Title

Invites used to always say "Personal appointment" ([ADR 0001](0001-work-calendar-via-email-invites.md)), so the work calendar showed when the owner was busy but not why. The owner wants to recognise each event there, so an invite now shows the Appointment's own Title, as the email subject and the event title. This knowingly gives up that privacy: the employer's systems, and Resend, which carries the email, can see every Title that is sent. Provider, location, notes and Visit Summary still never leave the app.

## Considered Options

- **A separate, optional work title that defaults to "Personal appointment"**: safer, because forgetting it reveals nothing, but it is a second title to fill in for every Appointment.
- **Keep the neutral title**: every event on the work calendar looks the same.

## Consequences

- A sensitive Appointment has no neutral option of its own. The owner gives it a vague Title or turns "Send to work calendar" off. The form says "Shown on your work calendar." under the Title while that is on.
- Renaming an Appointment sends an update.
- A cancellation carries the title last sent, not the current one, so it never reveals anything new.
- Appointments sent before this change were titled when Titles stayed in the app. The release sends nothing for them; each shows its Title only after its Title, time or Travel Buffer changes.
- A Title that has been sent can't be taken back: renaming the event doesn't remove earlier emails.
