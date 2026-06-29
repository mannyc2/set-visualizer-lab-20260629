import * as Clipboard from "@effect/platform-browser/Clipboard"
import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import {
  BrowserNavigation,
  copyProgramUrl,
  readInitialProgram,
  replaceProgramUrl
} from "../../../src/effect/browserServices"
import { defaultCircleLayout } from "../../../src/venn/geometry"
import { testEffect } from "../helpers/effectTest"

const makeBrowserTestLayer = (state: {
  href: string
  search: string
  pathname: string
  replaced: string
  copied: string
}) => Layer.mergeAll(
  Layer.succeed(BrowserNavigation)({
    readSearch: Effect.sync(() => state.search),
    readHref: Effect.sync(() => state.href),
    readPathname: Effect.sync(() => state.pathname),
    replacePathSearch: (pathSearch) => Effect.sync(() => {
      state.replaced = pathSearch
    })
  }),
  Layer.succeed(Clipboard.Clipboard)(
    Clipboard.make({
      read: Effect.die("clipboard read not used"),
      readString: Effect.succeed(""),
      write: () => Effect.void,
      writeString: (text) => Effect.sync(() => {
        state.copied = text
      })
    })
  )
)

describe("browser service operations", () => {
  testEffect("decodes the initial URL program from navigation", () => {
    const state = {
      href: "https://example.test/?v=1&e=A+or+B",
      search: "?v=1&e=A+or+B&e=A+cap+B",
      pathname: "/",
      replaced: "",
      copied: ""
    }

    return Effect.gen(function*() {
      const program = yield* readInitialProgram
      expect(program.expressions.map((expression) => expression.canonical)).toEqual(["A ∪ B", "A ∩ B"])
    }).pipe(Effect.provide(makeBrowserTestLayer(state)))
  })

  testEffect("replaces only the path and query string", () => {
    const state = {
      href: "https://example.test/app#old",
      search: "",
      pathname: "/app",
      replaced: "",
      copied: ""
    }

    return Effect.gen(function*() {
      yield* replaceProgramUrl({ expressions: ["A ∩ B"], circles: defaultCircleLayout })
      expect(state.replaced).toBe("/app?v=1&e=A+%E2%88%A9+B")
    }).pipe(Effect.provide(makeBrowserTestLayer(state)))
  })

  testEffect("copies an absolute share URL and clears stale hashes", () => {
    const state = {
      href: "https://example.test/app#stale",
      search: "",
      pathname: "/app",
      replaced: "",
      copied: ""
    }

    return Effect.gen(function*() {
      yield* copyProgramUrl({ expressions: ["Aᶜ"], circles: defaultCircleLayout })
      expect(state.copied).toBe("https://example.test/app?v=1&e=A%E1%B6%9C")
    }).pipe(Effect.provide(makeBrowserTestLayer(state)))
  })

  testEffect("fails through the existing typed URL error path", () => {
    const state = {
      href: "https://example.test/?c=A:9,9,9",
      search: "?v=1&c=A:9,9,9",
      pathname: "/",
      replaced: "",
      copied: ""
    }

    return Effect.gen(function*() {
      const error = yield* Effect.flip(readInitialProgram)
      expect(error._tag).toBe("UrlStateError")
    }).pipe(Effect.provide(makeBrowserTestLayer(state)))
  })
})
