import * as HttpClient from "@effect/platform/HttpClient"
import * as HttpClientResponse from "@effect/platform/HttpClientResponse"
import { describe, expect, test } from "bun:test"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import { loadExampleCatalog } from "../../../src/effect/exampleCatalog"

const makeHttpLayer = (body: string, status = 200) =>
  Layer.succeed(HttpClient.HttpClient)(
    HttpClient.make((request) =>
      Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(body, {
            status,
            headers: { "content-type": "application/json" }
          })
        )
      )
    )
  )

describe("example catalog", () => {
  test("loads and canonicalizes valid JSON", async () => {
    await Effect.runPromise(
      Effect.gen(function*() {
      const examples = yield* loadExampleCatalog
      expect(examples).toEqual([
        {
          title: "Intersection",
          description: "Elements in both A and B.",
          expressions: ["A ∩ B"]
        }
      ])
      }).pipe(
        Effect.provide(
          makeHttpLayer(JSON.stringify({
            version: 1,
            examples: [
              {
                title: "Intersection",
                description: "Elements in both A and B.",
                expressions: ["A cap B"]
              }
            ]
          }))
        )
      )
    )
  })

  test("fails typed on invalid JSON shape", async () => {
    await Effect.runPromise(
      Effect.gen(function*() {
        const error = yield* Effect.flip(loadExampleCatalog)
        expect(error._tag).toBe("ExampleCatalogError")
      }).pipe(Effect.provide(makeHttpLayer(JSON.stringify({ version: 1, examples: [{}] }))))
    )
  })

  test("fails typed when an example expression is not accepted by the parser", async () => {
    await Effect.runPromise(
      Effect.gen(function*() {
        const error = yield* Effect.flip(loadExampleCatalog)
        expect(error._tag).toBe("ExampleCatalogError")
      }).pipe(
        Effect.provide(
          makeHttpLayer(JSON.stringify({
            version: 1,
            examples: [
              {
                title: "Bad",
                description: "Invalid expression.",
                expressions: ["at least one of A, B, C occurs"]
              }
            ]
          }))
        )
      )
    )
  })

  test("fails typed on non-2xx HTTP status", async () => {
    await Effect.runPromise(
      Effect.gen(function*() {
        const error = yield* Effect.flip(loadExampleCatalog)
        expect(error._tag).toBe("ExampleCatalogError")
      }).pipe(Effect.provide(makeHttpLayer(JSON.stringify({ message: "nope" }), 500)))
    )
  })
})
