import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import type { MembershipMask } from "../../../src/setExpression/types"
import { membershipMasks } from "../../../src/setExpression/types"
import { assertEveryMaskHasPixels, defaultCircleLayout, defaultRegionSamples, normalizedToCanvas } from "../../../src/venn/geometry"
import { countPixelsByMask, maskAtPixel, rasterizeMembershipMasks, selectedPixelCount } from "../../../src/venn/raster"
import { testEffect } from "../helpers/effectTest"

describe("Venn rasterizer", () => {
  testEffect("classifies sampled pixels into the expected regions", () =>
    Effect.sync(() => {
      const raster = rasterizeMembershipMasks(defaultCircleLayout, 600, 420)
      for (const sample of defaultRegionSamples) {
        const point = normalizedToCanvas(sample.point, raster.viewport)
        expect(maskAtPixel(raster, Math.floor(point.x), Math.floor(point.y))).toBe(sample.mask)
      }
    })
  )

  testEffect("keeps every canonical region renderable", () =>
    Effect.sync(() => {
      const raster = rasterizeMembershipMasks(defaultCircleLayout, 600, 420)
      const counts = countPixelsByMask(raster)
      expect(assertEveryMaskHasPixels(counts)).toBe(true)
      for (const mask of membershipMasks) {
        expect(counts.get(mask) ?? 0).toBeGreaterThanOrEqual(200)
      }
    })
  )

  testEffect("counts selected overlay pixels from masks instead of path guesses", () =>
    Effect.sync(() => {
      const raster = rasterizeMembershipMasks(defaultCircleLayout, 600, 420)
      const intersection = new Set<MembershipMask>([3, 7])
      const union = new Set<MembershipMask>([1, 2, 3, 5, 6, 7])

      expect(selectedPixelCount(raster, union)).toBeGreaterThan(selectedPixelCount(raster, intersection))
      expect(selectedPixelCount(raster, intersection)).toBeGreaterThan(0)
    })
  )
})
