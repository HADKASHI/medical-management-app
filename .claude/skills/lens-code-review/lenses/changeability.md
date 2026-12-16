# changeability

**Axis:** For a realistic next change, how many places must change together?

**Harm:** When one decision is spread over many places, every future change is a hunt,
and a missed spot becomes a bug.

**Applies when:** the diff adds or changes structure, cases, configuration keys, data
shapes or call chains.

**Signals:**
- the most likely next changes to this code (add a case, rename a field, change a rule):
  how many places would each touch, and could it have been one?
- the same literal, key or status code used as shared meaning across sites
- callers reaching deep into another unit's internals instead of asking it
- a closed set of cases handled with no single place to add the next case

**Not this lens:** coupling inherent to the feature; changes nobody would realistically
make.

**Severity:** `consider`; name the concrete future change and its fan-out in `why`.

**Bias:** strict.

**Cap:** 5
