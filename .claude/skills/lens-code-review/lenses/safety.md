# safety

**Axis:** What can fail here on realistic input, and is the behavior on failure chosen
on purpose?

**Harm:** Unchosen failure behavior is the default behavior: a crash in the wrong place,
or worse, a silent wrong result that spreads.

**Applies when:** the diff adds or changes behavior.

**Signals:**
- values that may be absent, empty, out of range or malformed, then used as if not
- every boundary where outside data enters (input, files, network, storage, other teams)
- failures that are caught and swallowed, or turned into a default that hides them
- partial work left behind when a step in the middle fails
- concurrent access to shared state
- untrusted input reaching queries, commands, paths, markup or deserialization

**Not this lens:** guards against states that provably cannot occur.

**Severity:** `must_fix` when realistic data breaks it or a failure is hidden;
`consider` when failure is possible but unlikely or contained; `question` when you
can't tell from the code whether the value can be absent.

**Bias:** permissive. A missed safety issue ships a bug.

**Cap:** 5
