import { expect, test } from "@playwright/test"

type MembershipMask = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
type SetName = "A" | "B" | "C"

interface NormalizedPoint {
  readonly x: number
  readonly y: number
}

interface CircleDefinition {
  readonly center: NormalizedPoint
  readonly radius: number
}

type CircleLayout = Record<SetName, CircleDefinition>

interface BenchOverlay {
  readonly masks: ReadonlyArray<MembershipMask>
  readonly color: string
  readonly opacity: number
  readonly visible: boolean
}

interface DrawOptions {
  readonly layout: CircleLayout
  readonly overlays: ReadonlyArray<BenchOverlay>
  readonly width: number
  readonly height: number
  readonly pixelRatio: number
  readonly cache?: unknown
}

interface DrawModule {
  readonly drawVenn: (context: CanvasRenderingContext2D, options: DrawOptions) => void
  readonly createVennRenderCache?: () => unknown
}

interface GeometryModule {
  readonly defaultCircleLayout: CircleLayout
}

interface RenderScaleModule {
  readonly effectiveCanvasPixelRatio: (width: number, height: number, devicePixelRatio: number) => number
}

interface TimingRow {
  readonly overlays: number
  readonly min: number
  readonly median: number
  readonly p95: number
  readonly max: number
}

interface LayoutTimingRow extends TimingRow {
  readonly framesOver16: number
}

interface BenchmarkResult {
  readonly cssSize: { readonly width: number; readonly height: number }
  readonly devicePixelRatio: number
  readonly effectivePixelRatio: number
  readonly backing: { readonly width: number; readonly height: number; readonly totalPixels: number }
  readonly normalRows: ReadonlyArray<TimingRow>
  readonly cachedStyleRows: ReadonlyArray<TimingRow>
  readonly layoutRows: ReadonlyArray<LayoutTimingRow>
}

const requireRow = (
  rows: ReadonlyArray<TimingRow>,
  overlays: number,
  label: string
): TimingRow => {
  const row = rows.find((candidate) => candidate.overlays === overlays)
  expect(row, `${label} row for ${overlays} overlays`).toBeDefined()
  if (row === undefined) {
    throw new Error(`Missing ${label} row for ${overlays} overlays`)
  }
  return row
}

test("drawVenn stays within repeatable browser canvas budgets", async ({ page }) => {
  await page.goto("/")

  const result = await page.evaluate(async (): Promise<BenchmarkResult> => {
    const drawPath = "/src/venn/draw.ts"
    const geometryPath = "/src/venn/geometry.ts"
    const renderScalePath = "/src/venn/renderScale.ts"
    const [drawModule, geometryModule, renderScaleModule] = await Promise.all([
      import(/* @vite-ignore */ drawPath) as Promise<DrawModule>,
      import(/* @vite-ignore */ geometryPath) as Promise<GeometryModule>,
      import(/* @vite-ignore */ renderScalePath) as Promise<RenderScaleModule>
    ])

    const width = 778
    const height = 662
    const devicePixelRatio = window.devicePixelRatio || 1
    const pixelRatio = renderScaleModule.effectiveCanvasPixelRatio(width, height, devicePixelRatio)
    const backingWidth = Math.max(1, Math.floor(width * pixelRatio))
    const backingHeight = Math.max(1, Math.floor(height * pixelRatio))
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d")
    if (context === null) {
      throw new Error("Canvas 2D context unavailable")
    }

    const overlayCounts = [0, 3, 6, 12, 24, 48]
    const maskCandidates: ReadonlyArray<ReadonlyArray<MembershipMask>> = [
      [1, 3, 5, 7],
      [2, 3, 6, 7],
      [4, 5, 6, 7],
      [3, 7],
      [1],
      [2],
      [4],
      [0],
      [1, 2, 4, 7],
      [5, 6, 7],
      [0, 3],
      [0, 7]
    ]
    const colors = ["#d64b3c", "#2474a6", "#2f8f5b", "#c47b20", "#7b5fc9", "#b13d73", "#4f6f52", "#a24f2b"]

    const makeOverlays = (count: number, variant: number): ReadonlyArray<BenchOverlay> =>
      Array.from({ length: count }, (_, index) => {
        const colorIndex = (index + variant) % colors.length
        const masks = maskCandidates[index % maskCandidates.length] ?? [7]
        return {
          masks,
          color: colors[colorIndex] ?? "#d64b3c",
          opacity: 0.42 + ((index + variant) % 5) * 0.08,
          visible: true
        }
      })

    const summarize = (overlays: number, samples: ReadonlyArray<number>): TimingRow => {
      const sorted = [...samples].sort((left, right) => left - right)
      const percentileIndex = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
      return {
        overlays,
        min: sorted[0] ?? 0,
        median: sorted[Math.floor(sorted.length / 2)] ?? 0,
        p95: sorted[percentileIndex] ?? 0,
        max: sorted[sorted.length - 1] ?? 0
      }
    }

    const draw = (overlays: ReadonlyArray<BenchOverlay>, cache?: unknown, layout: CircleLayout = geometryModule.defaultCircleLayout): void => {
      drawModule.drawVenn(context, {
        layout,
        overlays,
        width,
        height,
        pixelRatio,
        cache
      })
    }

    const measureNormal = (count: number): TimingRow => {
      const overlays = makeOverlays(count, 0)
      for (let index = 0; index < 5; index += 1) {
        draw(overlays)
      }

      const samples: Array<number> = []
      for (let index = 0; index < 25; index += 1) {
        const started = performance.now()
        draw(overlays)
        samples.push(performance.now() - started)
      }
      return summarize(count, samples)
    }

    const measureCachedStyle = (count: number): TimingRow => {
      if (drawModule.createVennRenderCache === undefined) {
        throw new Error("createVennRenderCache is required for cached style benchmarks")
      }
      const cache = drawModule.createVennRenderCache()
      draw(makeOverlays(count, 0), cache)
      for (let index = 0; index < 5; index += 1) {
        draw(makeOverlays(count, index), cache)
      }

      const samples: Array<number> = []
      for (let index = 0; index < 25; index += 1) {
        const started = performance.now()
        draw(makeOverlays(count, index), cache)
        samples.push(performance.now() - started)
      }
      return summarize(count, samples)
    }

    const measureLayoutChanging = (count: number): LayoutTimingRow => {
      if (drawModule.createVennRenderCache === undefined) {
        throw new Error("createVennRenderCache is required for layout-changing benchmarks")
      }
      const overlays = makeOverlays(count, 0)
      const cache = drawModule.createVennRenderCache()
      const samples: Array<number> = []

      for (let frame = 0; frame < 5; frame += 1) {
        draw(overlays, cache)
      }

      for (let frame = 0; frame < 40; frame += 1) {
        const offset = Math.sin((frame / 39) * Math.PI * 2) * 0.055
        const layout: CircleLayout = {
          ...geometryModule.defaultCircleLayout,
          A: {
            ...geometryModule.defaultCircleLayout.A,
            center: {
              x: geometryModule.defaultCircleLayout.A.center.x + offset,
              y: geometryModule.defaultCircleLayout.A.center.y + offset * 0.45
            }
          }
        }
        const started = performance.now()
        draw(overlays, cache, layout)
        samples.push(performance.now() - started)
      }

      const row = summarize(count, samples)
      return {
        ...row,
        framesOver16: samples.filter((sample) => sample > 16).length
      }
    }

    return {
      cssSize: { width, height },
      devicePixelRatio,
      effectivePixelRatio: pixelRatio,
      backing: {
        width: backingWidth,
        height: backingHeight,
        totalPixels: backingWidth * backingHeight
      },
      normalRows: overlayCounts.map(measureNormal),
      cachedStyleRows: [24, 48].map(measureCachedStyle),
      layoutRows: [48].map(measureLayoutChanging)
    }
  })

  console.log(JSON.stringify(result, null, 2))

  expect(result.backing.totalPixels).toBeGreaterThanOrEqual(780_000)
  expect(result.backing.totalPixels).toBeLessThanOrEqual(830_000)
  expect(result.normalRows.map((row) => row.overlays)).toEqual([0, 3, 6, 12, 24, 48])
  expect(result.cachedStyleRows.map((row) => row.overlays)).toEqual([24, 48])
  expect(result.layoutRows.map((row) => row.overlays)).toEqual([48])

  expect(requireRow(result.normalRows, 0, "normal").p95).toBeLessThanOrEqual(12)
  expect(requireRow(result.normalRows, 24, "normal").p95).toBeLessThanOrEqual(8)
  expect(requireRow(result.normalRows, 48, "normal").p95).toBeLessThanOrEqual(12)
  expect(requireRow(result.cachedStyleRows, 24, "cached style").p95).toBeLessThanOrEqual(5)
  expect(requireRow(result.cachedStyleRows, 48, "cached style").p95).toBeLessThanOrEqual(6)
  expect(requireRow(result.layoutRows, 48, "layout-changing").p95).toBeLessThanOrEqual(8)
  expect(result.layoutRows[0]?.framesOver16).toBe(0)
})
