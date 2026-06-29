import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import type { ExpressionParseError } from "../../../src/setExpression/errors"
import type { MembershipMask } from "../../../src/setExpression/types"
import {
  defaultOverlayColorCandidates,
  defaultOverlayStyle,
  makeOverlay,
  type OverlayEntry
} from "../../../src/state/overlays"
import { colorDistance } from "../../../src/venn/colors"
import { composeMaskColorTable } from "../../../src/venn/draw"
import type { OverlayRenderModel } from "../../../src/venn/types"
import { testEffect } from "../helpers/effectTest"

const renderOverlays = (overlays: ReadonlyArray<OverlayEntry>): ReadonlyArray<OverlayRenderModel> =>
  overlays.map((overlay) => ({
    masks: overlay.masks,
    color: overlay.color,
    opacity: overlay.opacity,
    visible: overlay.visible
  }))

const addOverlay = (
  overlays: ReadonlyArray<OverlayEntry>,
  input: string,
  id: string
): Effect.Effect<ReadonlyArray<OverlayEntry>, ExpressionParseError> =>
  makeOverlay(input, overlays, id).pipe(
    Effect.map((overlay) => [...overlays, overlay])
  )

const createSequence = (
  inputs: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<OverlayEntry>, ExpressionParseError> => {
  let effect: Effect.Effect<ReadonlyArray<OverlayEntry>, ExpressionParseError> = Effect.succeed([])
  for (let index = 0; index < inputs.length; index += 1) {
    const input = inputs[index]
    effect = effect.pipe(
      Effect.flatMap((overlays) => addOverlay(overlays, input, `test-${index}`))
    )
  }
  return effect
}

describe("overlay default styles", () => {
  testEffect("assigns distinct first-pass styles inside the manual UI opacity range", () =>
    Effect.gen(function*() {
      const overlays = yield* createSequence(["A", "B", "C"])

      expect(new Set(overlays.map((overlay) => overlay.color)).size).toBe(3)
      for (const overlay of overlays) {
        expect(overlay.opacity).toBeGreaterThanOrEqual(0.15)
        expect(overlay.opacity).toBeLessThanOrEqual(0.9)
      }
    })
  )

  testEffect("chooses an overlapping style that visibly changes newly selected masks", () =>
    Effect.gen(function*() {
      const existing = yield* createSequence(["A", "B"])
      const before = composeMaskColorTable(renderOverlays(existing))
      const next = yield* makeOverlay("A cap B", existing, "intersection")
      const after = composeMaskColorTable(renderOverlays([...existing, next]))
      const selectedDistances = next.masks.map((mask) => colorDistance(before[mask], after[mask]))

      expect(Math.min(...selectedDistances)).toBeGreaterThanOrEqual(35)
      expect(next.masks).toEqual([3, 7] satisfies ReadonlyArray<MembershipMask>)
    })
  )

  testEffect("ignores hidden overlays when avoiding immediate color reuse", () =>
    Effect.gen(function*() {
      const overlays = yield* createSequence(["A"])
      const hidden = { ...overlays[0], visible: false }
      const styleWithHidden = defaultOverlayStyle([2], [hidden])
      const styleWithoutExisting = defaultOverlayStyle([2], [])

      expect(styleWithHidden).toEqual(styleWithoutExisting)
    })
  )

  testEffect("hydrates the same expression order with deterministic styles", () =>
    Effect.gen(function*() {
      const first = yield* createSequence(["A", "B", "A cap B", "not C"])
      const second = yield* createSequence(["A", "B", "A cap B", "not C"])

      expect(first.map((overlay) => ({ color: overlay.color, opacity: overlay.opacity }))).toEqual(
        second.map((overlay) => ({ color: overlay.color, opacity: overlay.opacity }))
      )
    })
  )

  testEffect("assigns a safe default style to an empty expression", () =>
    Effect.gen(function*() {
      const overlays = yield* createSequence(["empty"])
      const empty = overlays[0]

      expect(empty.masks).toEqual([])
      expect(defaultOverlayColorCandidates).toContain(empty.color)
      expect(empty.opacity).toBeGreaterThanOrEqual(0.15)
      expect(empty.opacity).toBeLessThanOrEqual(0.9)
    })
  )
})
