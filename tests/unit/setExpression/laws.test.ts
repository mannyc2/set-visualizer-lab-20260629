import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import { selectedMasks } from "../../../src/setExpression/evaluate"
import { formatExpression } from "../../../src/setExpression/format"
import { parseSetExpression } from "../../../src/setExpression/parser"
import type { MembershipMask } from "../../../src/setExpression/types"
import { testEffect } from "../helpers/effectTest"

const masksFor = (input: string): Effect.Effect<ReadonlyArray<MembershipMask>, unknown> =>
  parseSetExpression(input).pipe(Effect.map(selectedMasks))

const assertEquivalent = (left: string, right: string): Effect.Effect<void, unknown> =>
  Effect.gen(function*() {
    expect(yield* masksFor(left)).toEqual(yield* masksFor(right))
  })

describe("set expression laws", () => {
  testEffect("selects each exact Venn region", () =>
    Effect.gen(function*() {
      const exactRegions: ReadonlyArray<readonly [string, ReadonlyArray<MembershipMask>]> = [
        ["Aᶜ ∩ Bᶜ ∩ Cᶜ", [0]],
        ["A ∩ Bᶜ ∩ Cᶜ", [1]],
        ["Aᶜ ∩ B ∩ Cᶜ", [2]],
        ["A ∩ B ∩ Cᶜ", [3]],
        ["Aᶜ ∩ Bᶜ ∩ C", [4]],
        ["A ∩ Bᶜ ∩ C", [5]],
        ["Aᶜ ∩ B ∩ C", [6]],
        ["A ∩ B ∩ C", [7]]
      ]

      for (const [expression, expected] of exactRegions) {
        expect(yield* masksFor(expression)).toEqual(expected)
      }
    })
  )

  testEffect("satisfies boolean algebra laws over all masks", () =>
    Effect.gen(function*() {
      yield* assertEquivalent("A ∪ B", "B ∪ A")
      yield* assertEquivalent("A ∩ B", "B ∩ A")
      yield* assertEquivalent("(A ∪ B) ∪ C", "A ∪ (B ∪ C)")
      yield* assertEquivalent("(A ∩ B) ∩ C", "A ∩ (B ∩ C)")
      yield* assertEquivalent("(A ∪ B)ᶜ", "Aᶜ ∩ Bᶜ")
      yield* assertEquivalent("(A ∩ B)ᶜ", "Aᶜ ∪ Bᶜ")
      yield* assertEquivalent("A \\ B", "A ∩ Bᶜ")
      yield* assertEquivalent("A △ B", "(A \\ B) ∪ (B \\ A)")
      yield* assertEquivalent("A ∪ ∅", "A")
      yield* assertEquivalent("A ∩ Ω", "A")
      yield* assertEquivalent("A ∪ Aᶜ", "Ω")
      yield* assertEquivalent("A ∩ Aᶜ", "∅")
    })
  )

  testEffect("round-trips aliases through canonical notation", () =>
    Effect.gen(function*() {
      const aliases = [
        "A or B",
        "A cap B",
        "not C",
        "(A or B) and not C",
        "A symmetric difference B",
        "A except B"
      ]

      for (const input of aliases) {
        const ast = yield* parseSetExpression(input)
        const canonical = formatExpression(ast)
        expect(yield* masksFor(canonical)).toEqual(selectedMasks(ast))
      }
    })
  )
})
