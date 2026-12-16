# dotnet/resource-lifetime

**Axis:** Does every resource have a clear owner that releases it exactly once, with a
lifetime that matches how it is used?

**Harm:** Leaked handles, sockets and connections exhaust the process slowly and fail
far from the cause; objects that outlive their scope hold stale state or captive
dependencies.

**Applies when:** the diff creates or holds disposables, streams, connections, clients,
or changes dependency-injection registrations.

**Signals:**
- disposables created without a disposing owner, or disposed while still in use
- clients and connections created per call where they are meant to be shared, or shared
  where they are not thread-safe
- DI lifetimes: a longer-lived service capturing a shorter-lived one
- static or cached fields holding request-, user- or tenant-scoped data
- event subscriptions that keep objects alive

**Not this lens:** async and threading correctness (that is `async-threading`).

**Severity:** `must_fix` for leaks on hot paths and captive dependencies holding
per-request data; `consider` otherwise.

**Bias:** permissive.

**Cap:** 5
