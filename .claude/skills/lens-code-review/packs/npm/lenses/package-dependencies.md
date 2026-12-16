# npm/package-dependencies

**Axis:** After this change, will every app and package that installs this one resolve
a working, consistent, safe set of dependencies?

**Harm:** Dependency changes rarely break the package you edited. They break consumers
and builds elsewhere, at install or run time, with no compile error in the diff.

**Applies when:** the diff changes a package manifest, lockfile or registry config.

**Signals:**
- what was added, removed, upgraded or downgraded, and whether the lockfile changed
  consistently with the manifest (or changed without it)
- major-version jumps and what they break for this code
- peer dependency ranges: will hosts satisfy them? Does the change create a second copy
  of a singleton library (React, a router, a state store, a polyfill) in a bundle?
- dependency vs devDependency vs peerDependency placement: does it ship to consumers
  who need it, and only them?
- workspaces: does one workspace now need a different version than its siblings?
- ranges that float wider than the repo usually allows, git or URL dependencies,
  install scripts from new packages
- `engines`, `type` (ESM/CJS), `exports` and `main` changes that change how consumers
  load this package

**Not this lens:** version choices that don't affect behavior or consumers.

**Severity:** `must_fix` for a consumer that will fail to install, build or load;
`consider` for duplicate singletons, wrong placement or risky ranges; `question` when
consumers can't be checked within budget, naming the ones left unchecked.

**Bias:** permissive. Never call a dependency change safe without saying what you
checked.

**Budget:** at most 6 searches and 25 file reads in the repo (manifests, lockfiles,
workspace configs). No installs or builds.

**Cap:** 4
