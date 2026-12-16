# react/state-ownership

**Axis:** Does each piece of state have one owner, at the lowest level that needs it,
with everything else derived from it?

**Harm:** Duplicated or misplaced state goes out of sync, causes extra renders, and
spreads one decision over many components so every change touches all of them.

**Applies when:** the diff adds or changes state, context, stores, or props passed
between components.

**Signals:**
- state that copies props or other state, or that could be computed during render
- the same fact stored in two places (two components, component and store, store and URL)
- state held far above or below the components that use it; props passed through layers
  that don't use them
- context or a global store used for state that is local, or local state that several
  distant components need
- server data kept in client state by hand where the repo uses a data-fetching layer
- state reset or preserved unintentionally because of component identity and keys

**Not this lens:** effects and render purity (that is `render-purity`).

**Severity:** `must_fix` when copies can already disagree visibly; `consider` otherwise.

**Bias:** permissive about duplicated sources of truth; strict about placement opinions.

**Cap:** 5
