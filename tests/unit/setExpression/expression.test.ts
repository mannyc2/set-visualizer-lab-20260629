import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import { selectedMasks } from "../../../src/setExpression/evaluate"
import { formatExpression } from "../../../src/setExpression/format"
import { parseSetExpression } from "../../../src/setExpression/parser"
import type { MembershipMask } from "../../../src/setExpression/types"
import { testEffect } from "../helpers/effectTest"

const masksFor = (input: string): Effect.Effect<ReadonlyArray<MembershipMask>, unknown> =>
  parseSetExpression(input).pipe(Effect.map(selectedMasks))

const formatted = (input: string): Effect.Effect<string, unknown> =>
  parseSetExpression(input).pipe(Effect.map(formatExpression))

describe("set expression parser", () => {
  testEffect("parses intersection aliases", () =>
    Effect.gen(function*() {
      for (const input of ["A cap B", "A intersection B", "A ∩ B", "A and B"]) {
        expect(yield* masksFor(input)).toEqual([3, 7])
      }
    })
  )

  testEffect("parses common operators", () =>
    Effect.gen(function*() {
      expect(yield* masksFor("A or B")).toEqual([1, 2, 3, 5, 6, 7])
      expect(yield* masksFor("not C")).toEqual([0, 1, 2, 3])
      expect(yield* masksFor("A \\ B")).toEqual([1, 5])
      expect(yield* masksFor("(A or B) and not C")).toEqual([1, 2, 3])
      expect(yield* masksFor("A and B and C")).toEqual([7])
      expect(yield* masksFor("empty")).toEqual([])
      expect(yield* masksFor("U")).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    })
  )

  testEffect("formats canonical mathematical notation", () =>
    Effect.gen(function*() {
      expect(yield* formatted("A or B")).toBe("A ∪ B")
      expect(yield* formatted("A cap B")).toBe("A ∩ B")
      expect(yield* formatted("not C")).toBe("Cᶜ")
      expect(yield* formatted("A and not C")).toBe("A ∩ Cᶜ")
      expect(yield* formatted("(A or B) and not C")).toBe("(A ∪ B) ∩ Cᶜ")
    })
  )

  testEffect("rejects unknown tokens and sentence-like prose", () =>
    Effect.gen(function*() {
      const badOperator = yield* Effect.flip(parseSetExpression("A maybe B"))
      expect(badOperator.message).toContain("maybe")
      expect(badOperator.position).toBe(2)

      const prose = yield* Effect.flip(parseSetExpression("at least one of A, B, C occurs"))
      expect(prose.message).toContain("at")
    })
  )

  testEffect("covers problem-set phrases as expressions", () =>
    Effect.gen(function*() {
      expect(yield* masksFor("A or B or C")).toEqual([1, 2, 3, 4, 5, 6, 7])
      expect(yield* masksFor("not (A or B or C)")).toEqual([0])
      expect(yield* masksFor("A and B and C")).toEqual([7])
      expect(yield* masksFor("A and B and not C")).toEqual([3])
      expect(
        yield* masksFor("(A and not B and not C) or (B and not A and not C) or (C and not A and not B)"),
      ).toEqual([1, 2, 4])
    })
  )
})
