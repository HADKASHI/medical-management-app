# spec-intent

**Axis:** Does the change do what the requirement asked, all of it and nothing contrary to it?

**Harm:** Code that is clean but solves a different problem, or part of the problem, ships
as "done". Users get wrong behavior and nobody notices until it is reported.

**Applies when:** a requirement was given. With none, return status `no-requirement`,
empty findings, and `checked` saying so. Never infer intent from the code itself: a
fabricated requirement finding is worse than none.

**Signals:**
- each distinct thing the requirement asks for: where in the diff is it done?
- cases the requirement names or clearly implies (empty, many, failure, permissions,
  boundaries) that the code handles only on the happy path
- behavior in the diff that contradicts the requirement
- changes the requirement did not ask for that alter existing behavior

**Not this lens:** code quality, structure or style when the behavior is right.

**Severity:** `must_fix` when a requirement is missing or contradicted (fill
`spec_violation`); `consider` for a partially handled case; `question` when the
requirement is ambiguous and the code picks one reading.

**Bias:** permissive. Asking is cheaper than shipping the wrong behavior.

**Cap:** 5
