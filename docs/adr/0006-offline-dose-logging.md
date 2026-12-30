# Doses can be logged offline through a queue on the device

The app used to be read-only offline, because reminders and Missed marking happen on the server and queued writes would conflict with them. We reverse that for Doses only: Taken, Skip, All taken and logging an As Needed Dose work without a connection, for 7 days after the last one. A Dose is the one thing the owner must record at the moment it happens, wherever they are. Snooze, Restocks, Stock Counts and every edit still need the network.

- **One path.** Every Answer, online or offline, is saved on the device first, sent while the app is open, and deleted only when the server confirms or refuses it. A second path for "online" would leave weak signal, where the phone says it is online but requests fail, uncovered.
- **The server decides.** The device never applies a domain rule: it sends what was tapped and when. Postgres accepts or refuses it and works out the stock change, so [ADR 0004](0004-domain-logic-in-postgres-with-outbox.md) stands. The device can list Doses that come due while it is offline because the server gave it the next 7 days of them in advance.
- **The tap time counts, not the arrival time.** It becomes the taken time, and it is what the Confirmation Window and other devices' Answers are compared with. The result therefore doesn't depend on which device connects first.
- **The first tap wins** when devices disagree. We considered letting Taken beat Skipped, since a pill once taken stays taken, but chose the simpler rule. The cost: a Skip followed by a later Taken on another device stays skipped, and the owner is told.
- **A later Stock Count already includes the Dose**, so a Dose taken before a count but sent after it doesn't reduce stock again. The owner is told.
- **Nothing is dropped silently.** An Answer that is refused, loses to another device or leaves stock alone becomes a message that stays until the owner closes it.

The costs we accept: iPhones have no background sync for web apps, so Answers wait until the app is next opened and the server may keep sending Reminders until then. Unsent Answers are lost if the app is deleted or the phone is lost. Saved medical data stays readable on an unlocked phone for 7 days without a connection instead of 1.

The rules are in [stack.md](../spec/stack.md#offline-dose-logging) and [data-model.md](../spec/data-model.md#answers).
