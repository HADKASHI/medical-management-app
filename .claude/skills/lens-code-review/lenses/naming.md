# naming

**Axis:** Can a reader predict what a piece of code does from its name and signature,
and is that prediction true?

**Harm:** Readers act on names. A name that promises less, more or something else than
the code does leads the next developer to misuse it, and the bug lands far from here.

**Applies when:** the diff adds or renames functions, methods, types, variables,
parameters, files or modules, or changes what an existing named thing does.

**Signals:**
- names whose promise and behavior diverge (a getter that writes, a check that doesn't
  check, a "safe" thing that throws)
- one unit doing several jobs its name mentions only one of
- names that say nothing about intent (generic verbs, Manager/Helper/Util with no concept)
- names that describe the mechanism instead of the purpose
- an existing name whose behavior changed in the diff while the name stayed

**Not this lens:** spelling preferences when the name is accurate; casing that matches
the codebase.

**Severity:** `must_fix` when the misleading name sits on a path where misuse causes a
bug; `consider` for a failed prediction; `nit` for a vague but harmless name.

**Bias:** strict. When the name is accurate, leave it alone.

**Cap:** 5
