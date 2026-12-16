# lens-code-review

A code review that fans out into lenses. Each lens is one question about the code
(does it do what was asked, do the types tell the truth, does every effect clean up).
Lenses are grouped (bug-guarding core lenses, style core lenses, one group per stack
pack) and each group is answered by a fresh subagent that sees only:

- the **requirement**: what the change should do, in your words;
- the **diff**;
- its **lenses**.

It never sees commit messages, PR descriptions, the conversation or other lenses'
results, so it judges the code without the author's reasoning.

## What you get
- In chat: the **top 10** findings, grouped Must Fix / Consider / Questions, each with
  the lens(es) that flagged it, **why** (the lens's reasoning) and a suggestion.
- On disk, in `.lens-review/<branch>-<sha>/` at your repo root: every finding (shown or
  not), each lens's raw report, the diff and the requirement. Follow-ups such as
  "why F-007", "fix F-003" or "show the rest" are answered from these files, nothing is
  regenerated.

`.lens-review/` is added to `.git/info/exclude`, git's local ignore file inside `.git/`.
Results are never committed and your `.gitignore` is not touched.

## Lenses
**Core**, for any language: spec-intent, naming, locality, changeability, visibility,
safety, simplicity, existing-helpers.

**Packs**, switched on by what the diff contains:

| Pack | Lenses |
|------|--------|
| typescript | type-soundness, async-lifecycle, module-boundaries, idioms |
| react | render-purity, state-ownership, component-contract, accessibility, idioms |
| dotnet | async-threading, resource-lifetime, assembly-dependencies, idioms |
| npm | package-dependencies |

Every review runs exactly 5 subagents: lens families stay together, and the largest group
is split (or the smallest pack groups merged) to reach 5. Ask for "max lenses" to get one
subagent per lens (about 3–4× the tokens: each subagent carries a fixed ~50k tokens of
environment context). Lens subagents run on a minimal read-only agent: the `ai-utils` plugin ships one,
`lens-reviewer`. Lenses with a strict bias may use a lighter model to save cost.

A lens runs unless it plainly can't apply. A lens with nothing to inspect reports
`not-applicable` with a one-line reason, so you can see what was checked.

## Use it
Without installing anything, tell your agent:

```
Review my changes using the lens-code-review skill from HADKASHI's ai-utils repo on GitHub.
The requirement: <what the change should do>
```

To install it in your repo (Claude Code), from the repo root:

```bash
mkdir -p .claude/skills && curl -sL https://codeload.github.com/HADKASHI/ai-utils/tar.gz/main | tar -xz -C .claude/skills --strip-components=2 ai-utils-main/skills/lens-code-review
```

**Options** (default: all applicable lenses, in 5 subagents):
- `max lenses`: one subagent per lens. Most independent, about 3–4× the tokens.
- `focus on <aspect or pack>`: only those lenses, e.g. "focus on security",
  "only the react pack", "just accessibility and naming", "skip style".

```
Review my changes using the lens-code-review skill from HADKASHI's ai-utils repo on GitHub.
Focus on the react pack. The requirement: <what the change should do>
```

See the [repo README](../../README.md) for the plugin install and other agents.

## Add a stack pack
Create `packs/<stack>/pack.md` (when it activates, which lenses run for what) and
`packs/<stack>/lenses/<lens>.md` using the lens format in [`schema.md`](schema.md).
Add the pack name to the list in `SKILL.md`. Nothing else changes.
