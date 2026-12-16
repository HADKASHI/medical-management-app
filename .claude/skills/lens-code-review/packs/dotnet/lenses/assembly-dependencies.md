# dotnet/assembly-dependencies

**Axis:** After this change, will every app that consumes the changed project still
ship and load one consistent version of each affected assembly?

**Harm:** A dependency change rarely breaks the project you edited. It breaks the apps
that reference it, at run time (`FileLoadException`, `MissingMethodException`), with no
compile error. The diff alone cannot show it.

**Applies when:** the diff changes `<PackageReference>`, `<Reference>`, `<HintPath>`,
`<ProjectReference>`, `packages.config`, `Directory.Packages.props`,
`Directory.Build.props`/`.targets`, or `<assemblyBinding>` in `app.config`/`web.config`.

**Signals:**
- package version and assembly version are different things; reason about assembly
  versions (a package 13.0.3 may ship assembly 13.0.0.0)
- consumers: projects whose `<ProjectReference>` reaches the changed project,
  transitively; the deployable ones matter (executables, web apps, test projects that run)
- what wins in each consumer's output folder: a direct reference beats a transitive one;
  otherwise the highest version wins
- binding redirects: does `oldVersion` cover the newly required version, and does
  `newVersion` equal what will actually ship?

**Method:**
1. Inventory each added, removed or changed dependency, with package and assembly
   versions.
2. Shortcut, try first: if every direct consumer already references the same assembly
   identity (name and same-or-higher assembly version, with a covering redirect where
   redirects apply), every transitive consumer already had it, because every path goes
   through one of them. Nothing new ships. Say so in `checked`, listing the consumers
   and versions.
3. Otherwise, for each deployable consumer (or each group that looks alike): does it
   already reference this assembly, at which version, what will win, and do its
   redirects cover it?
4. If the budget runs out before you can decide, say so. Do not guess.

**Not this lens:** an assembly identity every consumer already ships (a duplicate
reference, not a change; say which project already brings it); test-only projects with
no deployable consumer, unless the test run itself breaks; problems that already exist
on the base branch and that the diff neither causes nor touches (at most one `nit`,
labelled pre-existing).

**Severity:**
- `must_fix`: a consumer pins a lower version, a redirect range doesn't cover the newly
  required version, or a redirect's `newVersion` differs from what ships.
- `consider`: a second version of an assembly enters a consumer without a redirect
  (expect an MSB3277 conflict where one version silently wins); a downgrade; a floating
  version; a package already flagged vulnerable.
- `question`: consumers too many or too indirect to check within budget. Name the ones
  left unchecked and put this recipe in `suggestion`: build every deployable consumer
  in two clean worktrees (base and head, sharing one package folder); compare exit codes,
  output-folder assembly versions of the changed package and its dependency chain,
  effective binding redirects, and MSB3277/3243/3245/3836 warnings. No difference means
  nothing new ships; any difference is the finding.

**Bias:** permissive. "I found no evidence within the budget" is not "clean": unless the
shortcut held or every deployable consumer was checked, return a `question`. Put the
concrete versions in every claim.

**Budget:** at most 6 searches and 25 file reads (project files, `packages.config`,
config files). No builds, no restores.

**Cap:** 4. Group "same problem in N apps" into one finding listing the apps.
