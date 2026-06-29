import type { MembershipMask } from "../setExpression/types"
import { membershipMasks } from "../setExpression/types"
import { maskFromNumber, plotViewport } from "./geometry"
import type { CircleLayout, NormalizedPoint, RasterRegionMap } from "./types"

const outsideSampleSpace = -1

const pixelIndex = (width: number, x: number, y: number): number => y * width + x

export const rasterizeMembershipMasks = (
  layout: CircleLayout,
  width: number,
  height: number
): RasterRegionMap => {
  const viewport = plotViewport(width, height)
  const masks = new Int8Array(width * height)
  masks.fill(outsideSampleSpace)
  const startX = Math.max(0, Math.floor(viewport.x))
  const endX = Math.min(width, Math.ceil(viewport.x + viewport.size))
  const startY = Math.max(0, Math.floor(viewport.y))
  const endY = Math.min(height, Math.ceil(viewport.y + viewport.size))
  const a = layout.A
  const b = layout.B
  const c = layout.C
  const ar2 = a.radius * a.radius
  const br2 = b.radius * b.radius
  const cr2 = c.radius * c.radius

  for (let y = startY; y < endY; y += 1) {
    const normalizedY = (y + 0.5 - viewport.y) / viewport.size
    const dyA = normalizedY - a.center.y
    const dyB = normalizedY - b.center.y
    const dyC = normalizedY - c.center.y

    for (let x = startX; x < endX; x += 1) {
      const normalizedX = (x + 0.5 - viewport.x) / viewport.size
      const dxA = normalizedX - a.center.x
      const dxB = normalizedX - b.center.x
      const dxC = normalizedX - c.center.x
      let mask = 0

      if (dxA * dxA + dyA * dyA <= ar2) {
        mask |= 1
      }
      if (dxB * dxB + dyB * dyB <= br2) {
        mask |= 2
      }
      if (dxC * dxC + dyC * dyC <= cr2) {
        mask |= 4
      }

      masks[pixelIndex(width, x, y)] = mask
    }
  }

  return { width, height, viewport, masks }
}

export const maskAtPixel = (
  raster: RasterRegionMap,
  x: number,
  y: number
): MembershipMask | null => {
  if (x < 0 || x >= raster.width || y < 0 || y >= raster.height) {
    return null
  }

  const value = raster.masks[pixelIndex(raster.width, x, y)]
  return value < 0 ? null : maskFromNumber(value)
}

export const maskAtNormalizedPoint = (
  layout: CircleLayout,
  point: NormalizedPoint
): MembershipMask => {
  let value = 0
  if ((point.x - layout.A.center.x) ** 2 + (point.y - layout.A.center.y) ** 2 <= layout.A.radius ** 2) {
    value |= 1
  }
  if ((point.x - layout.B.center.x) ** 2 + (point.y - layout.B.center.y) ** 2 <= layout.B.radius ** 2) {
    value |= 2
  }
  if ((point.x - layout.C.center.x) ** 2 + (point.y - layout.C.center.y) ** 2 <= layout.C.radius ** 2) {
    value |= 4
  }
  return maskFromNumber(value)
}

export const countPixelsByMask = (
  raster: RasterRegionMap
): Map<MembershipMask, number> => {
  const counts = new Map<MembershipMask, number>()
  for (const mask of membershipMasks) {
    counts.set(mask, 0)
  }

  for (const value of raster.masks) {
    if (value >= 0) {
      const mask = maskFromNumber(value)
      counts.set(mask, (counts.get(mask) ?? 0) + 1)
    }
  }

  return counts
}

export const selectedPixelCount = (
  raster: RasterRegionMap,
  selectedMasks: ReadonlySet<MembershipMask>
): number => {
  let count = 0
  for (const value of raster.masks) {
    if (value >= 0 && selectedMasks.has(maskFromNumber(value))) {
      count += 1
    }
  }
  return count
}
