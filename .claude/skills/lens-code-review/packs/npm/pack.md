# Pack: npm

**Activates when:** the diff changes `package.json`, `package-lock.json`,
`npm-shrinkwrap.json`, `yarn.lock`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `bun.lock*`
or `.npmrc`.

**Lenses:**
| Lens | Run when the diff contains |
|------|----------------------------|
| `npm/package-dependencies` | any of the files above |

Always run it when the pack is active. Dependency changes look like noise and are easy
to skip by mistake.
