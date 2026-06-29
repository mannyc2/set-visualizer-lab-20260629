import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import { setDisplayStyles } from "../../../src/venn/setStyles"
import { testEffect } from "../helpers/effectTest"

describe("Venn set display styles", () => {
  testEffect("defines visible metadata for A, B, and C", () =>
    Effect.sync(() => {
      expect(Object.keys(setDisplayStyles).sort()).toEqual(["A", "B", "C"])

      const strokes = Object.values(setDisplayStyles).map((style) => style.stroke)
      expect(new Set(strokes).size).toBe(3)
      for (const stroke of strokes) {
        expect(stroke).toMatch(/^#[0-9a-f]{6}$/i)
      }
    })
  )
})
