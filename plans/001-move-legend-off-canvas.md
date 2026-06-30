# Plan 001: Move the Desktop Legend Off the Sample Space

> **Executor instructions**: Follow this plan step by step. Run every verification command and confirm the expected result before moving to the next step. If anything in the "STOP conditions" section occurs, stop and report. When done, update the status row for this plan in `plans/README.md` unless a reviewer tells you they maintain the index.
>
> **Drift check (run first)**:
>
> ```sh
> git diff --stat 3f9894b..HEAD -- src/App.tsx src/styles.css tests/e2e/venn.spec.ts
> git diff --stat 3f9894b -- src/App.tsx src/styles.css tests/e2e/venn.spec.ts
> ```
>
> This plan was written while those three files already had uncommitted layout changes. If the live code no longer matches the "Current state" excerpts below, treat that as a STOP condition.

## Status

- **Priority**: P1
- **Effort**: M
- **Risk**: MED
- **Depends on**: none
- **Category**: direction
- **Planned at**: commit `3f9894b`, 2026-06-29

## Why this matters

The current redesign reduces the control surface, but the diagram legend is now absolutely positioned over the visual stage. That keeps the canvas large, but it covers part of the sample space and competes with the diagram. The better hard cutover is to give desktop legend content its own visual-side rail, while using a compact collapsible drawer only when the viewport cannot afford both a full square canvas and a rail.

This does not require shrinking the Venn square in the common desktop case. It does require allocating pixels somewhere: on wide screens the pixels come from unused horizontal space in the visual panel; on narrow screens the legend must collapse or the canvas must shrink.

## Current state

Relevant files:

- `src/App.tsx` - owns the `VennCanvas`, `DiagramLegend`, visual stage markup, and hover state.
- `src/styles.css` - owns the desktop/touch layout and currently places the legend over the visual stage.
- `tests/e2e/venn.spec.ts` - has Playwright coverage for canvas centering, mobile layout, and legend behavior.

Current `App.tsx` structure:

```tsx
// src/App.tsx:410-417
const DiagramLegend = ({
  hoveredRegion,
  overlays
}: {
  readonly hoveredRegion: MembershipMask | null
  readonly overlays: ReadonlyArray<OverlayEntry>
}) => (
  <aside className="diagram-legend" aria-label="Diagram legend">
```

```tsx
// src/App.tsx:804-815
<section className="visual-panel" aria-label="Venn diagram">
  <div className="visual-stage">
    <VennCanvas
      circles={circles}
      isRegionOverlayListed={isRegionOverlayListed}
      onAddRegion={onAddRegionOverlay}
      onHoverRegion={setHoveredRegion}
      overlays={overlays}
      setCircles={setCircles}
    />
    <DiagramLegend hoveredRegion={hoveredRegion} overlays={overlays} />
  </div>
</section>
```

Current CSS causing the issue:

```css
/* src/styles.css:373-386 */
.visual-stage {
  position: relative;
  display: grid;
  width: 100%;
  min-height: 62vh;
  place-items: center;
  overflow: hidden;
  padding: 16px;
}

.canvas-shell {
  position: relative;
  width: min(100%, 780px, calc(100dvh - 96px));
  max-width: 780px;
```

```css
/* src/styles.css:407-423 */
.diagram-legend {
  position: absolute;
  right: 16px;
  bottom: 16px;
  z-index: 2;
  display: grid;
  gap: 9px;
  width: min(250px, calc(100% - 32px));
  max-height: min(40vh, 390px);
  overflow: auto;
  border: 1px solid rgba(149, 160, 170, 0.46);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.82);
  backdrop-filter: blur(10px);
  box-shadow: 0 12px 28px rgba(28, 38, 48, 0.14);
  padding: 9px;
}
```

Current mobile exception:

```css
/* src/styles.css:559-564 */
.diagram-legend {
  position: static;
  width: min(100%, 360px);
  max-height: none;
  padding: 8px;
}
```

Existing regression coverage to keep and extend:

```ts
// tests/e2e/venn.spec.ts:267-308
test("desktop canvas remains centered when sidebar content grows", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Desktop viewport coupling is the regression this covers.")
  await page.setViewportSize({ width: 1280, height: 620 })
  await page.goto("/")
  ...
  expect(Math.abs(after - before)).toBeLessThanOrEqual(1)
  expect(Math.abs(after - 310)).toBeLessThanOrEqual(1)
})
```

Repo conventions to follow:

- Use React function components and local component state in `src/App.tsx`.
- Keep parser, URL-state, and browser services in Effect modules. This plan should not add new Effect services or change `src/effect/*`.
- Use direct `lucide-react/dist/esm/icons/*.mjs` imports for icons, matching existing imports in `src/App.tsx`.
- Prefer CSS-driven layout over JavaScript measurement. `VennCanvas` already uses `ResizeObserver` to fit its own shell; do not add a second measurement system unless the CSS approach fails.
- Keep the hard cutover direction. Do not reintroduce deleted saved-program UI, the old share-line, or the old canvas text label.

## Commands you will need

| Purpose | Command | Expected on success |
|---|---|---|
| Install | `bun install --frozen-lockfile` | exit 0 |
| Typecheck | `bun run typecheck` | exit 0, no TypeScript errors |
| Unit tests | `bun run test:run` | exit 0, all unit tests pass |
| Focused E2E | `bun run e2e -- --project=chromium --grep "desktop"` | exit 0, desktop layout tests pass |
| Full E2E | `bun run e2e` | exit 0, Chromium and mobile projects pass |
| Build | `bun run build` | exit 0 |

## Scope

In scope:

- `src/App.tsx`
- `src/styles.css`
- `tests/e2e/venn.spec.ts`

Out of scope:

- `src/effect/*`
- `src/setExpression/*`
- `src/venn/*`
- `src/state/*`
- `README.md`, unless a human explicitly asks for docs
- Reintroducing saved programs, the URL preview line, or any legacy panel layout

## Git workflow

- Work on the current branch unless the operator asks for a new branch.
- Do not commit, push, or open a PR unless explicitly instructed.
- Before editing, run `git status --short` and preserve existing user changes.

## Steps

### Step 1: Convert the visual stage into a canvas plus legend rail

Change `src/App.tsx` so the legend is no longer a loose sibling over an absolutely positioned stage. Keep the component names, but wrap the canvas and legend in explicit slots:

```tsx
<section className="visual-panel" aria-label="Venn diagram">
  <div className="visual-stage">
    <div className="visual-canvas-slot">
      <VennCanvas ... />
    </div>
    <DiagramLegend hoveredRegion={hoveredRegion} overlays={overlays} />
  </div>
</section>
```

The `VennCanvas` props and behavior should not change in this step. The right-click region menu can remain inside `.canvas-shell`; it is a transient contextual menu, not the persistent layout that is blocking the sample space.

**Verify**: `bun run typecheck` -> exit 0.

### Step 2: Make desktop layout non-overlapping without shrinking the common desktop canvas

In `src/styles.css`, make desktop `.visual-stage` a two-column grid where the first column centers the canvas and the second column is a legend rail. The target behavior:

- At desktop widths with enough horizontal room, `.canvas-shell` remains square and constrained by viewport height, using the existing `calc(100dvh - 96px)` cap.
- `.diagram-legend` is `position: static` on desktop, not `absolute`.
- The legend rail has a fixed or clamped width around 220-260px.
- The rail scrolls internally when overlay count grows.
- The visual panel itself remains viewport-height bounded on desktop.

Suggested CSS shape:

```css
@media (min-width: 1040px) {
  .visual-stage {
    grid-template-columns: minmax(0, 1fr) clamp(220px, 20vw, 260px);
    align-items: center;
    justify-items: center;
    gap: 18px;
  }

  .visual-canvas-slot {
    display: grid;
    width: 100%;
    min-width: 0;
    place-items: center;
  }

  .diagram-legend {
    position: static;
    align-self: center;
    width: 100%;
    max-height: calc(100dvh - 56px);
  }
}
```

Adjust exact breakpoints after checking the app, but keep the principle: wide desktop gets a non-overlay rail; narrow layouts do not squeeze the square until it becomes worse than a drawer.

**Verify**: `bun run e2e -- --project=chromium --grep "desktop"` -> exit 0.

### Step 3: Add a constrained-width collapsible legend fallback

For widths where the visual side cannot comfortably hold both the square and the rail, add a compact legend toggle. Use one local boolean state in `App` or inside `DiagramLegend`; do not add global state.

Expected behavior:

- On medium desktop/tablet widths, the legend starts collapsed as a small icon button outside the canvas edge or below the canvas, not over the sample space.
- Opening the legend displays it as an off-canvas drawer or below-canvas panel that does not cover the canvas.
- The toggle has accessible names, for example `Show diagram legend` and `Hide diagram legend`.
- Mobile can keep the current static below-canvas legend if it remains readable; if it is too tall, use the same toggle.

Use an existing lucide icon import if needed, matching the import style in `src/App.tsx`. Good candidates are `PanelRightOpen`, `PanelRightClose`, or `List`.

**Verify**: `bun run typecheck` -> exit 0.

### Step 4: Add layout assertions that prove the legend does not cover the canvas

Extend `tests/e2e/venn.spec.ts` with explicit bounding-box checks.

Add a desktop test similar to:

```ts
test("desktop legend uses a rail and does not overlap the canvas", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Desktop rail behavior is not the mobile contract.")
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto("/")

  const canvasBox = await page.getByTestId("venn-canvas").boundingBox()
  const legendBox = await page.getByLabel("Diagram legend").boundingBox()
  expect(canvasBox).not.toBeNull()
  expect(legendBox).not.toBeNull()
  if (canvasBox === null || legendBox === null) {
    return
  }

  expect(legendBox.x).toBeGreaterThanOrEqual(canvasBox.x + canvasBox.width + 8)
})
```

Also add a constrained-width test around the new breakpoint, for example 900px wide, that proves either:

- the legend is collapsed and the visible toggle does not overlap the canvas, or
- the open legend is below/beside the canvas and does not overlap the canvas bounding box.

Keep the existing `desktop canvas remains centered when sidebar content grows` test, but update the expected center only if the new rail intentionally changes horizontal centering inside the visual panel. Its vertical center assertion should remain.

**Verify**: `bun run e2e -- --project=chromium --grep "legend|desktop canvas"` -> exit 0.

### Step 5: Run the full verification gate

Run the full checks after the focused tests pass.

**Verify**:

```sh
bun run typecheck
bun run test:run
bun run e2e
bun run build
```

All commands must exit 0.

## Test plan

- Add one desktop Playwright test proving `.diagram-legend` does not geometrically overlap `[data-testid="venn-canvas"]`.
- Add one constrained-width Playwright test for the collapsible fallback.
- Keep existing tests for region hover/add behavior and mobile viewport overflow.
- Do not add unit tests for CSS-only layout unless component state is added for the toggle; Playwright is the right layer for this regression.

## Done criteria

All must hold:

- [ ] Desktop `.diagram-legend` is not `position: absolute` over `.visual-stage`.
- [ ] At 1280x720, the legend and canvas bounding boxes do not overlap.
- [ ] At a constrained width around the chosen breakpoint, the legend does not cover the canvas in either collapsed or expanded state.
- [ ] Region right-click menu behavior still works.
- [ ] `bun run typecheck` exits 0.
- [ ] `bun run test:run` exits 0.
- [ ] `bun run e2e` exits 0.
- [ ] `bun run build` exits 0.
- [ ] No files outside the in-scope list are modified, except `plans/README.md` status if the executor is asked to update it.

## STOP conditions

Stop and report back if:

- The current `src/App.tsx` no longer has `VennCanvas` and `DiagramLegend` as siblings inside `.visual-stage`.
- The fix requires changing canvas drawing, geometry, parser, URL serialization, or Effect services.
- The only workable result at 1280px wide requires making the canvas materially smaller than the current height-capped square.
- Playwright cannot run because browsers are not installed; report the missing dependency instead of rewriting tests around it.
- A verification command fails twice after a reasonable fix attempt.

## Maintenance notes

This is a layout contract, so future changes to legend content should keep the rail scrollable instead of allowing the visual panel to grow taller than the viewport. Reviewers should check bounding boxes in Playwright output, not just screenshots, because translucent overlays can look acceptable while still blocking the sample space. The context menu inside the canvas is intentionally still an overlay because it is transient and pointer-anchored; do not generalize this plan into "no popovers anywhere."
