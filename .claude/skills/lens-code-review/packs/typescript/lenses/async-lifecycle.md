# typescript/async-lifecycle

**Axis:** Does every asynchronous operation have an owner who awaits it, handles its
failure, and ends it when it is no longer wanted?

**Harm:** Orphaned async work fails silently, finishes in the wrong order, leaks
listeners and timers, and writes results into a world that has moved on.

**Applies when:** the diff contains promises, async functions, callbacks, timers,
streams, subscriptions or event listeners.

**Signals:**
- promises nobody awaits or returns, and their rejections
- operations that run in sequence but are independent, or in parallel but depend on
  each other
- races: a later request's result overwritten by an earlier one that finished last
- work that should stop on cancel, unmount, navigation or timeout, and whether it can
- listeners, timers, intervals and subscriptions: who removes them?
- error handling that catches too much, too little, or in the wrong place in the chain

**Not this lens:** React effect lifecycle specifically (that is `react/render-purity`
when the react pack is active).

**Severity:** `must_fix` for unhandled rejections on real paths, races that produce
wrong data, and leaks in long-lived processes or pages; `consider` otherwise.

**Bias:** permissive.

**Cap:** 5
