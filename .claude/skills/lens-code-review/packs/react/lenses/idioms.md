# react/idioms

**Axis:** Does the code go with the grain of React, or fight it?

**Harm:** Code that fights React's model surprises readers, defeats its tooling, and
breaks under features React assumes (concurrent rendering, strict mode, compilation).

**Applies when:** the diff contains components or hooks.

**Signals:**
- imperative DOM manipulation or refs where declarative rendering would do
- logic reuse that ignores custom hooks, or hooks used conditionally or in loops
- memoization added without a measured or obvious need, or missing where identity is
  part of a contract
- list keys that aren't stable identities
- patterns React has moved away from in the version the repo uses

**Not this lens:** anything a more specific react lens owns. The repository's own
conventions win: read the lint config and any convention docs (CONTRIBUTING, CLAUDE.md,
AGENTS.md) and don't flag what the repo does deliberately.

**Severity:** `consider` at most; `nit` for small things.

**Bias:** strict. When unsure, drop it.

**Cap:** 4
