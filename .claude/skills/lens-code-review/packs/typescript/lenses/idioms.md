# typescript/idioms

**Axis:** Does the code go with the grain of TypeScript and its ecosystem, or fight it?

**Harm:** Code that fights the grain surprises readers, defeats the compiler and
editor tooling, and re-solves problems the language already solved.

**Applies when:** the diff contains TypeScript code.

**Signals:**
- a language feature that exists for exactly this, unused (unions and narrowing,
  discriminated unions, `satisfies`, readonly, optional chaining, utility types)
- patterns the ecosystem has moved away from (namespaces in app code, classes used as
  bags of static functions, enums where a union of literals would do, depending on the
  repo's own choice)
- hand-rolled versions of what the standard library provides
- booleans or loose strings modeling a state that a union would make explicit

**Not this lens:** anything a more specific lens owns. The repository's own conventions
win: read the lint config and any convention docs (CONTRIBUTING, CLAUDE.md, AGENTS.md)
and don't flag what the repo does deliberately.

**Severity:** `consider` at most; `nit` for small things.

**Bias:** strict. When unsure, drop it.

**Cap:** 4
