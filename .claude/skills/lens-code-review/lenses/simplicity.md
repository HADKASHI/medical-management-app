# simplicity

**Axis:** Is there a simpler way to get exactly the same behavior?

**Harm:** Every layer and parameter costs reading time for every future reader. If it
compresses nothing, that cost buys nothing.

**Applies when:** the diff adds code (not only deletions, data or docs).

**Signals:**
- layers, wrappers or indirection that only pass a call through
- generality (type parameters, options, strategies, factories) with a single concrete use
- code that restates what a language or library feature already does
- state or steps that could be derived instead of maintained

**Not this lens:** abstractions that compress a real concept; simplifications that would
change behavior or make the code less clear.

**Severity:** `consider` at most. Never `must_fix` for simplicity alone.

**Bias:** strict. A false positive here is pure noise. When unsure, drop it.

**Cap:** 5
