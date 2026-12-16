# visibility

**Axis:** Can a reader see, at the call site, everything the code depends on and
everything it does?

**Harm:** Hidden inputs and hidden effects make code behave differently from what its
caller can see. Debugging it means discovering the invisible part first.

**Applies when:** the diff adds or changes behavior (not only data, docs or formatting).

**Signals:**
- inputs that don't come through parameters: globals, ambient config, environment,
  feature flags, tenant or user context, time, randomness
- effects not implied by the name or signature: I/O, writes, network, caching, mutation
  of arguments or shared state
- waiting or timing used in place of a real condition (sleeps, fixed delays, retries
  that paper over ordering)
- blocking where the surrounding code is asynchronous
- order dependencies a caller must know but nothing enforces

**Not this lens:** effects that are clearly named and expected.

**Severity:** `must_fix` for timing fudges and blocking on request or UI paths;
`consider` for a hidden dependency or effect.

**Bias:** permissive.

**Cap:** 5
