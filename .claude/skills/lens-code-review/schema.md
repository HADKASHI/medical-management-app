# Formats

## Lens file

Every lens, core or pack, uses the same sections. A lens is a direction of concern, not
a list of patterns: the subagent reasons along the axis and catches cases no list
would name.

```
# <lens id>
Axis:            the single question this lens asks of the code
Harm:            what goes wrong, and for whom, when the code moves against the axis
Applies when:    what must be in the diff for this lens to have anything to inspect
Signals:         directions to probe (where violations tend to hide), not patterns
Not this lens:   concerns owned by other lenses, so lenses don't repeat each other
Severity:        what makes a finding must_fix / consider / question / nit here
Bias:            starts with "permissive" (a miss ships a bug: runs on the strongest
                 model, its must_fix always counts) or "strict" (a false positive is
                 noise: may run on a lighter model, higher confidence floor)
Budget:          optional: read limits if they differ from the default
Cap:             maximum findings
```

## Lens report

The subagent returns exactly one JSON object:

```json
{
  "lens": "typescript/type-soundness",
  "status": "reviewed",
  "checked": "One to three sentences: what in the diff this lens inspected and what it concluded, including when it found nothing.",
  "findings": []
}
```

- `lens`: the lens id, `<name>` for core lenses, `<pack>/<name>` for pack lenses.
- `status`: one of
  - `reviewed`: the lens had something to inspect (findings may be empty);
  - `not-applicable`: nothing in the diff falls under this lens; `checked` says why;
  - `no-requirement`: only `spec-intent`, when no requirement was given.
- `checked`: required for every status. A clean result must say what was checked.
- `findings`: at most the lens's cap, the most important ones, not the first ones seen.

## Finding

```json
{
  "file": "web/src/Cart.tsx",
  "loc": "useEffect in Cart, around line 42",
  "severity": "must_fix",
  "confidence": 0.85,
  "claim": "The effect fetches the cart without cleanup or cancellation.",
  "why": "Against the axis (effects must own their lifecycle): a response can arrive after cartId changed, so stale data overwrites fresh data. Harm: the cart shows another cart's items.",
  "suggestion": "Abort the request in the effect cleanup, or ignore responses whose cartId no longer matches.",
  "trade_off": "optional one-liner",
  "spec_violation": "optional: which part of the requirement is broken"
}
```

Required: `file`, `loc`, `severity`, `confidence`, `claim`, `why`, `suggestion`.

- `severity`: `must_fix` | `consider` | `question` | `nit`.
- `confidence`: 0.0 to 1.0, how sure the lens is that this is real.
- `claim`: what the code does, concretely. No "could be cleaner".
- `why`: the lens's reasoning, connecting this code to the lens's axis and naming the
  concrete harm. A finding whose `why` does not tie back to the axis is invalid.
- `suggestion`: a concrete change.
- `loc`: a symbol name and/or line, enough to find the spot.
