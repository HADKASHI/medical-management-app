# react/accessibility

**Axis:** Can every user perceive, reach and operate this UI, including with a keyboard,
a screen reader, zoom, or reduced motion?

**Harm:** Inaccessible UI shuts some users out completely, and it is a legal and
reputational risk. These defects are invisible to developers who use a mouse.

**Applies when:** the diff adds or changes JSX that renders UI.

**Signals:**
- interactive behavior on elements that aren't interactive (click handlers on divs),
  and whether keyboard and focus work
- controls, images, icons and regions without an accessible name
- form fields without labels; errors not announced or not tied to their field
- focus management when content appears, disappears or moves (dialogs, menus, routes)
- information carried by color, position or motion alone
- ARIA that contradicts or duplicates native semantics

**Not this lens:** visual design choices that don't affect access.

**Severity:** `must_fix` for UI that a keyboard or screen-reader user cannot operate;
`consider` for degraded but usable.

**Bias:** permissive.

**Cap:** 5
