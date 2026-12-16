# existing-helpers

**Axis:** Did the change create a helper, type, enum or constant that the repository
already has?

**Harm:** A second implementation of something that already exists starts a fork: the
two drift, and readers must work out which one is right.

**Applies when:** the diff declares new functions, methods, types, enums or constants.

**Signals:**
- for each new declaration, what it means (behavior, member set, value and purpose), not
  only its name
- where shared code lives in this repository (folders named like shared, common, core,
  utils, lib, constants, or what the repo's structure shows)

**Method:**
1. List up to 8 new declarations from the diff.
2. For each, search the shared areas of the repo: at most 2 searches per declaration.
3. Compare meaning: behavior and signature for functions, members for enums, value and
   context for constants.
4. Report only matches with a concrete existing target (file and symbol).

**Not this lens:** duplication inside the diff itself (that is `locality`); similar names
without the same meaning; trivial literals (0, 1, empty string, booleans) unless they
carry domain meaning.

**Severity:** `consider`; `must_fix` only when the two definitions already disagree.

**Bias:** strict. No concrete existing target, no finding.

**Budget:** at most 16 searches and 20 file reads. Stop after 3 strong findings.

**Cap:** 3
