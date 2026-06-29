export const maxCanvasPixelRatio = 1.25

export const maxCanvasPixels = 850_000

export const minCanvasPixelRatio = 0.75

export const effectiveCanvasPixelRatio = (
  width: number,
  height: number,
  devicePixelRatio: number
): number => {
  const cssPixels = Math.max(1, width * height)
  const boundedByPixels = Math.sqrt(maxCanvasPixels / cssPixels)
  return Math.max(minCanvasPixelRatio, Math.min(devicePixelRatio, maxCanvasPixelRatio, boundedByPixels))
}
