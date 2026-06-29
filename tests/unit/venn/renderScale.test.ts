import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import { effectiveCanvasPixelRatio, maxCanvasPixelRatio, maxCanvasPixels } from "../../../src/venn/renderScale"
import { testEffect } from "../helpers/effectTest"

describe("canvas render scale", () => {
  testEffect("caps high-DPR desktop canvases", () =>
    Effect.sync(() => {
      expect(effectiveCanvasPixelRatio(778, 662, 2)).toBe(maxCanvasPixelRatio)
    })
  )

  testEffect("keeps ordinary DPR when within the pixel budget", () =>
    Effect.sync(() => {
      expect(effectiveCanvasPixelRatio(360, 360, 1)).toBe(1)
    })
  )

  testEffect("keeps backing pixels inside the target budget when possible", () =>
    Effect.sync(() => {
      const ratio = effectiveCanvasPixelRatio(1_200, 900, 3)
      expect(Math.ceil(1_200 * ratio) * Math.ceil(900 * ratio)).toBeLessThanOrEqual(maxCanvasPixels + 2_500)
    })
  )
})
