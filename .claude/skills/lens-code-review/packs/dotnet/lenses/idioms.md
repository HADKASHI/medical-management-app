# dotnet/idioms

**Axis:** Does the code go with the grain of C# and .NET, or fight it?

**Harm:** Code that fights the platform surprises readers, defeats analyzers and the
compiler's help, and re-solves problems the framework already solved.

**Applies when:** the diff contains C#, VB or F# code.

**Signals:**
- a language or framework feature that exists for exactly this, unused (pattern
  matching, records, nullable annotations, `using` declarations, LINQ where it is clearer,
  options and configuration binding, built-in DI and logging abstractions)
- patterns the platform has moved away from in the target framework the project uses
- exceptions used for control flow, or error codes where exceptions are the convention
- hand-rolled versions of what the base class library provides

**Not this lens:** anything a more specific dotnet lens owns. The repository's own
conventions win: read `.editorconfig`, analyzer settings and any convention docs
(CONTRIBUTING, CLAUDE.md, AGENTS.md) and don't flag what the repo does deliberately.

**Severity:** `consider` at most; `nit` for small things.

**Bias:** strict. When unsure, drop it.

**Cap:** 4
