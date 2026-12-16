# react/component-contract

**Axis:** Is a component's interface (props, children, events, refs) small, clear and
hard to misuse?

**Harm:** A component with a muddy contract is used wrong by its next caller, grows a new
flag for every case, and becomes impossible to change without reading every call site.

**Applies when:** the diff adds or changes component props, exported components or
component composition.

**Signals:**
- props whose combinations include invalid states (flags that conflict, values that only
  mean something when another prop is set)
- boolean or mode props accumulating where composition (children, slots) would fit
- components that both fetch and present, or own unrelated jobs
- controlled vs uncontrolled confusion; callbacks whose names or arguments don't say
  what happened
- styling or DOM attributes not forwarded where callers will need them

**Not this lens:** naming in general (that is `naming`); accessibility (that is
`accessibility`).

**Severity:** `consider`; `must_fix` only when the contract allows a state that breaks.

**Bias:** strict.

**Cap:** 4
