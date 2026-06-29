import type { MembershipMask, SetName } from "../setExpression/types"

export interface NormalizedPoint {
  readonly x: number
  readonly y: number
}

export interface CircleDefinition {
  readonly center: NormalizedPoint
  readonly radius: number
}

export type CircleLayout = Record<SetName, CircleDefinition>

export interface PlotViewport {
  readonly x: number
  readonly y: number
  readonly size: number
  readonly width: number
  readonly height: number
}

export interface RegionSample {
  readonly mask: MembershipMask
  readonly point: NormalizedPoint
  readonly label: string
}

export interface RasterRegionMap {
  readonly width: number
  readonly height: number
  readonly viewport: PlotViewport
  readonly masks: Int8Array
}

export interface OverlayRenderModel {
  readonly masks: ReadonlyArray<MembershipMask>
  readonly color: string
  readonly opacity: number
  readonly visible: boolean
}
