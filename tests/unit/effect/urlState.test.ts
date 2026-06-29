import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import { buildShareUrl, decodeUrlProgram, encodeCircleLayout, encodeUrlProgram } from "../../../src/effect/urlState"
import { defaultCircleLayout, moveCircle } from "../../../src/venn/geometry"
import { testEffect } from "../helpers/effectTest"

describe("URL state", () => {
  testEffect("decodes repeated expression params and canonicalizes aliases", () =>
    Effect.gen(function*() {
      const decoded = yield* decodeUrlProgram("?v=1&e=A+or+B&e=A+cap+B")
      expect(decoded.expressions.map((expression) => expression.canonical)).toEqual(["A ∪ B", "A ∩ B"])
      expect(decoded.circles).toEqual(defaultCircleLayout)
    })
  )

  testEffect("encodes declarative params instead of compressed state blobs", () =>
    Effect.sync(() => {
      const search = encodeUrlProgram({
        expressions: ["A ∩ B", "A ∪ B"],
        circles: defaultCircleLayout
      })

      expect(search).toContain("v=1")
      expect(search).toContain("e=A+%E2%88%A9+B")
      expect(search).toContain("e=A+%E2%88%AA+B")
      expect(search).not.toContain("s=")
    })
  )

  testEffect("round-trips moved circle layout", () =>
    Effect.gen(function*() {
      const circles = moveCircle(defaultCircleLayout, "A", { x: 0.31, y: 0.47 })
      const search = encodeUrlProgram({ expressions: ["A ∩ B"], circles })
      expect(search).toContain("c=")

      const decoded = yield* decodeUrlProgram(search)
      expect(decoded.circles.A.center.x).toBe(0.31)
      expect(decoded.circles.A.center.y).toBe(0.47)
      expect(encodeCircleLayout(decoded.circles)).toBe(encodeCircleLayout(circles))
    })
  )

  testEffect("fails typed on invalid layout", () =>
    Effect.gen(function*() {
      const error = yield* Effect.flip(decodeUrlProgram("?v=1&c=A:9,9,9"))
      expect(error._tag).toBe("UrlStateError")
    })
  )

  testEffect("builds a share URL without keeping stale hashes", () =>
    Effect.sync(() => {
      const url = buildShareUrl("https://example.github.io/set/#old", {
        expressions: ["Aᶜ"],
        circles: defaultCircleLayout
      })
      expect(url).toBe("https://example.github.io/set/?v=1&e=A%E1%B6%9C")
    })
  )
})
