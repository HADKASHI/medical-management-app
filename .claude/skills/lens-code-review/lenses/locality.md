# locality

**Axis:** Does each piece of knowledge live in one place?

**Harm:** Knowledge copied into several places drifts. The next change updates one copy,
misses another, and the copies quietly disagree.

**Applies when:** the diff adds logic, rules, mappings, literals or data shapes.

**Signals:**
- the same rule, computation or mapping written more than once within the diff
- logic in the diff that restates something an object it already holds exposes
- a rule split so that understanding it needs reading several distant places

**Not this lens:** symbols that duplicate existing shared code elsewhere in the repo
(that is `existing-helpers`); how many places a future change touches (that is
`changeability`).

**Severity:** `consider`; `must_fix` only when copies already disagree.

**Bias:** strict about abstraction: two things that look alike but mean different things
are not duplication, and a one-off does not need extracting.

**Cap:** 5
