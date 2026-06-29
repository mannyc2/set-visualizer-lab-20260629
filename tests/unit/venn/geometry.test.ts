import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import { selectedMasks } from "../../../src/setExpression/evaluate"
import { parseSetExpression } from "../../../src/setExpression/parser"
import {
  defaultCircleLayout,
  defaultRegionSamples,
  membershipMaskForPoint,
  moveCircle,
  regionBoundaryMargin
} from "../../../src/venn/geometry"
import { testEffect } from "../helpers/effectTest"

describe("Venn geometry", () => {
  testEffect("has stable samples for all eight membership regions", () =>
    Effect.sync(() => {
      for (const sample of defaultRegionSamples) {
        expect(membershipMaskForPoint(defaultCircleLayout, sample.point)).toBe(sample.mask)
        expect(regionBoundaryMargin(defaultCircleLayout, sample.point)).toBeGreaterThanOrEqual(0.025)
      }
    })
  )

  testEffect("matches expression evaluation at sampled regions", () =>
    Effect.gen(function*() {
      const expression = yield* parseSetExpression("(A and B) or C")
      const selected = selectedMasks(expression)
      const selectedSet = new Set(selected)

      for (const sample of defaultRegionSamples) {
        expect(
          selectedSet.has(membershipMaskForPoint(defaultCircleLayout, sample.point)),
        ).toBe(selected.includes(sample.mask))
      }
    })
  )

  testEffect("keeps dragged circles inside the sample-space square", () =>
    Effect.sync(() => {
      const moved = moveCircle(defaultCircleLayout, "A", { x: -1, y: 2 })
      expect(moved.A.center.x).toBe(moved.A.radius)
      expect(moved.A.center.y).toBe(1 - moved.A.radius)
    })
  )
})
