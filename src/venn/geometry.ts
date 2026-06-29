import type { MembershipMask, SetName } from "../setExpression/types"
import { membershipMasks } from "../setExpression/types"
import type { CircleDefinition, CircleLayout, NormalizedPoint, PlotViewport, RegionSample } from "./types"

export const orderedSetNames: ReadonlyArray<SetName> = ["A", "B", "C"]

export const defaultCircleLayout: CircleLayout = {
  A: { center: { x: 0.38, y: 0.42 }, radius: 0.3 },
  B: { center: { x: 0.62, y: 0.42 }, radius: 0.3 },
  C: { center: { x: 0.5, y: 0.66 }, radius: 0.3 }
}

export const defaultRegionSamples: ReadonlyArray<RegionSample> = [
  { mask: 0, point: { x: 0.08, y: 0.08 }, label: "outside A, B, C" },
  { mask: 1, point: { x: 0.25, y: 0.35 }, label: "A only" },
  { mask: 2, point: { x: 0.75, y: 0.35 }, label: "B only" },
  { mask: 3, point: { x: 0.5, y: 0.32 }, label: "A and B only" },
  { mask: 4, point: { x: 0.5, y: 0.84 }, label: "C only" },
  { mask: 5, point: { x: 0.29, y: 0.61 }, label: "A and C only" },
  { mask: 6, point: { x: 0.71, y: 0.61 }, label: "B and C only" },
  { mask: 7, point: { x: 0.5, y: 0.52 }, label: "A, B, and C" }
]

export const maskFromNumber = (value: number): MembershipMask => {
  switch (value) {
    case 0:
      return 0
    case 1:
      return 1
    case 2:
      return 2
    case 3:
      return 3
    case 4:
      return 4
    case 5:
      return 5
    case 6:
      return 6
    case 7:
      return 7
    default:
      throw new Error(`Invalid membership mask: ${value}`)
  }
}

const setBit = (setName: SetName): MembershipMask => {
  switch (setName) {
    case "A":
      return 1
    case "B":
      return 2
    case "C":
      return 4
  }
}

export const clamp = (value: number, minimum: number, maximum: number): number =>
  Math.min(maximum, Math.max(minimum, value))

export const distance = (left: NormalizedPoint, right: NormalizedPoint): number =>
  Math.hypot(left.x - right.x, left.y - right.y)

export const containsPoint = (circle: CircleDefinition, point: NormalizedPoint): boolean =>
  distance(circle.center, point) <= circle.radius

export const membershipMaskForPoint = (
  layout: CircleLayout,
  point: NormalizedPoint
): MembershipMask => {
  let value = 0
  for (const setName of orderedSetNames) {
    if (containsPoint(layout[setName], point)) {
      value |= setBit(setName)
    }
  }
  return maskFromNumber(value)
}

export const regionBoundaryMargin = (
  layout: CircleLayout,
  point: NormalizedPoint
): number => {
  let minimum = Number.POSITIVE_INFINITY
  for (const setName of orderedSetNames) {
    const circle = layout[setName]
    minimum = Math.min(minimum, Math.abs(distance(circle.center, point) - circle.radius))
  }
  return minimum
}

export const maskLabel = (mask: MembershipMask): string => {
  if (mask === 0) {
    return "Aᶜ ∩ Bᶜ ∩ Cᶜ"
  }

  const included: Array<string> = []
  const excluded: Array<string> = []
  for (const setName of orderedSetNames) {
    if ((mask & setBit(setName)) !== 0) {
      included.push(setName)
    } else {
      excluded.push(`${setName}ᶜ`)
    }
  }
  return [...included, ...excluded].join(" ∩ ")
}

export const plotViewport = (width: number, height: number): PlotViewport => {
  const size = Math.max(1, Math.min(width, height))
  return {
    x: (width - size) / 2,
    y: (height - size) / 2,
    size,
    width,
    height
  }
}

export const normalizedToCanvas = (
  point: NormalizedPoint,
  viewport: PlotViewport
): NormalizedPoint => ({
  x: viewport.x + point.x * viewport.size,
  y: viewport.y + point.y * viewport.size
})

export const canvasToNormalized = (
  point: NormalizedPoint,
  viewport: PlotViewport
): NormalizedPoint | null => {
  const x = (point.x - viewport.x) / viewport.size
  const y = (point.y - viewport.y) / viewport.size
  if (x < 0 || x > 1 || y < 0 || y > 1) {
    return null
  }
  return { x, y }
}

export const moveCircle = (
  layout: CircleLayout,
  setName: SetName,
  center: NormalizedPoint
): CircleLayout => {
  const circle = layout[setName]
  const clampedCenter = {
    x: clamp(center.x, circle.radius, 1 - circle.radius),
    y: clamp(center.y, circle.radius, 1 - circle.radius)
  }

  return {
    ...layout,
    [setName]: {
      ...circle,
      center: clampedCenter
    }
  }
}

export const nearestCircleAtPoint = (
  layout: CircleLayout,
  point: NormalizedPoint
): SetName | null => {
  let selected: SetName | null = null
  let selectedDistance = Number.POSITIVE_INFINITY

  for (const setName of orderedSetNames) {
    const circle = layout[setName]
    const centerDistance = distance(circle.center, point)
    if (centerDistance <= circle.radius && centerDistance < selectedDistance) {
      selected = setName
      selectedDistance = centerDistance
    }
  }

  return selected
}

export const assertEveryMaskHasPixels = (counts: ReadonlyMap<MembershipMask, number>): boolean =>
  membershipMasks.every((mask) => (counts.get(mask) ?? 0) > 0)
