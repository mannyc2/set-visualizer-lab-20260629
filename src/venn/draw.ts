import type { MembershipMask, SetName } from "../setExpression/types"
import { backgroundColor, compositeColor, parseHexColor, plotColor, type RgbaColor } from "./colors"
import { maskLabel, normalizedToCanvas, orderedSetNames, plotViewport } from "./geometry"
import { rasterizeMembershipMasks } from "./raster"
import { setDisplayStyles } from "./setStyles"
import type { CircleLayout, NormalizedPoint, OverlayRenderModel, RasterRegionMap } from "./types"

interface PreparedOverlay {
  readonly color: RgbaColor
  readonly opacity: number
  readonly selected: ReadonlyArray<boolean>
}

export interface DrawVennOptions {
  readonly layout: CircleLayout
  readonly overlays: ReadonlyArray<OverlayRenderModel>
  readonly width: number
  readonly height: number
  readonly pixelRatio: number
  readonly cache?: VennRenderCache
}

export interface VennRenderCache {
  key: string | null
  raster: RasterRegionMap | null
}

export const createVennRenderCache = (): VennRenderCache => ({
  key: null,
  raster: null
})

const membershipRasterKey = (
  layout: CircleLayout,
  pixelWidth: number,
  pixelHeight: number
): string =>
  [
    pixelWidth,
    pixelHeight,
    layout.A.center.x,
    layout.A.center.y,
    layout.A.radius,
    layout.B.center.x,
    layout.B.center.y,
    layout.B.radius,
    layout.C.center.x,
    layout.C.center.y,
    layout.C.radius
  ].join("|")

export const getCachedMembershipRaster = (
  layout: CircleLayout,
  pixelWidth: number,
  pixelHeight: number,
  cache?: VennRenderCache
): RasterRegionMap => {
  const key = membershipRasterKey(layout, pixelWidth, pixelHeight)
  if (cache !== undefined && cache.key === key && cache.raster !== null) {
    return cache.raster
  }

  const raster = rasterizeMembershipMasks(layout, pixelWidth, pixelHeight)
  if (cache !== undefined) {
    cache.key = key
    cache.raster = raster
  }
  return raster
}

const prepareOverlays = (
  overlays: ReadonlyArray<OverlayRenderModel>
): ReadonlyArray<PreparedOverlay> => {
  const prepared: Array<PreparedOverlay> = []
  for (const overlay of overlays) {
    if (!overlay.visible) {
      continue
    }
    const selected = [false, false, false, false, false, false, false, false]
    for (const mask of overlay.masks) {
      selected[mask] = true
    }
    prepared.push({
      color: parseHexColor(overlay.color),
      opacity: Math.min(1, Math.max(0, overlay.opacity)),
      selected
    })
  }
  return prepared
}

export const composeMaskColorTable = (
  overlays: ReadonlyArray<OverlayRenderModel>
): ReadonlyArray<RgbaColor> => {
  const table: Array<RgbaColor> = Array.from({ length: 8 }, () => ({ ...plotColor }))
  const prepared = prepareOverlays(overlays)

  for (const overlay of prepared) {
    for (let mask = 0; mask < table.length; mask += 1) {
      if (overlay.selected[mask] !== true) {
        continue
      }

      const prior = table[mask]
      table[mask] = compositeColor(prior, overlay.color, overlay.opacity)
    }
  }

  return table
}

const drawPlotShell = (
  context: CanvasRenderingContext2D,
  layout: CircleLayout,
  width: number,
  height: number
): void => {
  const viewport = plotViewport(width, height)

  context.save()
  context.strokeStyle = "rgba(39, 45, 49, 0.28)"
  context.lineWidth = 1
  context.strokeRect(viewport.x + 0.5, viewport.y + 0.5, viewport.size - 1, viewport.size - 1)

  context.fillStyle = "rgba(39, 45, 49, 0.68)"
  context.font = "700 13px Inter, ui-sans-serif, system-ui, sans-serif"
  context.textAlign = "left"
  context.textBaseline = "top"
  context.fillText("Ω sample space", viewport.x + 12, viewport.y + 10)

  context.setLineDash([4, 6])
  context.strokeStyle = "rgba(39, 45, 49, 0.16)"
  for (let step = 0.25; step < 1; step += 0.25) {
    const x = viewport.x + step * viewport.size
    const y = viewport.y + step * viewport.size
    context.beginPath()
    context.moveTo(x, viewport.y)
    context.lineTo(x, viewport.y + viewport.size)
    context.moveTo(viewport.x, y)
    context.lineTo(viewport.x + viewport.size, y)
    context.stroke()
  }
  context.setLineDash([])

  for (const setName of orderedSetNames) {
    drawCircle(context, layout, setName, width, height)
  }

  context.restore()
}

const drawCircle = (
  context: CanvasRenderingContext2D,
  layout: CircleLayout,
  setName: SetName,
  width: number,
  height: number
): void => {
  const circle = layout[setName]
  const viewport = plotViewport(width, height)
  const center = normalizedToCanvas(circle.center, viewport)
  const radius = circle.radius * viewport.size

  context.beginPath()
  context.arc(center.x, center.y, radius, 0, Math.PI * 2)
  context.strokeStyle = setDisplayStyles[setName].stroke
  context.lineWidth = 2
  context.stroke()
}

export const drawVenn = (
  context: CanvasRenderingContext2D,
  options: DrawVennOptions
): void => {
  const pixelWidth = Math.max(1, Math.floor(options.width * options.pixelRatio))
  const pixelHeight = Math.max(1, Math.floor(options.height * options.pixelRatio))
  const canvas = context.canvas

  if (canvas.width !== pixelWidth) {
    canvas.width = pixelWidth
  }
  if (canvas.height !== pixelHeight) {
    canvas.height = pixelHeight
  }
  canvas.style.width = `${options.width}px`
  canvas.style.height = `${options.height}px`

  const image = context.createImageData(pixelWidth, pixelHeight)
  const maskColors = composeMaskColorTable(options.overlays)
  const raster = getCachedMembershipRaster(options.layout, pixelWidth, pixelHeight, options.cache)

  for (let pixel = 0; pixel < raster.masks.length; pixel += 1) {
    const mask = raster.masks[pixel]
    const color = mask < 0 ? backgroundColor : maskColors[mask]
    const index = pixel * 4
    image.data[index] = color.r
    image.data[index + 1] = color.g
    image.data[index + 2] = color.b
    image.data[index + 3] = 255
  }

  context.setTransform(1, 0, 0, 1, 0, 0)
  context.putImageData(image, 0, 0)
  context.setTransform(options.pixelRatio, 0, 0, options.pixelRatio, 0, 0)
  drawPlotShell(context, options.layout, options.width, options.height)
}

export const regionSampleCanvasPoint = (
  point: NormalizedPoint,
  width: number,
  height: number
): NormalizedPoint => normalizedToCanvas(point, plotViewport(width, height))

export const regionSampleLabel = (mask: MembershipMask): string => maskLabel(mask)
