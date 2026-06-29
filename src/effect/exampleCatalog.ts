import * as HttpClient from "@effect/platform/HttpClient"
import * as HttpClientResponse from "@effect/platform/HttpClientResponse"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import { canonicalizeInputExpression } from "./urlState"

export class ExampleProgram extends Schema.Class<ExampleProgram>("ExampleProgram")({
  title: Schema.String,
  description: Schema.String,
  expressions: Schema.Array(Schema.String)
}) {}

class ExampleCatalogResponse extends Schema.Class<ExampleCatalogResponse>("ExampleCatalogResponse")({
  version: Schema.Literal(1),
  examples: Schema.Array(ExampleProgram)
}) {}

export interface LoadedExampleProgram {
  readonly title: string
  readonly description: string
  readonly expressions: ReadonlyArray<string>
}

export interface ExampleCatalogErrorFields {
  readonly message: string
  readonly cause?: unknown
}

export class ExampleCatalogError extends Data.TaggedError("ExampleCatalogError")<ExampleCatalogErrorFields> {
  static make(fields: ExampleCatalogErrorFields): ExampleCatalogError {
    return new ExampleCatalogError(fields)
  }
}

const baseUrl = (): string => {
  const value = typeof import.meta.env.BASE_URL === "string" ? import.meta.env.BASE_URL : "/"
  return value.endsWith("/") ? value : `${value}/`
}

export const exampleCatalogUrl = (): string =>
  new URL(`${baseUrl()}examples/programs.json`, globalThis.location?.href ?? "http://localhost/").toString()

export const loadExampleCatalog = Effect.gen(function*() {
  const response = yield* HttpClient.get(exampleCatalogUrl()).pipe(
    Effect.mapError((cause) => ExampleCatalogError.make({ message: "Example catalog could not be fetched", cause }))
  )
  const okResponse = yield* HttpClientResponse.filterStatusOk(response).pipe(
    Effect.mapError((cause) => ExampleCatalogError.make({ message: "Example catalog request failed", cause }))
  )
  const decoded = yield* HttpClientResponse.schemaBodyJson(ExampleCatalogResponse)(okResponse).pipe(
    Effect.mapError((cause) => ExampleCatalogError.make({ message: "Example catalog could not be decoded", cause }))
  )

  return yield* Effect.forEach(decoded.examples, (example): Effect.Effect<LoadedExampleProgram, ExampleCatalogError> =>
    Effect.gen(function*() {
      const expressions = yield* Effect.forEach(example.expressions, (expression) =>
        canonicalizeInputExpression(expression).pipe(
          Effect.map((parsed) => parsed.canonical),
          Effect.mapError((cause) =>
            ExampleCatalogError.make({
              message: `Example "${example.title}" has an invalid expression`,
              cause
            })
          )
        )
      )

      return {
        title: example.title,
        description: example.description,
        expressions
      }
    })
  )
})
