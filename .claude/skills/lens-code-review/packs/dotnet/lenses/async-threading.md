# dotnet/async-threading

**Axis:** Does asynchronous and concurrent code keep threads free, ordering explicit and
shared state safe?

**Harm:** Blocking on async code starves the thread pool and deadlocks under load;
unsynchronized shared state corrupts data only in production, where it is hardest to
reproduce.

**Applies when:** the diff contains async methods, tasks, threads, locks, timers or
parallel code.

**Signals:**
- synchronous waits on asynchronous work, and async work that nobody awaits
  (including `async void` outside event handlers)
- waiting on time instead of on the condition that matters
- cancellation tokens that are accepted but not passed on or honored
- shared mutable state reached from more than one thread, and what protects it
- context capture where the code runs (UI, legacy ASP.NET, library code)
- exceptions from background work: where do they go?

**Not this lens:** disposal of resources (that is `resource-lifetime`).

**Severity:** `must_fix` for blocking on request or UI paths, lost exceptions, and
unprotected shared state; `consider` otherwise.

**Bias:** permissive.

**Cap:** 5
