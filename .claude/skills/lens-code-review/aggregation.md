# Aggregation: validate, merge, rank, filter, save

Done by the main agent over the lens reports only. Do not re-read the code here: the
moment you re-reason about the code you bring it back into context and lose the point
of the fan-out.

A lens is **permissive** or **strict** according to the first word of its **Bias** line.

## 1. Validate
- Each group subagent returns a JSON array of lens reports; split it into one report per
  lens. A lens missing from the array counts as a failed report for that lens.
- A report that is not valid JSON, has no `checked`, or has findings missing a required
  field: re-run that lens once. If it fails again, record it as `failed` in `run.json`.
- Drop findings with no concrete `claim`, `why` or `suggestion`.
- Save every report as returned to `lenses/<lens id with / replaced by __>.json`.

## 2. Merge: same spot AND same problem
Merge findings into one only when they point at the same place (same file, same symbol
or overlapping lines) **and** describe the same underlying problem: the same root cause,
fixed by the same change. One spot can hold several problems. For example, one effect
can have wrong dependencies, no cleanup and no error handling: those are three findings,
not one.

A merged finding has:
- `lenses`: every lens that flagged it. Several lenses agreeing is a signal that it is
  real.
- `severity`: if any **permissive** lens said `must_fix`, it is `must_fix`. Otherwise
  the severity most of the flagging lenses gave; on a tie, the higher one. A single
  strict lens cannot raise a finding on its own.
- `confidence`: the highest.
- `why`: keep each lens's `why`, keyed by lens. Do not blend them.
- `suggestion`: the union, deduplicated, ordered by the confidence of the lens that gave it.

## 3. Rank
Sort by, in order:
1. severity: `must_fix`, then `consider`, then `question`, then `nit`;
2. within a severity, by `confidence × (1 + 0.25 × (number_of_lenses − 1))`.

Severity always comes first, so a serious finding that only one lens can see (an
accessibility blocker, a dependency break) is never pushed down by a minor finding that
many lenses happened to notice. Lens count only orders findings of the same severity.

## 4. Filter
Filtering only decides what is shown. Every finding is still saved.
- `must_fix`: always shown.
- Otherwise the confidence floor is 0.6, lowered to 0.4 if any permissive lens flagged
  it, raised to 0.7 if only strict lenses flagged it.
- Same pattern in several files: one finding listing the places.

## 5. Save
Assign ids `F-001`, `F-002`, ... in rank order across all findings, shown or not.

`findings.json`:
```json
{
  "run": "feature-cart-3f2a91c",
  "base": "<merge-base sha>",
  "head": "<head sha>",
  "dirty": false,
  "requirement": "verbatim",
  "lenses": { "<lens id>": { "status": "reviewed", "checked": "..." } },
  "findings": [
    {
      "id": "F-001",
      "shown": true,
      "status": "open",
      "lenses": ["react/render-purity", "visibility"],
      "file": "...", "loc": "...",
      "severity": "must_fix", "confidence": 0.85,
      "claim": "...",
      "why": { "react/render-purity": "...", "visibility": "..." },
      "suggestion": ["..."],
      "trade_off": "...", "spec_violation": "..."
    }
  ]
}
```
`status` is `open`, `fixed` or `dropped`; follow-ups update it in place.

`report.md`, readable:
1. Header: run id, range, lenses run, lenses not applicable, lenses skipped or failed.
2. **Top 10**: the first 10 shown findings that are not nits, grouped as Must Fix,
   Consider, Questions. Each: id, `file:loc`, severity, lenses, claim, why (per lens),
   the first suggestion (note how many more are in `findings.json`), trade-off if any.
3. **Nits**: one line ("6 nits: F-014, F-017, ...") followed by the list.
4. **More findings**: every other finding, shown or hidden, in rank order.
5. **Positive notes**: `checked` lines of lenses that reviewed and found nothing.
6. **Not applicable**: each such lens with its one-line reason.

## The rule
The goal is not to find everything wrong, it is to surface the few things a good
reviewer would stop the change for, with the reasons. The rest is in the file for
whoever wants it.
