# An unanswered supply Dose is assumed used, an unanswered medication Dose is not

When a Dose gets no Answer within its 48-hour Confirmation Window, the app has to guess. A medication's Dose becomes *missed* and stock stays. A supply's becomes **Automatically Taken**: *taken* as of its due time, with stock reduced. The two Kinds are otherwise scheduled the same way, so this difference needs a reason.

It is the cost of a wrong guess. For a supply, the owner mostly wants stock to stay right without a tap each time, and an unconfirmed bandage change most likely did happen. If it didn't, the stock is off until the next Stock Count. For a medication, assuming it was taken would hide a missed Dose, which can be a health risk, so the app never claims one that wasn't confirmed.

## Considered Options

- **Missed for both**: the same rule everywhere, but a supply's stock would stay too high after every use nobody confirmed.
- **A separate status for it**: every place that counts *taken* would have to know it too. A *taken* Dose without `answered_at` already says that nobody answered.
- **A setting per item**: one more choice on every item, when Kind already gives the right answer.

## Consequences

- It is not an Answer. The owner's own Answer, tapped within the window, replaces it whenever it arrives, and stock is corrected.
- After the window only a Stock Count corrects a wrong guess.
- Stock of a supply nobody answers for lags up to 48 hours behind real use.
- Reports say "marked automatically", so a guess is never shown as something the owner confirmed.
