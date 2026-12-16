# Pack: dotnet

**Activates when:** the diff changes `.cs`, `.vb` or `.fs` files, `*.csproj`/`*.vbproj`/
`*.fsproj`, `packages.config`, `Directory.Packages.props`, `Directory.Build.props`/
`.targets`, `global.json`, `nuget.config`, or `app.config`/`web.config`.

**Lenses:**
| Lens | Run when the diff contains |
|------|----------------------------|
| `dotnet/async-threading` | `async`/`await`, `Task`, threads, locks, timers, parallel code |
| `dotnet/resource-lifetime` | disposables, streams, connections, `HttpClient`, DI registrations |
| `dotnet/assembly-dependencies` | project, package, props or binding-redirect changes |
| `dotnet/idioms` | any C#/VB/F# code |

Always run `assembly-dependencies` when a project or package file changed. Those changes
look like noise and are easy to skip by mistake.

**Tooling to respect:** `.editorconfig`, analyzers referenced in project files,
`<Nullable>` and `<TreatWarningsAsErrors>` settings. Lenses don't repeat what they
enforce.
