import * as Clipboard from "@effect/platform-browser/Clipboard"
import * as Context from "effect/Context"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { buildShareUrl, decodeUrlProgram, encodeUrlProgram, type UrlProgramInput } from "./urlState"

export interface BrowserNavigationErrorFields {
  readonly message: string
  readonly cause: unknown
}

export class BrowserNavigationError extends Data.TaggedError("BrowserNavigationError")<BrowserNavigationErrorFields> {
  static make(fields: BrowserNavigationErrorFields): BrowserNavigationError {
    return new BrowserNavigationError(fields)
  }
}

const navigationError = (message: string) => (cause: unknown): BrowserNavigationError =>
  BrowserNavigationError.make({ message, cause })

export interface BrowserNavigation {
  readonly readSearch: Effect.Effect<string, BrowserNavigationError>
  readonly readHref: Effect.Effect<string, BrowserNavigationError>
  readonly readPathname: Effect.Effect<string, BrowserNavigationError>
  readonly replacePathSearch: (pathSearch: string) => Effect.Effect<void, BrowserNavigationError>
}

export const BrowserNavigation = Context.GenericTag<BrowserNavigation>("BrowserNavigation")

export const BrowserNavigationLive = Layer.succeed(BrowserNavigation)({
  readSearch: Effect.try({
    try: () => window.location.search,
    catch: navigationError("Unable to read URL search")
  }),
  readHref: Effect.try({
    try: () => window.location.href,
    catch: navigationError("Unable to read current URL")
  }),
  readPathname: Effect.try({
    try: () => window.location.pathname,
    catch: navigationError("Unable to read current path")
  }),
  replacePathSearch: (pathSearch) =>
    Effect.try({
      try: () => window.history.replaceState(null, "", pathSearch),
      catch: navigationError("Unable to replace URL state")
    })
})

export const readInitialProgram = Effect.gen(function*() {
  const navigation = yield* BrowserNavigation
  const search = yield* navigation.readSearch
  return yield* decodeUrlProgram(search)
})

export const replaceProgramUrl = Effect.fn("replaceProgramUrl")(function*(program: UrlProgramInput) {
  const navigation = yield* BrowserNavigation
  const pathname = yield* navigation.readPathname
  const search = encodeUrlProgram(program)
  yield* navigation.replacePathSearch(`${pathname}${search}`)
})

export const copyProgramUrl = Effect.fn("copyProgramUrl")(function*(program: UrlProgramInput) {
  const navigation = yield* BrowserNavigation
  const clipboard = yield* Clipboard.Clipboard
  const href = yield* navigation.readHref
  yield* clipboard.writeString(buildShareUrl(href, program))
})
