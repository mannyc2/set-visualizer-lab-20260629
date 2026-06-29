import * as Effect from "effect/Effect"
import type { ExpressionParseError } from "../setExpression/errors"
import { membershipMasks, type ExpressionAst, type MembershipMask } from "../setExpression/types"
import { selectedMasks } from "../setExpression/evaluate"
import { formatExpression } from "../setExpression/format"
import { parseSetExpression } from "../setExpression/parser"
import { colorDistance, compositeColor, contrastRatio, parseHexColor, plotColor, type RgbaColor } from "../venn/colors"

export interface OverlayEntry {
  readonly id: string
  readonly input: string
  readonly canonical: string
  readonly expression: ExpressionAst
  readonly masks: ReadonlyArray<MembershipMask>
  readonly color: string
  readonly opacity: number
  readonly visible: boolean
}

export interface OverlayStyle {
  readonly color: string
  readonly opacity: number
}

export const defaultOverlayColorCandidates: ReadonlyArray<string> = [
  "#0072b2",
  "#d55e00",
  "#009e73",
  "#cc79a7",
  "#6f4e7c",
  "#e69f00",
  "#56b4e9",
  "#b13d73"
]

export const defaultOverlayOpacityCandidates: ReadonlyArray<number> = [0.52, 0.6, 0.68, 0.76]

export const makeOverlayId = (): string => {
  if (globalThis.crypto !== undefined && "randomUUID" in globalThis.crypto) {
    return globalThis.crypto.randomUUID()
  }
  return `overlay-${Date.now()}-${Math.round(Math.random() * 1_000_000)}`
}

const selectedMaskSet = (masks: ReadonlyArray<MembershipMask>): ReadonlySet<MembershipMask> =>
  new Set(masks)

const appliesToMask = (
  overlay: Pick<OverlayEntry, "masks">,
  mask: MembershipMask
): boolean =>
  overlay.masks.includes(mask)

const visibleOverlayColorsByMask = (
  existing: ReadonlyArray<OverlayEntry>
): ReadonlyArray<RgbaColor> => {
  const colors: Array<RgbaColor> = membershipMasks.map(() => ({ ...plotColor }))

  for (const overlay of existing) {
    if (!overlay.visible) {
      continue
    }

    const overlayColor = parseHexColor(overlay.color)
    for (const mask of membershipMasks) {
      if (appliesToMask(overlay, mask)) {
        colors[mask] = compositeColor(colors[mask], overlayColor, overlay.opacity)
      }
    }
  }

  return colors
}

const firstUnusedVisibleColor = (
  visibleExisting: ReadonlyArray<OverlayEntry>
): string => {
  const usedColors = new Set(visibleExisting.map((overlay) => overlay.color))
  return defaultOverlayColorCandidates.find((color) => !usedColors.has(color)) ?? defaultOverlayColorCandidates[0]
}

const minimum = (values: ReadonlyArray<number>): number => {
  let result = Number.POSITIVE_INFINITY
  for (const value of values) {
    result = Math.min(result, value)
  }
  return result
}

export const defaultOverlayStyle = (
  masks: ReadonlyArray<MembershipMask>,
  existing: ReadonlyArray<OverlayEntry>
): OverlayStyle => {
  const visibleExisting = existing.filter((overlay) => overlay.visible)
  if (masks.length === 0) {
    return {
      color: firstUnusedVisibleColor(visibleExisting),
      opacity: defaultOverlayOpacityCandidates[0]
    }
  }

  const selected = selectedMaskSet(masks)
  const before = visibleOverlayColorsByMask(visibleExisting)
  let bestStyle: OverlayStyle = {
    color: defaultOverlayColorCandidates[0],
    opacity: defaultOverlayOpacityCandidates[0]
  }
  let bestScore = Number.NEGATIVE_INFINITY

  for (const color of defaultOverlayColorCandidates) {
    const parsedColor = parseHexColor(color)
    const closeColorAlreadyVisible = visibleExisting.some(
      (overlay) => colorDistance(parsedColor, parseHexColor(overlay.color)) < 40
    )

    for (const opacity of defaultOverlayOpacityCandidates) {
      const after: Array<RgbaColor> = before.map((entry) => ({ ...entry }))
      for (const mask of masks) {
        after[mask] = compositeColor(after[mask], parsedColor, opacity)
      }

      const selectedDelta = minimum(masks.map((mask) => colorDistance(before[mask], after[mask])))
      const otherMasks = membershipMasks.filter((mask) => !selected.has(mask))
      const regionSeparation = otherMasks.length === 0
        ? 0
        : minimum(
          masks.flatMap((selectedMask) =>
            otherMasks.map((otherMask) => colorDistance(after[selectedMask], after[otherMask]))
          )
        )
      const contrast = minimum(masks.map((mask) => contrastRatio(after[mask], plotColor)))
      const reusePenalty = closeColorAlreadyVisible ? 120 : 0
      const opacityPenalty = opacity === 0.76 && masks.length >= 5 ? 10 : 0
      const score = selectedDelta * 3 + regionSeparation + contrast * 10 - reusePenalty - opacityPenalty

      if (score > bestScore) {
        bestScore = score
        bestStyle = { color, opacity }
      }
    }
  }

  return bestStyle
}

export const overlayFromExpression = (
  input: string,
  expression: ExpressionAst,
  existing: ReadonlyArray<OverlayEntry>,
  id: string
): OverlayEntry => {
  const canonical = formatExpression(expression)
  const masks = selectedMasks(expression)
  const style = defaultOverlayStyle(masks, existing)
  return {
    id,
    input,
    canonical,
    expression,
    masks,
    color: style.color,
    opacity: style.opacity,
    visible: true
  }
}

export const makeOverlay = (
  input: string,
  existing: ReadonlyArray<OverlayEntry>,
  id: string
): Effect.Effect<OverlayEntry, ExpressionParseError> =>
  parseSetExpression(input).pipe(
    Effect.map((expression) => overlayFromExpression(input, expression, existing, id))
  )
