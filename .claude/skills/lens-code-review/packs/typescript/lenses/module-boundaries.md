# typescript/module-boundaries

**Axis:** Do modules expose small, intentional surfaces and depend on each other in
directions that make sense?

**Harm:** Leaky or tangled modules turn every internal change into a public one, create
import cycles that break initialization order, and pull code into bundles and runtimes
where it doesn't belong.

**Applies when:** the diff adds or changes imports, exports, modules, barrel files or
TypeScript config.

**Signals:**
- exports added for one caller's convenience that expose internals
- imports that reach into another module's internals instead of its public entry
- cycles, and code that runs at import time
- dependencies pointing the wrong way (shared code importing feature code, server code
  reachable from client code, test helpers reachable from production)
- type-only imports pulling runtime code; module format or resolution settings that
  differ from what the runtime or bundler will do

**Not this lens:** duplication of existing helpers (that is `existing-helpers`).

**Severity:** `must_fix` for cycles or wrong-direction dependencies that break runtime
or bundling; `consider` for surface leaks.

**Bias:** strict.

**Cap:** 4
