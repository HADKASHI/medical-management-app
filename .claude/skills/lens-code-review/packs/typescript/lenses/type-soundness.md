# typescript/type-soundness

**Axis:** Do the types tell the truth about the values that actually flow at runtime?

**Harm:** When types lie, the compiler approves code that fails at runtime, and every
later reader and caller trusts a false contract. TypeScript's safety is only as good as
its weakest unchecked claim.

**Applies when:** the diff contains TypeScript code.

**Signals:**
- places where the checker is told to stop checking (any, non-null assertions, casts,
  ignore/expect-error comments, overly loose index signatures)
- boundaries where unchecked data becomes typed (network, storage, parsing, URL and
  form input, third-party untyped libraries, message events)
- types wider than the values (strings where a closed set flows, optional fields that
  are always present) or narrower than the values (fields assumed present that can be
  missing)
- states that the type allows but the domain forbids, or that the domain has but the
  type cannot express
- exhaustiveness: a closed set handled without the compiler noticing when a case is added

**Not this lens:** naming and style of type declarations; type cleverness that is sound
(that is `simplicity` or `idioms`).

**Severity:** `must_fix` for a lie that reaches runtime on a realistic path (typically
an unvalidated boundary); `consider` for one contained locally or likely to rot.

**Bias:** permissive.

**Cap:** 5
