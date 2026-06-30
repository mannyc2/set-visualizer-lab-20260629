# Plan 002: Collapse the Legend as a Layout-Neutral Overlay

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report; do not improvise. When done, update the status row for this plan in `plans/README.md` unless a reviewer tells you they maintain the index.
>
> **Drift check (run first)**:
>
> ```sh
> git diff --stat 3f9894b..HEAD -- src/App.tsx src/styles.css tests/e2e/venn.spec.ts
> git diff --stat 3f9894b -- src/App.tsx src/styles.css tests/e2e/venn.spec.ts
> ```
>
> This plan was written against commit `3f9894b` while `src/App.tsx`, `src/styles.css`, and `tests/e2e/venn.spec.ts` already had uncommitted changes from the current redesign and Plan 001. If the live code no longer matches the "Current state" excerpts below, treat that as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: MED
- **Depends on**: none; starts from the current worktree after Plan 001
- **Category**: direction
- **Planned at**: commit `3f9894b`, 2026-06-29

## Why this matters

The current legend implementation still participates in layout. Wide desktop uses a second grid column for the legend, and constrained desktop inserts the opened legend into the grid below the canvas. That conflicts with the new product requirement: the legend should be collapsible/hideable and should overlay the visual stage without shifting the visualization at all.

The hard cutover is to make the legend a layout-neutral overlay controlled by the existing legend toggle. Opening, closing, or growing the legend content must not change the canvas bounding box. It is acceptable for the open overlay to cover part of the visual stage because the user can hide it; the regression to prevent is layout movement.

## Current state

Relevant files:

- `src/App.tsx` - owns `DiagramLegend`, the legend open state, the legend toggle button, and the visual-stage markup.
- `src/styles.css` - owns the current static rail/constrained fallback layout.
- `tests/e2e/venn.spec.ts` - has Playwright coverage for current legend layout, but the existing legend tests assert the old "rail/no overlap" contract and must be replaced.

Current `DiagramLegend` already accepts an open flag:

```tsx
// src/App.tsx:466-475
const DiagramLegend = ({
  hoveredRegion,
  isOpen,
  overlays
}: {
  readonly hoveredRegion: MembershipMask | null
  readonly isOpen: boolean
  readonly overlays: ReadonlyArray<OverlayEntry>
}) => (
  <aside className={isOpen ? "diagram-legend is-open" : "diagram-legend"} aria-label="Diagram legend">
```

Current app state starts the legend closed and toggles it locally:

```tsx
// src/App.tsx:527-533
const [copied, setCopied] = useState(false)
const [parseError, setParseError] = useState<string | null>(null)
const [hydrated, setHydrated] = useState(false)
const [hoveredRegion, setHoveredRegion] = useState<MembershipMask | null>(null)
const [isLegendOpen, setIsLegendOpen] = useState(false)
const [isSymbolPanelOpen, setIsSymbolPanelOpen] = useState(false)
```

```tsx
// src/App.tsx:707-709
const onToggleLegend = useCallback(() => {
  setIsLegendOpen((isOpen) => !isOpen)
}, [])
```

Current visual-stage markup places the toggle and legend as grid children after the canvas slot:

```tsx
// src/App.tsx:925-947
<section className="visual-panel" aria-label="Venn diagram">
  <div className="visual-stage">
    <div className="visual-canvas-slot">
      <VennCanvas
        circles={circles}
        isRegionOverlayListed={isRegionOverlayListed}
        onAddRegion={onAddRegionOverlay}
        onHoverRegion={setHoveredRegion}
        overlays={overlays}
        setCircles={setCircles}
      />
    </div>
    <button
      aria-label={isLegendOpen ? "Hide diagram legend" : "Show diagram legend"}
      className="icon-button legend-toggle-button"
      onClick={onToggleLegend}
      title={isLegendOpen ? "Hide diagram legend" : "Show diagram legend"}
      type="button"
    >
      {isLegendOpen ? <PanelRightClose aria-hidden="true" size={16} /> : <PanelRightOpen aria-hidden="true" size={16} />}
    </button>
    <DiagramLegend hoveredRegion={hoveredRegion} isOpen={isLegendOpen} overlays={overlays} />
  </div>
</section>
```

Current CSS makes the legend static by default and hides the toggle by default:

```css
/* src/styles.css:486-502 */
.diagram-legend {
  position: static;
  display: grid;
  gap: 9px;
  width: min(100%, 360px);
  max-height: min(38vh, 390px);
  overflow: auto;
  border: 1px solid rgba(149, 160, 170, 0.46);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 12px 28px rgba(28, 38, 48, 0.14);
  padding: 9px;
}

.legend-toggle-button {
  display: none;
}
```

Current constrained desktop still inserts the opened legend into layout:

```css
/* src/styles.css:662-680 */
@media (min-width: 821px) and (max-width: 1039px) {
  .visual-stage {
    overflow: auto;
  }

  .legend-toggle-button {
    display: inline-grid;
  }

  .diagram-legend {
    display: none;
    width: min(100%, 390px);
    max-height: min(30vh, 240px);
  }

  .diagram-legend.is-open {
    display: grid;
  }
}
```

Current wide desktop intentionally creates a legend rail:

```css
/* src/styles.css:682-695 */
@media (min-width: 1040px) {
  .visual-stage {
    grid-template-columns: minmax(0, 1fr) clamp(220px, 20vw, 250px);
    align-items: center;
    justify-items: center;
    gap: 18px;
  }

  .diagram-legend {
    align-self: center;
    width: 100%;
    max-height: calc(100dvh - 56px);
  }
}
```

Current tests that must be replaced because they encode the old contract:

```ts
// tests/e2e/venn.spec.ts:347-361
test("desktop legend uses a rail and does not overlap the canvas", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Desktop rail behavior is not the mobile contract.")
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto("/")

  const canvasBox = await page.getByTestId("venn-canvas").boundingBox()
  const legendBox = await page.getByRole("complementary", { name: "Diagram legend" }).boundingBox()
  ...
  expect(legendBox.x).toBeGreaterThanOrEqual(canvasBox.x + canvasBox.width + 8)
  expect(boxesOverlap(canvasBox, legendBox)).toBe(false)
})
```

```ts
// tests/e2e/venn.spec.ts:364-397
test("constrained desktop legend expands without covering the canvas", async ({ page }, testInfo) => {
  ...
  await expect(legend).toBeHidden()
  await expect(toggle).toBeVisible()
  ...
  await toggle.click()
  ...
  expect(boxesOverlap(openCanvasBox, openLegendBox)).toBe(false)
})
```

Repo conventions to follow:

- Use React function components and local state in `src/App.tsx`; do not introduce global state for legend visibility.
- Use direct `lucide-react/dist/esm/icons/*.mjs` imports, matching the existing `PanelRightOpen` and `PanelRightClose` imports.
- Prefer CSS-driven layout over JavaScript measurement. `VennCanvas` already has `ResizeObserver` for its own shell; do not add another measurement system for the legend.
- Keep the current Effect boundaries. Do not change `src/effect/*`, parser modules, URL serialization, or Venn drawing code.
- Treat this as a hard cutover from Plan 001's rail/no-overlap decision. Do not keep the rail as a fallback.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Install | `bun install --frozen-lockfile` | exit 0 |
| Typecheck | `bun run typecheck` | exit 0, no TypeScript errors |
| Unit tests | `bun run test:run` | exit 0, all unit tests pass |
| Focused E2E | `bun run e2e -- --project=chromium --grep "legend"` | exit 0, legend layout tests pass |
| Full E2E | `bun run e2e` | exit 0, Chromium and mobile projects pass |
| Build | `bun run build` | exit 0 |

## Scope

In scope:

- `src/App.tsx`
- `src/styles.css`
- `tests/e2e/venn.spec.ts`
- `plans/README.md` status row only, after implementation

Out of scope:

- `src/effect/*`
- `src/setExpression/*`
- `src/venn/*`
- `src/state/*`
- `README.md`, unless a human explicitly asks for docs
- Reintroducing saved programs, old share UI, or any removed legacy panel layout
- Preserving Plan 001's "legend rail" or "legend must not overlap canvas" acceptance criteria

## Git workflow

- Work on the current branch unless the operator asks for a new branch.
- Do not commit, push, or open a PR unless explicitly instructed.
- Before editing, run `git status --short` and preserve existing user changes. At plan time, the in-scope source files already had uncommitted changes.

## Steps

### Step 1: Make the legend toggle accessible and authoritative

In `src/App.tsx`, keep the existing `isLegendOpen` state and `onToggleLegend` callback. Make the toggle the single control for showing/hiding the legend on every viewport, not just constrained desktop.

Add an id/relationship between the toggle and legend. The exact implementation can be simple:

```tsx
const diagramLegendId = "diagram-legend"
```

Then pass that id to `DiagramLegend` and add button state:

```tsx
<button
  aria-controls={diagramLegendId}
  aria-expanded={isLegendOpen}
  aria-label={isLegendOpen ? "Hide diagram legend" : "Show diagram legend"}
  ...
>
```

Update `DiagramLegend` to accept `id` and render it on the `<aside>`. Either keep the `is-open` class pattern or add `hidden={!isOpen}`. If you use `hidden`, confirm the open state still gives Playwright a visible complementary landmark.

**Verify**: `bun run typecheck` -> exit 0.

### Step 2: Convert the legend from rail/panel layout to an absolute overlay

In `src/styles.css`, remove the layout-flow legend behavior:

- Do not let `.diagram-legend` be `position: static`.
- Do not let `.diagram-legend` consume a grid row or column in `.visual-stage`.
- Remove the `@media (min-width: 1040px)` two-column rail contract.
- Remove the constrained desktop rule that makes `.visual-stage` scroll and inserts `.diagram-legend.is-open` as a normal grid child.

Target CSS contract:

- `.visual-stage` remains the positioning container: `position: relative`.
- `.visual-canvas-slot` owns the normal-flow visualization area and stays centered.
- `.legend-toggle-button` is visible at all viewport widths and is absolutely positioned in the visual stage, for example top/right.
- `.diagram-legend` is absolutely positioned near the toggle, hidden by default, and visible only when `.is-open`.
- Opening/closing the legend changes only overlay paint, not grid tracks, panel dimensions, canvas slot dimensions, or canvas position.

Suggested CSS shape; adjust exact spacing to fit the existing design:

```css
.visual-stage {
  position: relative;
  display: grid;
  width: 100%;
  min-height: 62vh;
  align-content: center;
  justify-items: center;
  gap: 0;
  overflow: hidden;
  padding: 16px;
}

.legend-toggle-button {
  position: absolute;
  top: 20px;
  right: 20px;
  z-index: 4;
  display: inline-grid;
}

.diagram-legend {
  position: absolute;
  top: 64px;
  right: 20px;
  z-index: 3;
  display: none;
  width: min(300px, calc(100% - 40px));
  max-height: min(58vh, 420px);
  overflow: auto;
  ...
}

.diagram-legend.is-open {
  display: grid;
}
```

Keep desktop height rules for `.app-shell`, `.visual-panel`, and `.visual-stage`, but do not add a second desktop legend column. On small screens, use the same absolute overlay model with smaller offsets and width, for example `right: 12px`, `top: 58px`, and `width: min(360px, calc(100% - 24px))`.

**Verify**: `bun run typecheck` -> exit 0.

### Step 3: Replace the old Playwright legend assertions with layout-shift assertions

In `tests/e2e/venn.spec.ts`, remove or rewrite these old tests:

- `desktop legend uses a rail and does not overlap the canvas`
- `constrained desktop legend expands without covering the canvas`

Add a helper near `boxesOverlap` or replace `boxesOverlap` if it becomes unused:

```ts
const expectBoxesWithin = (actual: ElementBox, expected: ElementBox, tolerance = 1): void => {
  expect(Math.abs(actual.x - expected.x)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.y - expected.y)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.width - expected.width)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.height - expected.height)).toBeLessThanOrEqual(tolerance)
}
```

Add a desktop test for the open/close contract:

```ts
test("legend overlay toggles without moving the canvas", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Desktop viewport coupling is the regression this covers.")
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto("/")

  const canvas = page.getByTestId("venn-canvas")
  const toggle = page.getByRole("button", { name: "Show diagram legend" })
  const legend = page.getByRole("complementary", { name: "Diagram legend" })
  const before = await canvas.boundingBox()
  expect(before).not.toBeNull()
  if (before === null) return

  await expect(legend).toBeHidden()
  await expect(toggle).toBeVisible()
  await expect(toggle).toHaveAttribute("aria-expanded", "false")

  await toggle.click()
  await expect(page.getByRole("button", { name: "Hide diagram legend" })).toHaveAttribute("aria-expanded", "true")
  await expect(legend).toBeVisible()
  await expect.poll(() => legend.evaluate((node) => getComputedStyle(node).position)).toBe("absolute")

  const open = await canvas.boundingBox()
  expect(open).not.toBeNull()
  if (open === null) return
  expectBoxesWithin(open, before)

  await page.getByRole("button", { name: "Hide diagram legend" }).click()
  await expect(legend).toBeHidden()
  const closed = await canvas.boundingBox()
  expect(closed).not.toBeNull()
  if (closed === null) return
  expectBoxesWithin(closed, before)
})
```

Add a constrained-width test around 900px because the current implementation shifts the grid there:

```ts
test("constrained desktop legend overlay does not change canvas geometry", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Constrained desktop fallback is wider than the mobile project.")
  await page.setViewportSize({ width: 900, height: 700 })
  await page.goto("/")

  const canvas = page.getByTestId("venn-canvas")
  const before = await canvas.boundingBox()
  expect(before).not.toBeNull()
  if (before === null) return

  await page.getByRole("button", { name: "Show diagram legend" }).click()
  await expect(page.getByRole("complementary", { name: "Diagram legend" })).toBeVisible()
  const after = await canvas.boundingBox()
  expect(after).not.toBeNull()
  if (after === null) return
  expectBoxesWithin(after, before)
})
```

Do not assert that the legend and canvas never overlap; overlap is allowed by the new requirement as long as the legend can be hidden and never changes visualization geometry.

**Verify**: `bun run e2e -- --project=chromium --grep "legend"` -> exit 0.

### Step 4: Prove dynamic legend content still does not move the canvas

Extend one of the new legend tests, or add a third focused test, to add enough overlays to make the legend scroll while open. Reuse the expression list from the existing `desktop canvas remains centered when sidebar content grows` test:

```ts
for (const expression of [
  "A",
  "B",
  "C",
  "A cap B",
  "A cap C",
  "B cap C",
  "A or B",
  "A or C",
  "B or C",
  "A and B and C",
  "not A",
  "not B",
  "not C",
  "sample space",
  "empty"
]) {
  await input.fill(expression)
  await page.getByRole("button", { name: "Add", exact: true }).click()
}
```

With the legend open, compare the canvas box before and after adding these overlays. The expected result is the same bounding box within 1px tolerance. This catches accidental reintroduction of normal-flow legend layout.

**Verify**: `bun run e2e -- --project=chromium --grep "legend|desktop canvas"` -> exit 0.

### Step 5: Run the full verification gate

Run the full checks after the focused tests pass:

```sh
bun run typecheck
bun run test:run
bun run e2e
bun run build
```

All commands must exit 0.

## Test plan

- Replace rail/no-overlap Playwright tests with open/close layout-shift tests.
- Cover at least two desktop widths: wide desktop around `1280x720` and constrained desktop around `900x700`.
- Add or extend a legend test so a large overlay list appears while the legend is open; the canvas bounding box must remain unchanged.
- Keep existing parser, canvas pixel, URL state, region hover/add, and mobile overflow coverage.
- No unit tests are needed for CSS-only layout unless the component state shape changes beyond the existing `isLegendOpen` boolean.

## Done criteria

All must hold:

- [ ] A visible toggle can show and hide the diagram legend on wide desktop, constrained desktop, and mobile-size layouts.
- [ ] The open legend is `position: absolute` or otherwise removed from normal layout flow.
- [ ] Opening and closing the legend does not change `[data-testid="venn-canvas"]` bounding box by more than 1px at `1280x720`.
- [ ] Opening the legend does not change the canvas bounding box by more than 1px at `900x700`.
- [ ] Adding many overlays while the legend is open does not change the canvas bounding box by more than 1px.
- [ ] Playwright tests no longer assert the old desktop legend rail/no-overlap contract.
- [ ] `bun run typecheck` exits 0.
- [ ] `bun run test:run` exits 0.
- [ ] `bun run e2e` exits 0.
- [ ] `bun run build` exits 0.
- [ ] No files outside the in-scope list are modified, except ignored build/test artifacts.

## STOP conditions

Stop and report back if:

- `src/App.tsx` no longer has `isLegendOpen`, `onToggleLegend`, `DiagramLegend`, and the visual-stage markup shown above.
- The fix appears to require JavaScript measuring the legend or canvas to maintain layout stability.
- The fix requires changing canvas drawing, geometry, parser, URL serialization, Effect services, or overlay state semantics.
- A human reviewer says the legend must both be a layout-neutral overlay and never cover any part of the canvas at all; that is a new product constraint and needs a separate design decision.
- Playwright cannot run because browsers are not installed; report the missing dependency instead of weakening tests.
- A verification command fails twice after a reasonable fix attempt.

## Maintenance notes

This plan deliberately reverses the rail/no-overlap direction from Plan 001 because the new requirement is layout neutrality. Future legend changes should preserve the invariant that legend visibility and legend content size do not affect canvas geometry. Reviewers should scrutinize CSS media queries: any `grid-template-columns`, `grid-template-rows`, `position: static`, or normal-flow display rule for `.diagram-legend` can reintroduce the bug even if screenshots look acceptable.
