# Pack: typescript

**Activates when:** the diff changes `.ts`, `.tsx`, `.mts` or `.cts` files, or
`tsconfig*.json`.

**Lenses:**
| Lens | Run when the diff contains |
|------|----------------------------|
| `typescript/type-soundness` | any TypeScript code |
| `typescript/async-lifecycle` | promises, `async`/`await`, callbacks, timers, streams, event listeners |
| `typescript/module-boundaries` | new or changed imports/exports, new modules, `tsconfig` changes |
| `typescript/idioms` | any TypeScript code |

**Tooling to respect:** look at `tsconfig*.json` (`strict` and related flags) and lint
config (`eslint.config.*`, `.eslintrc*`, `biome.json`). Lenses don't report what the
configured compiler or linter already enforces; when a relevant check is off, a lens may
suggest enabling it.
