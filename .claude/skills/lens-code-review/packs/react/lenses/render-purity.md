# react/render-purity

**Axis:** Is rendering a pure function of props and state, and does every effect
synchronize with something outside React and clean up after itself?

**Harm:** Impure renders and unmanaged effects make components behave differently in
development and production, under concurrent rendering, and on re-mount: double
requests, stale data, flicker, leaks and loops.

**Applies when:** the diff contains components or hooks.

**Signals:**
- work during render that changes something (mutation, I/O, subscriptions, reading
  mutable globals or refs to decide output)
- effects used for what isn't synchronization with an outside system (computing derived
  values, responding to events, chaining state updates)
- effect dependencies that don't match what the effect reads, stale closures
- effects without cleanup for what they start (requests, subscriptions, timers,
  listeners), and results arriving after the inputs changed
- state updates that trigger the effect that set them

**Not this lens:** where state lives (that is `state-ownership`); generic promise
handling outside components (that is `typescript/async-lifecycle`).

**Severity:** `must_fix` for races producing wrong UI, loops, and leaks; `consider` for
effects that should not be effects.

**Bias:** permissive.

**Cap:** 5
