import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import {
  clampOpacity,
  colorDistance,
  compositeColor,
  contrastRatio,
  parseHexColor,
  plotColor,
  relativeLuminance
} from "../../../src/venn/colors"
import { testEffect } from "../helpers/effectTest"

describe("Venn colors", () => {
  testEffect("parses hex colors and preserves the invalid-color fallback", () =>
    Effect.sync(() => {
      expect(parseHexColor("#d64b3c")).toEqual({ r: 214, g: 75, b: 60 })
      expect(parseHexColor("bad")).toEqual({ r: 20, g: 20, b: 20 })
    })
  )

  testEffect("composites colors with the renderer arithmetic", () =>
    Effect.sync(() => {
      expect(compositeColor(plotColor, parseHexColor("#d64b3c"), 0.58)).toEqual({ r: 230, g: 149, b: 139 })
    })
  )

  testEffect("clamps opacity before compositing", () =>
    Effect.sync(() => {
      expect(clampOpacity(-1)).toBe(0)
      expect(clampOpacity(2)).toBe(1)
    })
  )

  testEffect("measures larger RGB distance for visibly different colors", () =>
    Effect.sync(() => {
      const near = colorDistance({ r: 100, g: 100, b: 100 }, { r: 102, g: 101, b: 99 })
      const far = colorDistance({ r: 100, g: 100, b: 100 }, { r: 214, g: 75, b: 60 })
      expect(far).toBeGreaterThan(near)
    })
  )

  testEffect("computes stable luminance and contrast ordering", () =>
    Effect.sync(() => {
      expect(relativeLuminance({ r: 0, g: 0, b: 0 })).toBeLessThan(relativeLuminance({ r: 255, g: 255, b: 255 }))
      expect(contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 })).toBeGreaterThan(contrastRatio(plotColor, { r: 255, g: 255, b: 255 }))
    })
  )
})
