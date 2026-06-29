import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import { ExpressionParseError } from "../setExpression/errors"
import type { ExpressionAst } from "../setExpression/types"
import { formatExpression } from "../setExpression/format"
import { parseSetExpression } from "../setExpression/parser"
import { defaultCircleLayout, orderedSetNames } from "../venn/geometry"
import type { CircleDefinition, CircleLayout } from "../venn/types"

export interface UrlStateErrorFields {
  readonly message: string
  readonly value: string
}

export class UrlStateError extends Data.TaggedError("UrlStateError")<UrlStateErrorFields> {
  static make(fields: UrlStateErrorFields): UrlStateError {
    return new UrlStateError(fields)
  }
}

export interface UrlExpression {
  readonly input: string
  readonly canonical: string
  readonly expression: ExpressionAst
}

export interface UrlProgram {
  readonly expressions: ReadonlyArray<UrlExpression>
  readonly circles: CircleLayout
}

export interface UrlProgramInput {
  readonly expressions: ReadonlyArray<string>
  readonly circles: CircleLayout
}

export const canonicalizeInputExpression = (
  input: string
): Effect.Effect<UrlExpression, ExpressionParseError> =>
  parseSetExpression(input).pipe(
    Effect.map((expression) => ({
      input,
      canonical: formatExpression(expression),
      expression
    }))
  )

export const canonicalizeInputExpressions = (
  inputs: ReadonlyArray<string>
): Effect.Effect<ReadonlyArray<UrlExpression>, ExpressionParseError> =>
  Effect.forEach(inputs, canonicalizeInputExpression)

const setNameFromUrl = (value: string): "A" | "B" | "C" | null => {
  switch (value) {
    case "A":
      return "A"
    case "B":
      return "B"
    case "C":
      return "C"
    default:
      return null
  }
}

const formatNumber = (value: number): string => value.toFixed(3)

const parseNumber = (value: string): number | null => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

const validCircle = (circle: CircleDefinition): boolean =>
  circle.radius >= 0.12 &&
  circle.radius <= 0.45 &&
  circle.center.x >= circle.radius &&
  circle.center.x <= 1 - circle.radius &&
  circle.center.y >= circle.radius &&
  circle.center.y <= 1 - circle.radius

export const encodeCircleLayout = (layout: CircleLayout): string =>
  orderedSetNames
    .map((setName) => {
      const circle = layout[setName]
      return `${setName}:${formatNumber(circle.center.x)},${formatNumber(circle.center.y)},${formatNumber(circle.radius)}`
    })
    .join(";")

export const decodeCircleLayout = (
  value: string | null
): Effect.Effect<CircleLayout, UrlStateError> => {
  if (value === null || value.trim().length === 0) {
    return Effect.succeed(defaultCircleLayout)
  }

  const entries = new Map<"A" | "B" | "C", CircleDefinition>()
  for (const segment of value.split(";")) {
    const [nameText, payload] = segment.split(":")
    const setName = nameText === undefined ? null : setNameFromUrl(nameText)
    const parts = payload?.split(",") ?? []
    if (setName === null || parts.length !== 3) {
      return Effect.fail(UrlStateError.make({ message: "Invalid circle layout segment", value }))
    }

    const x = parseNumber(parts[0] ?? "")
    const y = parseNumber(parts[1] ?? "")
    const radius = parseNumber(parts[2] ?? "")
    if (x === null || y === null || radius === null) {
      return Effect.fail(UrlStateError.make({ message: "Invalid circle layout number", value }))
    }

    const circle = { center: { x, y }, radius }
    if (!validCircle(circle)) {
      return Effect.fail(UrlStateError.make({ message: "Circle layout is out of bounds", value }))
    }

    entries.set(setName, circle)
  }

  const a = entries.get("A")
  const b = entries.get("B")
  const c = entries.get("C")
  if (a === undefined || b === undefined || c === undefined) {
    return Effect.fail(UrlStateError.make({ message: "Circle layout must include A, B, and C", value }))
  }

  return Effect.succeed({ A: a, B: b, C: c })
}

const circleLayoutEquals = (left: CircleLayout, right: CircleLayout): boolean =>
  orderedSetNames.every((setName) => {
    const leftCircle = left[setName]
    const rightCircle = right[setName]
    return (
      Math.abs(leftCircle.center.x - rightCircle.center.x) < 0.0005 &&
      Math.abs(leftCircle.center.y - rightCircle.center.y) < 0.0005 &&
      Math.abs(leftCircle.radius - rightCircle.radius) < 0.0005
    )
  })

export const encodeUrlProgram = (program: UrlProgramInput): string => {
  const params = new URLSearchParams()
  params.set("v", "1")
  for (const expression of program.expressions) {
    params.append("e", expression)
  }
  if (!circleLayoutEquals(program.circles, defaultCircleLayout)) {
    params.set("c", encodeCircleLayout(program.circles))
  }
  return `?${params.toString()}`
}

export const decodeUrlProgram = (
  search: string
): Effect.Effect<UrlProgram, ExpressionParseError | UrlStateError> =>
  Effect.gen(function*() {
    const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)
    const expressions = yield* canonicalizeInputExpressions(params.getAll("e"))
    const circles = yield* decodeCircleLayout(params.get("c"))
    return { expressions, circles }
  })

export const buildShareUrl = (
  currentHref: string,
  program: UrlProgramInput
): string => {
  const url = new URL(currentHref)
  url.search = encodeUrlProgram(program)
  url.hash = ""
  return url.toString()
}
