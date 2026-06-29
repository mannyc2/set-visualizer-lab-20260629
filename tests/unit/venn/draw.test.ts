import { describe, expect, test } from "bun:test"
import type { OverlayRenderModel } from "../../../src/venn/types"
import { composeMaskColorTable, createVennRenderCache, getCachedMembershipRaster } from "../../../src/venn/draw"
import { plotColor } from "../../../src/venn/colors"
import { defaultCircleLayout, defaultRegionSamples, normalizedToCanvas } from "../../../src/venn/geometry"
import { maskAtPixel } from "../../../src/venn/raster"

const overlay = (
  masks: OverlayRenderModel["masks"],
  color: string,
  opacity: number,
  visible = true
): OverlayRenderModel => ({
  masks,
  color,
  opacity,
  visible
})

describe("Venn draw color composition", () => {
  test("leaves every mask at the plot color with no overlays", () => {
    const table = composeMaskColorTable([])

    expect(table).toHaveLength(8)
    for (const color of table) {
      expect(color).toEqual(plotColor)
    }
  })

  test("applies a single overlay only to selected masks", () => {
    const table = composeMaskColorTable([overlay([3, 7], "#000000", 0.5)])

    expect(table[1]).toEqual(plotColor)
    expect(table[3]).toEqual({ r: 127, g: 126, b: 124 })
    expect(table[7]).toEqual({ r: 127, g: 126, b: 124 })
  })

  test("composes overlapping overlays sequentially in input order", () => {
    const table = composeMaskColorTable([
      overlay([3], "#ff0000", 0.5),
      overlay([3], "#0000ff", 0.5)
    ])

    expect(table[3]).toEqual({ r: 127, g: 63, b: 190 })
  })

  test("excludes invisible overlays from the color table", () => {
    const table = composeMaskColorTable([
      overlay([1, 3, 5, 7], "#000000", 1, false),
      overlay([7], "#000000", 0.5)
    ])

    expect(table[1]).toEqual(plotColor)
    expect(table[7]).toEqual({ r: 127, g: 126, b: 124 })
  })
})

describe("Venn draw raster cache", () => {
  test("reuses the raster for the same layout and backing size", () => {
    const cache = createVennRenderCache()
    const first = getCachedMembershipRaster(defaultCircleLayout, 600, 420, cache)
    const second = getCachedMembershipRaster(defaultCircleLayout, 600, 420, cache)

    expect(second).toBe(first)
  })

  test("invalidates when backing width or height changes", () => {
    const cache = createVennRenderCache()
    const first = getCachedMembershipRaster(defaultCircleLayout, 600, 420, cache)
    const changedWidth = getCachedMembershipRaster(defaultCircleLayout, 601, 420, cache)
    const changedHeight = getCachedMembershipRaster(defaultCircleLayout, 601, 421, cache)

    expect(changedWidth).not.toBe(first)
    expect(changedHeight).not.toBe(changedWidth)
  })

  test("invalidates when a circle center changes", () => {
    const cache = createVennRenderCache()
    const first = getCachedMembershipRaster(defaultCircleLayout, 600, 420, cache)
    const moved = getCachedMembershipRaster(
      {
        ...defaultCircleLayout,
        A: {
          ...defaultCircleLayout.A,
          center: { x: 0.39, y: defaultCircleLayout.A.center.y }
        }
      },
      600,
      420,
      cache
    )

    expect(moved).not.toBe(first)
  })

  test("keeps cached raster classifications correct at known sample points", () => {
    const cache = createVennRenderCache()
    const raster = getCachedMembershipRaster(defaultCircleLayout, 600, 420, cache)
    const cachedRaster = getCachedMembershipRaster(defaultCircleLayout, 600, 420, cache)

    expect(cachedRaster).toBe(raster)
    for (const sample of defaultRegionSamples) {
      const point = normalizedToCanvas(sample.point, cachedRaster.viewport)
      expect(maskAtPixel(cachedRaster, Math.floor(point.x), Math.floor(point.y))).toBe(sample.mask)
    }
  })
})
