import { useAtom } from "@effect-atom/atom-react/Hooks"
import * as Effect from "effect/Effect"
import * as Either from "effect/Either"
import * as Exit from "effect/Exit"
import type { FormEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import Check from "lucide-react/dist/esm/icons/check.mjs"
import Eye from "lucide-react/dist/esm/icons/eye.mjs"
import EyeOff from "lucide-react/dist/esm/icons/eye-off.mjs"
import PanelRightClose from "lucide-react/dist/esm/icons/panel-right-close.mjs"
import PanelRightOpen from "lucide-react/dist/esm/icons/panel-right-open.mjs"
import Plus from "lucide-react/dist/esm/icons/plus.mjs"
import RotateCcw from "lucide-react/dist/esm/icons/rotate-ccw.mjs"
import Share2 from "lucide-react/dist/esm/icons/share-2.mjs"
import SlidersHorizontal from "lucide-react/dist/esm/icons/sliders-horizontal.mjs"
import Trash2 from "lucide-react/dist/esm/icons/trash-2.mjs"
import { appRuntime } from "./effect/appRuntime"
import { copyProgramUrl, readInitialProgram, replaceProgramUrl } from "./effect/browserServices"
import { loadExampleCatalog, type LoadedExampleProgram } from "./effect/exampleCatalog"
import { canonicalizeInputExpression, canonicalizeInputExpressions } from "./effect/urlState"
import { circlesAtom, draftExpressionAtom, overlaysAtom, urlErrorAtom } from "./state/atoms"
import { makeOverlay, makeOverlayId, overlayFromExpression, type OverlayEntry } from "./state/overlays"
import { setBits, type ExpressionAst, type MembershipMask, type SetName } from "./setExpression/types"
import {
  canvasToNormalized,
  defaultCircleLayout,
  maskLabel,
  membershipMaskForPoint,
  moveCircle,
  nearestCircleAtPoint,
  orderedSetNames,
  plotViewport
} from "./venn/geometry"
import { createVennRenderCache, drawVenn } from "./venn/draw"
import { effectiveCanvasPixelRatio } from "./venn/renderScale"
import { setDisplayStyles } from "./venn/setStyles"
import type { CircleLayout, NormalizedPoint, OverlayRenderModel } from "./venn/types"

const clickMovementThreshold = 5
const diagramLegendId = "diagram-legend"

const regionMenuSize = {
  width: 210,
  height: 68
}

const failureMessage = (failure: unknown): string => {
  if (typeof failure === "object" && failure !== null && "message" in failure) {
    const message = failure.message
    if (typeof message === "string") {
      return message
    }
  }
  return "Invalid expression"
}

const programExpressions = (overlays: ReadonlyArray<OverlayEntry>): ReadonlyArray<string> =>
  overlays.map((overlay) => overlay.canonical)

const hasRegionLegendEntry = (
  overlays: ReadonlyArray<OverlayEntry>,
  mask: MembershipMask
): boolean =>
  overlays.some((overlay) => overlay.masks.includes(mask))

const renderOverlays = (overlays: ReadonlyArray<OverlayEntry>): ReadonlyArray<OverlayRenderModel> =>
  overlays.map((overlay) => ({
    masks: overlay.masks,
    color: overlay.color,
    opacity: overlay.opacity,
    visible: overlay.visible
  }))

const updateOverlayById = (
  overlays: ReadonlyArray<OverlayEntry>,
  id: string,
  update: (overlay: OverlayEntry) => OverlayEntry
): ReadonlyArray<OverlayEntry> =>
  overlays.map((overlay) => (overlay.id === id ? update(overlay) : overlay))

const overlaysFromExpressions = (
  expressions: ReadonlyArray<{ readonly input: string; readonly expression: ExpressionAst }>,
  idPrefix: string
): Array<OverlayEntry> =>
  expressions.reduce<Array<OverlayEntry>>(
    (entries, expression, index) => [
      ...entries,
      overlayFromExpression(expression.input, expression.expression, entries, `${idPrefix}-${index}`)
    ],
    []
  )

interface ExampleOverlayPreview {
  readonly example: LoadedExampleProgram
  readonly expression: string
}

const buildExampleOverlayPreviews = (
  examples: ReadonlyArray<LoadedExampleProgram>
): ReadonlyArray<ExampleOverlayPreview> => {
  const previews: Array<ExampleOverlayPreview> = []

  for (const example of examples) {
    const result = Effect.runSync(Effect.either(canonicalizeInputExpressions(example.expressions)))
    if (Either.isLeft(result)) {
      continue
    }
    const expression = result.right.map((entry) => entry.canonical).join(", ")
    if (expression.length === 0) {
      continue
    }

    previews.push({
      example,
      expression
    })
  }

  return previews
}

interface DragState {
  readonly setName: SetName
  readonly offset: NormalizedPoint
}

interface PointerPress {
  readonly start: CanvasClientPoint
  readonly mask: MembershipMask | null
  readonly moved: boolean
}

interface PendingDrag {
  readonly setName: SetName
  readonly center: NormalizedPoint
}

interface CanvasClientPoint {
  readonly clientX: number
  readonly clientY: number
}

interface RegionMenuState {
  readonly mask: MembershipMask
  readonly x: number
  readonly y: number
}

const eventCanvasPoint = (
  event: CanvasClientPoint,
  canvas: HTMLCanvasElement,
  size: NormalizedPoint
): NormalizedPoint => {
  const bounds = canvas.getBoundingClientRect()
  return {
    x: ((event.clientX - bounds.left) / bounds.width) * size.x,
    y: ((event.clientY - bounds.top) / bounds.height) * size.y
  }
}

const unboundedCanvasToNormalized = (
  point: NormalizedPoint,
  width: number,
  height: number
): NormalizedPoint => {
  const viewport = plotViewport(width, height)
  return {
    x: (point.x - viewport.x) / viewport.size,
    y: (point.y - viewport.y) / viewport.size
  }
}

const VennCanvas = ({
  circles,
  overlays,
  setCircles,
  onAddRegion,
  onHoverRegion,
  isRegionOverlayListed
}: {
  readonly circles: CircleLayout
  readonly overlays: ReadonlyArray<OverlayEntry>
  readonly setCircles: (value: CircleLayout | ((value: CircleLayout) => CircleLayout)) => void
  readonly onAddRegion: (mask: MembershipMask) => void
  readonly onHoverRegion: (mask: MembershipMask | null) => void
  readonly isRegionOverlayListed: (mask: MembershipMask) => boolean
}) => {
  const shellRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const pointerPressRef = useRef<PointerPress | null>(null)
  const pendingDragRef = useRef<PendingDrag | null>(null)
  const frameRef = useRef<number | null>(null)
  const renderCacheRef = useRef(createVennRenderCache())
  const [size, setSize] = useState<NormalizedPoint>({ x: 640, y: 640 })
  const [regionMenu, setRegionMenu] = useState<RegionMenuState | null>(null)

  useEffect(() => {
    const shell = shellRef.current
    if (shell === null) {
      return
    }

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry === undefined) {
        return
      }
      const width = Math.max(320, Math.floor(entry.contentRect.width))
      const height = Math.max(320, Math.floor(entry.contentRect.height))
      setSize({ x: width, y: height })
    })
    observer.observe(shell)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext("2d")
    if (canvas === null || context === null || context === undefined) {
      return
    }

    drawVenn(context, {
      layout: circles,
      overlays: renderOverlays(overlays),
      width: size.x,
      height: size.y,
      pixelRatio: effectiveCanvasPixelRatio(size.x, size.y, window.devicePixelRatio || 1),
      cache: renderCacheRef.current
    })
  }, [circles, overlays, size])

  useEffect(() => () => {
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current)
    }
  }, [])

  useEffect(() => {
    if (regionMenu === null) {
      return
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setRegionMenu(null)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [regionMenu])

  const commitPendingDrag = useCallback(() => {
    frameRef.current = null
    const pending = pendingDragRef.current
    if (pending === null) {
      return
    }
    setCircles((current) => moveCircle(current, pending.setName, pending.center))
  }, [setCircles])

  const scheduleDrag = useCallback((pending: PendingDrag) => {
    pendingDragRef.current = pending
    if (frameRef.current === null) {
      frameRef.current = window.requestAnimationFrame(commitPendingDrag)
    }
  }, [commitPendingDrag])

  const regionMaskAtPointer = useCallback((event: CanvasClientPoint): MembershipMask | null => {
    const canvas = canvasRef.current
    if (canvas === null) {
      return null
    }
    const canvasPoint = eventCanvasPoint(event, canvas, size)
    const normalized = canvasToNormalized(canvasPoint, plotViewport(size.x, size.y))
    if (normalized === null) {
      return null
    }

    return membershipMaskForPoint(circles, normalized)
  }, [circles, size])

  const inspectPointer = useCallback((event: CanvasClientPoint) => {
    onHoverRegion(regionMaskAtPointer(event))
  }, [onHoverRegion, regionMaskAtPointer])

  const showRegionMenu = useCallback((event: CanvasClientPoint, mask: MembershipMask | null) => {
    const shell = shellRef.current
    if (shell === null || mask === null || isRegionOverlayListed(mask)) {
      setRegionMenu(null)
      return
    }

    const bounds = shell.getBoundingClientRect()
    const xLimit = Math.max(8, bounds.width - regionMenuSize.width - 8)
    const yLimit = Math.max(8, bounds.height - regionMenuSize.height - 8)
    setRegionMenu({
      mask,
      x: Math.min(Math.max(8, event.clientX - bounds.left), xLimit),
      y: Math.min(Math.max(8, event.clientY - bounds.top), yLimit)
    })
  }, [isRegionOverlayListed])

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (canvas === null) {
      return
    }
    setRegionMenu(null)
    inspectPointer(event)
    if (event.button !== 0) {
      return
    }
    const mask = regionMaskAtPointer(event)
    pointerPressRef.current = {
      start: {
        clientX: event.clientX,
        clientY: event.clientY
      },
      mask,
      moved: false
    }
    const canvasPoint = eventCanvasPoint(event, canvas, size)
    const normalized = canvasToNormalized(canvasPoint, plotViewport(size.x, size.y))
    if (normalized === null) {
      return
    }

    const setName = nearestCircleAtPoint(circles, normalized)
    if (setName === null) {
      return
    }

    const circle = circles[setName]
    dragRef.current = {
      setName,
      offset: {
        x: normalized.x - circle.center.x,
        y: normalized.y - circle.center.y
      }
    }
    canvas.setPointerCapture(event.pointerId)
  }, [circles, inspectPointer, regionMaskAtPointer, size])

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    const canvas = canvasRef.current
    if (canvas === null) {
      return
    }
    const press = pointerPressRef.current
    if (press !== null && !press.moved) {
      const distance = Math.hypot(event.clientX - press.start.clientX, event.clientY - press.start.clientY)
      if (distance > clickMovementThreshold) {
        pointerPressRef.current = { ...press, moved: true }
      }
    }
    if (drag === null) {
      inspectPointer(event)
      return
    }
    if (pointerPressRef.current?.moved !== true) {
      return
    }
    const canvasPoint = eventCanvasPoint(event, canvas, size)
    const normalized = unboundedCanvasToNormalized(canvasPoint, size.x, size.y)
    scheduleDrag({
      setName: drag.setName,
      center: {
        x: normalized.x - drag.offset.x,
        y: normalized.y - drag.offset.y
      }
    })
  }, [inspectPointer, scheduleDrag, size])

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const press = pointerPressRef.current
    dragRef.current = null
    pointerPressRef.current = null
    if (press !== null && !press.moved) {
      showRegionMenu(event, press.mask)
    }
    if (canvas !== null && canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId)
    }
  }, [showRegionMenu])

  const onContextMenu = useCallback((event: ReactMouseEvent<HTMLCanvasElement>) => {
    event.preventDefault()
    showRegionMenu(event, regionMaskAtPointer(event))
  }, [regionMaskAtPointer, showRegionMenu])

  return (
    <div className="canvas-shell" ref={shellRef}>
      <canvas
        aria-label="Venn diagram canvas"
        className="venn-canvas"
        data-testid="venn-canvas"
        onContextMenu={onContextMenu}
        onPointerCancel={onPointerUp}
        onPointerDown={onPointerDown}
        onPointerLeave={() => onHoverRegion(null)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        ref={canvasRef}
      />
      {regionMenu !== null ? (
        <div
          aria-label="Region actions"
          className="region-menu"
          role="menu"
          style={{ left: regionMenu.x, top: regionMenu.y }}
        >
          <button
            onClick={() => {
              onAddRegion(regionMenu.mask)
              setRegionMenu(null)
            }}
            role="menuitem"
            type="button"
          >
            <Plus aria-hidden="true" size={15} />
            <span>
              <strong>Add region</strong>
              <span>{maskLabel(regionMenu.mask)}</span>
            </span>
          </button>
        </div>
      ) : null}
    </div>
  )
}

const DiagramLegend = ({
  hoveredRegion,
  id,
  isOpen,
  overlays
}: {
  readonly hoveredRegion: MembershipMask | null
  readonly id: string
  readonly isOpen: boolean
  readonly overlays: ReadonlyArray<OverlayEntry>
}) => (
  <aside className={isOpen ? "diagram-legend is-open" : "diagram-legend"} aria-label="Diagram legend" id={id}>
    <div className="legend-group">
      {orderedSetNames.map((setName) => {
        const style = setDisplayStyles[setName]
        const isActive = hoveredRegion !== null && (hoveredRegion & setBits[setName]) !== 0
        return (
          <div
            aria-current={isActive ? "true" : undefined}
            aria-label={style.description}
            className={isActive ? "legend-item is-active" : "legend-item"}
            key={setName}
          >
            <span className="legend-swatch" style={{ borderColor: style.stroke }} aria-hidden="true" />
            <span>
              <strong>{style.description}</strong>
            </span>
          </div>
        )
      })}
    </div>

    {overlays.length === 0 ? null : (
      <div className="legend-group">
        {overlays.map((overlay) => {
          const isActive = hoveredRegion !== null && overlay.visible && overlay.masks.includes(hoveredRegion)
          return (
            <div
              aria-current={isActive ? "true" : undefined}
              className={isActive ? "legend-overlay-item is-active" : "legend-overlay-item"}
              key={overlay.id}
            >
              <span
                aria-hidden="true"
                className="legend-overlay-swatch"
                style={{ backgroundColor: overlay.visible ? overlay.color : "transparent", borderColor: overlay.color }}
              />
              <span>
                <strong>{overlay.canonical}</strong>
              </span>
            </div>
          )
        })}
      </div>
    )}
  </aside>
)

const OverlayEditorRow = ({
  isOpacityOpen,
  onChangeColor,
  onChangeOpacity,
  onRemove,
  onToggleOpacity,
  onToggleVisible,
  overlay
}: {
  readonly isOpacityOpen: boolean
  readonly onChangeColor: (id: string, color: string) => void
  readonly onChangeOpacity: (id: string, opacity: number) => void
  readonly onRemove: (id: string) => void
  readonly onToggleOpacity: (id: string) => void
  readonly onToggleVisible: (id: string) => void
  readonly overlay: OverlayEntry
}) => {
  const opacityControlId = useId()
  const opacityPercent = Math.round(overlay.opacity * 100)

  return (
    <li className="overlay-item overlay-entry-item">
      <div className="overlay-head">
        <input
          aria-label={`Color for ${overlay.canonical}`}
          className="color-input"
          onChange={(event) => onChangeColor(overlay.id, event.currentTarget.value)}
          type="color"
          value={overlay.color}
        />
        <span className="overlay-expression">{overlay.canonical}</span>
        <span className="opacity-disclosure" data-opacity-control-id={overlay.id}>
          <button
            aria-controls={opacityControlId}
            aria-expanded={isOpacityOpen}
            aria-label={`Adjust opacity for ${overlay.canonical}`}
            className={isOpacityOpen ? "icon-button is-active" : "icon-button"}
            onClick={() => onToggleOpacity(overlay.id)}
            title={`Opacity ${opacityPercent}%`}
            type="button"
          >
            <SlidersHorizontal aria-hidden="true" size={16} />
          </button>
          {isOpacityOpen ? (
            <div
              aria-label={`Opacity for ${overlay.canonical}`}
              className="opacity-popover"
              id={opacityControlId}
              role="group"
            >
              <div className="opacity-popover-header">
                <span>Opacity</span>
                <output>{opacityPercent}%</output>
              </div>
              <input
                aria-label={`Opacity for ${overlay.canonical}`}
                max="0.9"
                min="0.15"
                onChange={(event) => onChangeOpacity(overlay.id, Number(event.currentTarget.value))}
                step="0.01"
                type="range"
                value={overlay.opacity}
              />
            </div>
          ) : null}
        </span>
        <button
          aria-label={overlay.visible ? `Hide ${overlay.canonical}` : `Show ${overlay.canonical}`}
          className="icon-button"
          onClick={() => onToggleVisible(overlay.id)}
          title={overlay.visible ? "Hide overlay" : "Show overlay"}
          type="button"
        >
          {overlay.visible ? <Eye aria-hidden="true" size={16} /> : <EyeOff aria-hidden="true" size={16} />}
        </button>
        <button
          aria-label={`Remove ${overlay.canonical}`}
          className="icon-button"
          onClick={() => onRemove(overlay.id)}
          title="Remove overlay"
          type="button"
        >
          <Trash2 aria-hidden="true" size={16} />
        </button>
      </div>
    </li>
  )
}

export const App = () => {
  const [circles, setCircles] = useAtom(circlesAtom)
  const [overlays, setOverlays] = useAtom(overlaysAtom)
  const [draft, setDraft] = useAtom(draftExpressionAtom)
  const [urlError, setUrlError] = useAtom(urlErrorAtom)
  const [copied, setCopied] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const [hoveredRegion, setHoveredRegion] = useState<MembershipMask | null>(null)
  const [isLegendOpen, setIsLegendOpen] = useState(false)
  const [openOpacityOverlayId, setOpenOpacityOverlayId] = useState<string | null>(null)
  const [examples, setExamples] = useState<ReadonlyArray<LoadedExampleProgram>>([])
  const [exampleStatus, setExampleStatus] = useState<"loading" | "ready" | "error">("loading")
  const [exampleError, setExampleError] = useState<string | null>(null)
  const copyFeedbackTimerRef = useRef<number | null>(null)

  const trimmedDraft = draft.trim()
  const preview = useMemo(
    () => trimmedDraft.length === 0 ? null : Effect.runSync(Effect.either(canonicalizeInputExpression(draft))),
    [draft, trimmedDraft]
  )

  useEffect(() => {
    let cancelled = false
    void appRuntime.runPromiseExit(readInitialProgram).then((exit) => {
      if (cancelled) {
        return
      }
      if (Exit.isSuccess(exit)) {
        setCircles(exit.value.circles)
        setOverlays(overlaysFromExpressions(exit.value.expressions, "url"))
        setUrlError(null)
      } else {
        setUrlError(failureMessage(exit.cause))
      }
      setHydrated(true)
    })
    return () => {
      cancelled = true
    }
  }, [setCircles, setOverlays, setUrlError])

  useEffect(() => {
    if (!hydrated) {
      return
    }

    const timeout = window.setTimeout(() => {
      void appRuntime.runPromise(replaceProgramUrl({
        expressions: programExpressions(overlays),
        circles
      })).catch(() => undefined)
    }, 160)

    return () => window.clearTimeout(timeout)
  }, [circles, hydrated, overlays])

  useEffect(() => () => {
    if (copyFeedbackTimerRef.current !== null) {
      window.clearTimeout(copyFeedbackTimerRef.current)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void appRuntime.runPromise(loadExampleCatalog).then(
      (loadedExamples) => {
        if (cancelled) {
          return
        }
        setExamples(loadedExamples)
        setExampleStatus("ready")
        setExampleError(null)
      },
      (failure) => {
        if (cancelled) {
          return
        }
        setExampleStatus("error")
        setExampleError(failureMessage(failure))
      }
    )
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (openOpacityOverlayId === null) {
      return
    }

    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) {
        return
      }
      const control = event.target.closest("[data-opacity-control-id]")
      if (control?.getAttribute("data-opacity-control-id") !== openOpacityOverlayId) {
        setOpenOpacityOverlayId(null)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenOpacityOverlayId(null)
      }
    }

    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [openOpacityOverlayId])

  const onSubmit = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = Effect.runSync(Effect.either(makeOverlay(draft, overlays, makeOverlayId())))
    if (Either.isRight(result)) {
      setOverlays((current) => [...current, result.right])
      setDraft("")
      setParseError(null)
    } else {
      setParseError(failureMessage(result.left))
    }
  }, [draft, overlays, setDraft, setOverlays])

  const onCopy = useCallback(() => {
    void appRuntime.runPromise(copyProgramUrl({
      expressions: programExpressions(overlays),
      circles
    })).then(
      () => {
        setCopied(true)
        if (copyFeedbackTimerRef.current !== null) {
          window.clearTimeout(copyFeedbackTimerRef.current)
        }
        copyFeedbackTimerRef.current = window.setTimeout(() => {
          setCopied(false)
          copyFeedbackTimerRef.current = null
        }, 1_400)
      },
      () => {
        setCopied(false)
      }
    )
  }, [circles, overlays])

  const onClearOverlays = useCallback(() => {
    setOverlays([])
    setOpenOpacityOverlayId(null)
    setParseError(null)
  }, [setOverlays])

  const onChangeOverlayColor = useCallback((id: string, color: string) => {
    setOverlays((current) =>
      updateOverlayById(current, id, (entry) => ({
        ...entry,
        color
      }))
    )
  }, [setOverlays])

  const onChangeOverlayOpacity = useCallback((id: string, opacity: number) => {
    setOverlays((current) =>
      updateOverlayById(current, id, (entry) => ({
        ...entry,
        opacity
      }))
    )
  }, [setOverlays])

  const onRemoveOverlay = useCallback((id: string) => {
    setOpenOpacityOverlayId((current) => current === id ? null : current)
    setOverlays((current) => current.filter((entry) => entry.id !== id))
  }, [setOverlays])

  const onToggleOverlayOpacity = useCallback((id: string) => {
    setOpenOpacityOverlayId((current) => current === id ? null : id)
  }, [])

  const onToggleOverlayVisible = useCallback((id: string) => {
    setOverlays((current) =>
      updateOverlayById(current, id, (entry) => ({
        ...entry,
        visible: !entry.visible
      }))
    )
  }, [setOverlays])

  const onAddRegionOverlay = useCallback((mask: MembershipMask) => {
    if (hasRegionLegendEntry(overlays, mask)) {
      return
    }

    const result = Effect.runSync(Effect.either(makeOverlay(maskLabel(mask), overlays, makeOverlayId())))
    if (Either.isRight(result)) {
      setOverlays([...overlays, result.right])
      setParseError(null)
    } else {
      setParseError(failureMessage(result.left))
    }
  }, [overlays, setOverlays])

  const isRegionOverlayListed = useCallback(
    (mask: MembershipMask) => hasRegionLegendEntry(overlays, mask),
    [overlays]
  )

  const onResetCircles = useCallback(() => {
    setCircles(defaultCircleLayout)
  }, [setCircles])

  const applyExpressionInputs = useCallback((inputs: ReadonlyArray<string>, idPrefix: string) => {
    const result = Effect.runSync(Effect.either(canonicalizeInputExpressions(inputs)))
    if (Either.isLeft(result)) {
      setParseError(failureMessage(result.left))
      return
    }
    setOpenOpacityOverlayId(null)
    setOverlays(overlaysFromExpressions(result.right, idPrefix))
    setParseError(null)
  }, [setOverlays])

  const onAddExample = useCallback((example: LoadedExampleProgram) => {
    applyExpressionInputs(example.expressions, `example-${example.title}`)
  }, [applyExpressionInputs])

  const onToggleLegend = useCallback(() => {
    setIsLegendOpen((isOpen) => !isOpen)
  }, [])

  const exampleOverlayPreviews = useMemo(() => buildExampleOverlayPreviews(examples), [examples])

  return (
    <main className="app-shell">
      <section className="control-panel" aria-label="Expression controls">
        <div className="app-title">
          <div className="app-title-heading">
            <h1>Set Visualizer</h1>
            <button
              aria-label="Copy link"
              className={copied ? "icon-button title-share-button is-copied" : "icon-button title-share-button"}
              onClick={onCopy}
              title={copied ? "Link copied" : "Copy link"}
              type="button"
            >
              {copied ? <Check aria-hidden="true" size={16} /> : <Share2 aria-hidden="true" size={16} />}
            </button>
            <span aria-live="polite" className="sr-only">{copied ? "Link copied" : ""}</span>
          </div>
          <p>Program A, B, and C with free-form set expressions.</p>
        </div>

        <form className="expression-form" onSubmit={onSubmit}>
          <label className="field-label" htmlFor="expression-input">Expression</label>
          <div className="expression-row">
            <input
              autoComplete="off"
              id="expression-input"
              onChange={(event) => {
                setDraft(event.currentTarget.value)
                setParseError(null)
              }}
              placeholder="A and B, not A, A minus B"
              spellCheck={false}
              value={draft}
            />
            <button className="primary-button" type="submit">
              <Plus aria-hidden="true" size={17} />
              Add
            </button>
          </div>

          <div className={preview === null ? "preview-line preview-empty" : Either.isRight(preview) ? "preview-line" : "preview-line preview-error"}>
            {preview === null ? "Try A and B, not A, or sample space" : Either.isRight(preview) ? preview.right.canonical : failureMessage(preview.left)}
          </div>
          {parseError !== null ? <div className="inline-error">{parseError}</div> : null}
        </form>

        <div className="toolbar-row">
          <button className="secondary-button" onClick={onResetCircles} type="button">
            <RotateCcw aria-hidden="true" size={16} />
            Reset Circles
          </button>
        </div>

        {urlError !== null ? <div className="inline-error">{urlError}</div> : null}

        <section className="overlay-section" aria-label="Overlays">
          <div className="section-heading">
            <h2>Overlays</h2>
            <div className="section-actions">
              <span>{overlays.length}</span>
              <button
                className="text-button"
                disabled={overlays.length === 0}
                onClick={onClearOverlays}
                type="button"
              >
                Clear all
              </button>
            </div>
          </div>
          {overlays.length === 0 ? (
            <div className="empty-state">
              <div>
                <h3>Start with an example</h3>
                <p>Choose one to add its overlay, or write your own expression above.</p>
              </div>
              {exampleStatus === "loading" ? <p className="compact-state">Loading examples...</p> : null}
              {exampleStatus === "error" ? <div className="inline-error">{exampleError ?? "Examples could not be loaded"}</div> : null}
              {exampleStatus === "ready" ? (
                <ul className="overlay-list">
                  {exampleOverlayPreviews.map((preview) => (
                    <li className="overlay-item overlay-example-item" key={preview.example.title}>
                      <div className="overlay-head overlay-example-head">
                        <span className="example-summary">
                          <strong>{preview.example.title}</strong>
                          <span>{preview.expression}</span>
                        </span>
                        <button
                          aria-label={`Add ${preview.example.title} example`}
                          className="icon-button overlay-add-button"
                          onClick={() => onAddExample(preview.example)}
                          title={`Add ${preview.example.title}`}
                          type="button"
                        >
                          <Plus aria-hidden="true" size={16} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <ul className="overlay-list">
              {overlays.map((overlay) => (
                <OverlayEditorRow
                  isOpacityOpen={openOpacityOverlayId === overlay.id}
                  key={overlay.id}
                  onChangeColor={onChangeOverlayColor}
                  onChangeOpacity={onChangeOverlayOpacity}
                  onRemove={onRemoveOverlay}
                  onToggleOpacity={onToggleOverlayOpacity}
                  onToggleVisible={onToggleOverlayVisible}
                  overlay={overlay}
                />
              ))}
            </ul>
          )}
        </section>
      </section>

      <section className="visual-panel" aria-label="Venn diagram">
        <div className="visual-stage">
          <div className="visual-canvas-slot">
            <VennCanvas
              circles={circles}
              isRegionOverlayListed={isRegionOverlayListed}
              onAddRegion={onAddRegionOverlay}
              onHoverRegion={setHoveredRegion}
              overlays={overlays}
              setCircles={setCircles}
            />
          </div>
          <button
            aria-controls={diagramLegendId}
            aria-expanded={isLegendOpen}
            aria-label={isLegendOpen ? "Hide diagram legend" : "Show diagram legend"}
            className="icon-button legend-toggle-button"
            onClick={onToggleLegend}
            title={isLegendOpen ? "Hide diagram legend" : "Show diagram legend"}
            type="button"
          >
            {isLegendOpen ? <PanelRightClose aria-hidden="true" size={16} /> : <PanelRightOpen aria-hidden="true" size={16} />}
          </button>
          <DiagramLegend hoveredRegion={hoveredRegion} id={diagramLegendId} isOpen={isLegendOpen} overlays={overlays} />
        </div>
      </section>
    </main>
  )
}
