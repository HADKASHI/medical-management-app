# Pack: react

**Activates when:** the diff changes `.jsx` or `.tsx` files, or any `.js`/`.ts` file that
imports from `react`, and a `package.json` in the repo depends on `react`.

**Lenses:**
| Lens | Run when the diff contains |
|------|----------------------------|
| `react/render-purity` | components or hooks |
| `react/state-ownership` | state, context, stores, props passed between components |
| `react/component-contract` | new or changed component props or exported components |
| `react/accessibility` | JSX that renders UI |
| `react/idioms` | components or hooks |

**Tooling to respect:** `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y` and the
React Compiler, if configured. Lenses don't repeat what they enforce; when one is
missing and relevant, a lens may suggest adding it.
