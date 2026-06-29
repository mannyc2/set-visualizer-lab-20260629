export interface RgbaColor {
  readonly r: number
  readonly g: number
  readonly b: number
}

export const backgroundColor: RgbaColor = { r: 245, g: 246, b: 242 }
export const plotColor: RgbaColor = { r: 253, g: 252, b: 248 }

export const clampOpacity = (opacity: number): number =>
  Math.min(1, Math.max(0, opacity))

export const parseHexColor = (color: string): RgbaColor => {
  const hex = color.startsWith("#") ? color.slice(1) : color
  if (hex.length !== 6) {
    return { r: 20, g: 20, b: 20 }
  }
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16)
  }
}

export const compositeColor = (
  base: RgbaColor,
  overlay: RgbaColor,
  opacity: number
): RgbaColor => {
  const clampedOpacity = clampOpacity(opacity)
  const inverse = 1 - clampedOpacity
  return {
    r: Math.round(overlay.r * clampedOpacity + base.r * inverse),
    g: Math.round(overlay.g * clampedOpacity + base.g * inverse),
    b: Math.round(overlay.b * clampedOpacity + base.b * inverse)
  }
}

export const colorDistance = (left: RgbaColor, right: RgbaColor): number =>
  Math.abs(left.r - right.r) + Math.abs(left.g - right.g) + Math.abs(left.b - right.b)

const linearizeSrgbChannel = (channel: number): number => {
  const normalized = channel / 255
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
}

export const relativeLuminance = (color: RgbaColor): number =>
  0.2126 * linearizeSrgbChannel(color.r) +
  0.7152 * linearizeSrgbChannel(color.g) +
  0.0722 * linearizeSrgbChannel(color.b)

export const contrastRatio = (left: RgbaColor, right: RgbaColor): number => {
  const leftLuminance = relativeLuminance(left)
  const rightLuminance = relativeLuminance(right)
  const lighter = Math.max(leftLuminance, rightLuminance)
  const darker = Math.min(leftLuminance, rightLuminance)
  return (lighter + 0.05) / (darker + 0.05)
}
