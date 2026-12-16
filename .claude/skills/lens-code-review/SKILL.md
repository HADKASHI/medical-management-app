---
name: lens-code-review
description: >
  Fan-out code review with clean-context lens subagents. Use when asked to review a
  diff, PR, branch, commit or working-tree changes. The main agent detects the stacks
  in the diff, picks core lenses plus stack-pack lenses (TypeScript, React, .NET, npm),
  and spawns five fresh subagents (one per group of lenses) that see only the
  requirement, the diff and their lenses. Findings are merged, ranked and filtered; the top 10 are shown and every
  finding, with the reason its lens flagged it, is saved so nothing is regenerated.
license: MIT
---

# Lens code review

Produce the few findings a good reviewer would stop a change for, each with the reason
behind it. The idea every lens serves:

> Good code minimizes what a future developer must hold in their head to change it
> safely, and it does what the requirement asked.

## Where the files are

This skill is a folder. Every path below is relative to the folder holding this file.
If you have this file locally (installed in a repo or in `~/.claude/skills`), read the
other files from disk. If you are reading it from GitHub, fetch them from:

`https://raw.githubusercontent.com/HADKASHI/ai-utils/main/skills/lens-code-review/<path>`

| Path | What it is |
|------|------------|
| `schema.md` | lens file format, lens report format, finding format |
| `aggregation.md` | merge, rank, filter, write results |
| `lenses/*.md` | core lenses, any language |
| `packs/<stack>/pack.md` | when a stack pack activates and which lenses it brings |
| `packs/<stack>/lenses/*.md` | that pack's lenses |

Packs: `typescript`, `react`, `dotnet`, `npm`.
Core lenses: `spec-intent`, `naming`, `locality`, `changeability`, `visibility`,
`safety`, `simplicity`, `existing-helpers`.

## The one rule that matters most: clean, unbiased lens contexts

Each lens subagent judges the code as it is, against the requirement, without knowing
why the author wrote it that way. It receives exactly:

1. **The requirement**: the problem the change should solve, in the user's own words or
   copied verbatim from the issue/ticket they point to. Never your paraphrase.
2. **The diff**, as a file path.
3. **Its lens files** (one group of lenses), pasted in full.
4. The repo root, for bounded read-only reads of the current code.

It never receives, and is told never to look for:

- commit messages, `git log`, `git blame`, `git show` of commits, PR descriptions or PR
  comments (these carry the author's reasoning);
- this conversation, your impressions of the change, or a summary of it;
- any other lens's output;
- leading framing ("this looks risky", "the author says this is safe").

Spawn every lens as a **fresh** subagent. Never fork the current conversation (in
Claude Code: use the Agent tool with a general-purpose agent, never `fork`), since a
fork inherits everything above.

## Process

### 1. Get the requirement
Use what the user gave. If they point to an issue or ticket, copy its problem statement
verbatim (the problem, not the proposed solution). If there is none, ask the user once
for one or two sentences. If they decline, continue without it; `spec-intent` then
reports `no-requirement`.

### 2. Get the diff and open a run
- Range: what the user named; otherwise the working tree against the merge-base with the
  default branch (`git diff $(git merge-base HEAD origin/<default>)`), which includes
  uncommitted changes.
- Run id: `<branch>-<short head sha>`, plus `-dirty` if there are uncommitted changes.
- Create `.lens-review/<run-id>/` at the repo root. Make sure `.lens-review/` is listed
  in `.git/info/exclude` (append it if missing). That file is git's local, never-committed
  ignore list, so results stay out of source control without touching `.gitignore`.
- Write `diff.patch` and `requirement.md` into the run folder.
- If `.lens-review/<run-id>/findings.json` already exists, the review was already done
  for this exact state: reuse it (go to step 6) unless the user asks for a fresh run.

### 3. Detect stacks
Read each `packs/<stack>/pack.md` and apply its activation rule to the changed file
paths and manifests. Activate every pack whose rule matches.

### 4. Select lenses and group them
Candidates: all core lenses plus every lens of every active pack.
Skip a lens **only when it plainly cannot apply** (its pack is inactive, or the diff
contains nothing of the kind the lens's "Applies when" describes, for example only
markdown changed). When in doubt, keep it: the lens reports `not-applicable` if it finds
nothing to inspect. There is no cap on the number of lenses.

Then put the selected lenses into **exactly 5 groups**, whatever the diff. Each group is
reviewed by one subagent. Start from the family groups:

| Group | Lenses |
|-------|--------|
| `core-guard` | `spec-intent`, `visibility`, `safety` |
| `core-style` | `naming`, `locality`, `changeability`, `simplicity`, `existing-helpers` |
| `<pack>` | every selected lens of that pack, one group per active pack |

Then reach 5:
- **Fewer than 5 groups:** split the group with the most lenses into two halves, in the
  order the table and the pack list them (first half gets the extra lens). On a tie,
  split a group that is not all-strict first (`core-guard` before `core-style`). Repeat
  until there are 5. Name the halves `<group>-a`, `<group>-b`.
- **More than 5 groups:** merge the two pack groups with the fewest lenses into one
  (`<pack>+<pack>`); on a tie, take the one whose name comes later alphabetically. Never
  merge a core group. Repeat until there are 5.
- **Fewer than 5 lenses selected in total:** one lens per group; that is the only case
  with fewer than 5 subagents.

Examples:
- Core only (no pack active): `spec-intent, visibility` | `safety` | `naming, locality` |
  `changeability` | `simplicity, existing-helpers`.
- TypeScript only: `core-guard` | `core-style-a` | `core-style-b` |
  `typescript-a` (type-soundness, async-lifecycle) | `typescript-b` (module-boundaries, idioms).
- TypeScript + React + npm: `core-guard` | `core-style` | `typescript` | `react` | `npm`.
- TypeScript + React + npm + dotnet: `core-guard` | `core-style` | `react` | `dotnet` |
  `npm+typescript`.

Why groups: most of a subagent's cost is the fixed context every subagent starts with
(its system prompt and tool definitions, often 30-50k tokens), not the review. One
subagent per lens pays it once per lens. Groups keep the rule that matters most, no
reviewer sees the author's reasoning, and fix the number of subagents at 5, so every review costs about the same.
Lenses inside one group can influence each other; that is the trade-off.

#### Review modes
The 5-group review above is the **default**. Switch mode only when the user explicitly
asks for it, and write the mode and its effect at the top of `report.md` and in `run.json`.

- **Max lenses** ("max lenses", "full fan-out", "one subagent per lens", "independent
  lenses"): every selected lens gets its own subagent, no grouping. Most independent,
  about 3-4× the tokens of the default. Tell the user the subagent count before spawning.
- **Focus** ("focus on security", "only the react pack", "just accessibility and
  naming", "skip style"): run only the lenses the user named, or drop the ones they
  excluded. Map their words to lenses by each lens's **Axis**: a pack name means all its
  lenses, `core` means the 8 core lenses, `guard` means `core-guard`, `style` means
  `core-style`. A named pack runs even if its activation rule did not match. If a word
  matches no lens (for example "performance"), say so before starting and do not invent
  a lens for it. `spec-intent` stays in unless the user excluded it or named an explicit
  "only" list without it, because it is the lens that checks the requirement.
  Then group the focused lenses with the same rules: at most 5 subagents, one lens each
  when there are 5 or fewer lenses.
- Modes combine: "max lenses on the react pack" runs one subagent per React lens.

List the lenses a focus left out under "Not run (focus)" in `report.md`, so a reader
knows the review was partial. Never present a focused review as a full one.

Record the selected and skipped lenses (with a one-line reason for each skip) and the
groups in `.lens-review/<run-id>/run.json`.

### 5. Fan out
For each group, spawn a fresh subagent with the prompt below, filled in and nothing
added.

**Keep each subagent cheap:**
- **Launch all groups at once**, in parallel. (Staggering them to share a prompt cache
  was measured and gave no cache hits: each subagent's prefix is cached separately.)
- **Fewer subagents is the main saving.** Each subagent costs a fixed ~50k tokens of
  environment context before it reads the diff, so the grouping above matters far more
  than the prompt or the diff size.
- **Agent type:** use the most minimal agent your environment offers that can read and
  search files, with no write, web or other tools. In Claude Code with the `ai-utils`
  plugin installed, use its `lens-reviewer` agent; otherwise use a general-purpose
  agent. Never a fork.
- **Model:** a group whose lenses all have a **Bias** line starting with "strict" (for
  example `core-style` or its halves) may run on a lighter, cheaper model (in Claude
  Code: `sonnet`). Every other group runs on the strongest model available, because a
  miss there ships a bug.

````
You are reviewing a code change through the lenses below, one at a time. Judge the code
as it is, against the requirement. You do not know why the author made these choices,
and you must not try to find out.

## Requirement
<requirement verbatim, or: "No requirement was given.">

## The change
The diff is at: <absolute path to diff.patch>
The repository (current state) is at: <repo root>
You may read files in the repository to understand the changed code. Read only; at most
<N> file reads in total unless a lens says otherwise. Do NOT run git log, git blame or
git show on commits, and do NOT read PR descriptions, PR comments or anything under
.lens-review/ other than the diff file above.

## Your lenses
Apply each lens separately, as if it were the only one: its own axis, its own severity
rules, its own cap. A problem may appear under more than one lens only when each lens
names a different harm.

<for each lens in the group: the full text of the lens file>

## Output
<full text of the "Lens report" and "Finding" sections of schema.md>
Report a problem under a lens only when that lens's axis is what makes it harmful.
Return only a JSON array with one lens report per lens above, in the same order. No
prose before or after it.
````

Use N = 20 plus 10 per extra lens in the group, plus any lens's own budget.

### 6. Aggregate and save
Follow `aggregation.md`: validate, merge, rank, filter, then write `lenses/<lens>.json`,
`findings.json` and `report.md` into the run folder. Do not re-read the code while
aggregating: you only manipulate the lens reports.

### 7. Present
In chat, show the top 10 from `report.md` grouped as Must Fix, Consider, Questions,
then one line for folded nits, then Positive notes and lenses that found nothing to
inspect. Each item: id, `file:loc`, severity, lenses that flagged it, claim, why,
suggestion. End with the path of the run folder.

## Follow-ups (never regenerate)
Answer from the run folder:
- "why F-007", "show the rest", "show nits": read `findings.json`.
- "fix F-003": apply that one fix as unstaged edits in the working tree, then set the
  finding's `status` to `fixed` in `findings.json`. Never stage or commit.
- "drop F-005": set `status` to `dropped`.
- "re-review": only after the code changed, as a new run (new run id).

## Hard rules
- Review the change, never the person.
- Every finding needs a concrete `claim`, `why` and `suggestion`. No why, no finding.
- Same pattern in N places is one finding listing the places.
- Review and suggest only. Code changes happen only on an explicit "fix", unstaged.

## If you cannot spawn subagents
Review each group yourself, one after another, following each lens file, and before
each lens set aside your conclusions from the previous ones. Add to `run.json` and to the top
of `report.md`: "Lenses ran sequentially in one context; results are not independent."
