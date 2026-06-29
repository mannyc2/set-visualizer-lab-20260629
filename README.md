# Set Visualizer

A Bun + React + Effect visualizer for three-set Venn diagrams. It accepts free-form set expressions over `A`, `B`, and `C`, canonicalizes aliases like `A cap B` into mathematical notation, and lets each expression render as its own colored overlay.

## Run

```sh
bun install
bun run dev
```

## Expressions

Supported inputs include:

- `A cap B`, `A intersection B`, `A ∩ B`, `A and B`
- `A or B`, `A union B`, `A ∪ B`
- `not A`, `Aᶜ`, `A^c`, `A'`
- `A \ B`, `A minus B`, `A except B`
- `A △ B`, `A xor B`, `A symmetric difference B`
- `Ω`, `U`, `sample space`, `∅`, `empty`

Sentence-like prose is intentionally rejected. Inputs should be set expressions, and the UI shows the canonical notation before adding an overlay.

## URL State

Sharing is declarative:

- `v=1` marks the URL-state version.
- Repeated `e=` params store canonical expressions, for example `?v=1&e=A+%E2%88%A9+B&e=A+%E2%88%AA+B`.
- `c=` is present only after circles move, encoded as `A:x,y,r;B:x,y,r;C:x,y,r`.

There is no opaque compressed state blob.

## Saved Programs

Saved programs live in browser local storage under one versioned key. They are
local to the current browser and device; share URLs remain the portable way to
send a diagram to someone else.

## Examples

Built-in examples are loaded from `public/examples/programs.json`. Edit that
catalog to add or revise examples without changing parser code.

## Verify

```sh
bun run typecheck
bun run test:run
bun run build
bunx playwright install chromium
bun run e2e
bun run bench:venn
```

The test suite covers parser laws, URL round-tripping, deterministic Venn region samples, rasterized mask coverage, sampled canvas pixels, drag-to-URL state, mobile layout smoke checks, and repeatable canvas rendering budgets.

## Deploy

The included GitHub Pages workflow builds with Bun and computes the correct Vite `BASE_PATH` for either a user/organization Pages repo or a project Pages repo.
