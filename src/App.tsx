import { useAtom } from "@effect-atom/atom-react/Hooks"
import * as Effect from "effect/Effect"
import * as Either from "effect/Either"
import * as Exit from "effect/Exit"
import type { FormEvent, PointerEvent as ReactPointerEvent } from "react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Copy from "lucide-react/dist/esm/icons/copy.mjs"
import Eye from "lucide-react/dist/esm/icons/eye.mjs"
import EyeOff from "lucide-react/dist/esm/icons/eye-off.mjs"
import FolderOpen from "lucide-react/dist/esm/icons/folder-open.mjs"
import Link from "lucide-react/dist/esm/icons/link.mjs"
import Plus from "lucide-react/dist/esm/icons/plus.mjs"
import RotateCcw from "lucide-react/dist/esm/icons/rotate-ccw.mjs"
import Save from "lucide-react/dist/esm/icons/save.mjs"
import Trash2 from "lucide-react/dist/esm/icons/trash-2.mjs"
import { appRuntime } from "./effect/appRuntime"
import { copyProgramUrl, readInitialProgram, replaceProgramUrl } from "./effect/browserServices"
import { loadExampleCatalog, type LoadedExampleProgram } from "./effect/exampleCatalog"
import {
  deleteProgram,
  listSavedPrograms,
  loadProgram,
  saveProgram,
  type SavedProgram
} from "./effect/savedPrograms"
import { canonicalizeInputExpression, canonicalizeInputExpressions, encodeUrlProgram } from "./effect/urlState"
import { circlesAtom, draftExpressionAtom, overlaysAtom, urlErrorAtom } from "./state/atoms"
import { makeOverlay, makeOverlayId, overlayFromExpression, type OverlayEntry } from "./state/overlays"
import type { ExpressionAst, SetName } from "./setExpression/types"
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

const operatorButtons: ReadonlyArray<string> = ["A", "B", "C", "Ω", "∅", "∩", "∪", "ᶜ", "\\", "△", "(", ")"]

const failureMessage = (failure: unknown): string => {
  if (typeof failure === "object" && failure !== null && "message" in failure) {
    const message = failure.message
    if (typeof message === "string") {
      return message
    }
  }
  return "Invalid expression"
}

const insertToken = (current: string, token: string): string => {
  const trimmed = current.trimEnd()
  if (trimmed.length === 0) {
    return token
  }
  if (token === "ᶜ" || token === ")" || trimmed.endsWith("(")) {
    return `${trimmed}${token}`
  }
  if (token === "(") {
    return `${trimmed} ${token}`
  }
  return `${trimmed} ${token}`
}

const programExpressions = (overlays: ReadonlyArray<OverlayEntry>): ReadonlyArray<string> =>
  overlays.map((overlay) => overlay.canonical)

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

interface DragState {
  readonly setName: SetName
  readonly offset: NormalizedPoint
}

interface PendingDrag {
  readonly setName: SetName
  readonly center: NormalizedPoint
}

const eventCanvasPoint = (
  event: ReactPointerEvent<HTMLCanvasElement>,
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
  onInspectRegion
}: {
  readonly circles: CircleLayout
  readonly overlays: ReadonlyArray<OverlayEntry>
  readonly setCircles: (value: CircleLayout | ((value: CircleLayout) => CircleLayout)) => void
  readonly onInspectRegion: (label: string) => void
}) => {
  const shellRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const pendingDragRef = useRef<PendingDrag | null>(null)
  const frameRef = useRef<number | null>(null)
  const renderCacheRef = useRef(createVennRenderCache())
  const [size, setSize] = useState<NormalizedPoint>({ x: 640, y: 640 })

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

  const inspectPointer = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (canvas === null) {
      return
    }
    const canvasPoint = eventCanvasPoint(event, canvas, size)
    const normalized = canvasToNormalized(canvasPoint, plotViewport(size.x, size.y))
    if (normalized === null) {
      onInspectRegion("Outside sample space")
      return
    }

    onInspectRegion(maskLabel(membershipMaskForPoint(circles, normalized)))
  }, [circles, onInspectRegion, size])

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (canvas === null) {
      return
    }
    inspectPointer(event)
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
  }, [circles, inspectPointer, size])

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    const canvas = canvasRef.current
    if (canvas === null) {
      return
    }
    if (drag === null) {
      inspectPointer(event)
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
    dragRef.current = null
    if (canvas !== null && canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId)
    }
  }, [])

  return (
    <div className="canvas-shell" ref={shellRef}>
      <canvas
        aria-label="Venn diagram canvas"
        className="venn-canvas"
        data-testid="venn-canvas"
        onPointerCancel={onPointerUp}
        onPointerDown={onPointerDown}
        onPointerLeave={() => onInspectRegion("Outside sample space")}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        ref={canvasRef}
      />
    </div>
  )
}

const DiagramLegend = ({ inspectedRegion }: { readonly inspectedRegion: string }) => (
  <div className="diagram-info">
    <div className="diagram-legend" aria-label="Diagram legend">
      {orderedSetNames.map((setName) => {
        const style = setDisplayStyles[setName]
        return (
          <div className="legend-item" key={setName}>
            <span className="legend-swatch" style={{ borderColor: style.stroke }} aria-hidden="true" />
            <span>
              <strong>{style.label}</strong> {style.description}
            </span>
          </div>
        )
      })}
      <div className="legend-item">
        <span className="legend-swatch sample-space-swatch" aria-hidden="true" />
        <span>
          <strong>Ω</strong> Sample space
        </span>
      </div>
      <div className="legend-item">
        <span className="legend-swatch outside-swatch" aria-hidden="true" />
        <span>
          <strong>Aᶜ ∩ Bᶜ ∩ Cᶜ</strong> Outside all sets
        </span>
      </div>
    </div>
    <div className="region-inspector" aria-live="polite">
      <span>Region</span>
      <strong>{inspectedRegion}</strong>
    </div>
  </div>
)

export const App = () => {
  const [circles, setCircles] = useAtom(circlesAtom)
  const [overlays, setOverlays] = useAtom(overlaysAtom)
  const [draft, setDraft] = useAtom(draftExpressionAtom)
  const [urlError, setUrlError] = useAtom(urlErrorAtom)
  const [copied, setCopied] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const [inspectedRegion, setInspectedRegion] = useState("Hover the diagram")
  const [savedName, setSavedName] = useState("")
  const [savedPrograms, setSavedPrograms] = useState<ReadonlyArray<SavedProgram>>([])
  const [savedError, setSavedError] = useState<string | null>(null)
  const [examples, setExamples] = useState<ReadonlyArray<LoadedExampleProgram>>([])
  const [exampleStatus, setExampleStatus] = useState<"loading" | "ready" | "error">("loading")
  const [exampleError, setExampleError] = useState<string | null>(null)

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

  const refreshSavedPrograms = useCallback(() => {
    void appRuntime.runPromise(listSavedPrograms).then(
      (programs) => {
        setSavedPrograms(programs)
        setSavedError(null)
      },
      (failure) => setSavedError(failureMessage(failure))
    )
  }, [])

  useEffect(() => {
    refreshSavedPrograms()
  }, [refreshSavedPrograms])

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
        window.setTimeout(() => setCopied(false), 1_400)
      },
      () => {
        setCopied(false)
      }
    )
  }, [circles, overlays])

  const onClearOverlays = useCallback(() => {
    setOverlays([])
    setParseError(null)
  }, [setOverlays])

  const onResetCircles = useCallback(() => {
    setCircles(defaultCircleLayout)
  }, [setCircles])

  const applyExpressionInputs = useCallback((inputs: ReadonlyArray<string>, idPrefix: string) => {
    const result = Effect.runSync(Effect.either(canonicalizeInputExpressions(inputs)))
    if (Either.isLeft(result)) {
      setParseError(failureMessage(result.left))
      return
    }
    setOverlays(overlaysFromExpressions(result.right, idPrefix))
    setParseError(null)
  }, [setOverlays])

  const onSaveProgram = useCallback(() => {
    void appRuntime.runPromise(saveProgram({
      name: savedName,
      expressions: programExpressions(overlays),
      circles
    })).then(
      (program) => {
        setSavedName(program.name)
        setSavedError(null)
        refreshSavedPrograms()
      },
      (failure) => setSavedError(failureMessage(failure))
    )
  }, [circles, overlays, refreshSavedPrograms, savedName])

  const onLoadProgram = useCallback((name: string) => {
    void appRuntime.runPromise(loadProgram(name)).then(
      (program) => {
        applyExpressionInputs(program.expressions, `saved-${program.name}`)
        setCircles(program.circles)
        setSavedError(null)
      },
      (failure) => setSavedError(failureMessage(failure))
    )
  }, [applyExpressionInputs, setCircles])

  const onDeleteProgram = useCallback((name: string) => {
    void appRuntime.runPromise(deleteProgram(name)).then(
      () => {
        refreshSavedPrograms()
        setSavedError(null)
      },
      (failure) => setSavedError(failureMessage(failure))
    )
  }, [refreshSavedPrograms])

  const onExampleClick = useCallback((example: LoadedExampleProgram) => {
    if (example.expressions.length === 1) {
      setDraft(example.expressions[0] ?? "")
      setParseError(null)
      return
    }
    applyExpressionInputs(example.expressions, `example-${example.title}`)
  }, [applyExpressionInputs, setDraft])

  const shareSearch = useMemo(
    () => encodeUrlProgram({ expressions: programExpressions(overlays), circles }),
    [circles, overlays]
  )

  return (
    <main className="app-shell">
      <section className="control-panel" aria-label="Expression controls">
        <div className="app-title">
          <h1>Set Visualizer</h1>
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
              spellCheck={false}
              value={draft}
            />
            <button className="primary-button" type="submit">
              <Plus aria-hidden="true" size={17} />
              Add
            </button>
          </div>

          <div className={preview === null ? "preview-line preview-empty" : Either.isRight(preview) ? "preview-line" : "preview-line preview-error"}>
            {preview === null ? "Enter a set expression" : Either.isRight(preview) ? preview.right.canonical : failureMessage(preview.left)}
          </div>
          {parseError !== null ? <div className="inline-error">{parseError}</div> : null}
        </form>

        <div className="operator-grid" aria-label="Operator shortcuts">
          {operatorButtons.map((token) => (
            <button
              aria-label={`Insert ${token}`}
              key={token}
              onClick={() => setDraft((current) => insertToken(current, token))}
              title={`Insert ${token}`}
              type="button"
            >
              {token}
            </button>
          ))}
        </div>

        <section className="examples-section" aria-label="Examples">
          <div className="section-heading">
            <h2>Examples</h2>
            <span>{examples.length}</span>
          </div>
          {exampleStatus === "loading" ? <p className="compact-state">Loading examples...</p> : null}
          {exampleStatus === "error" ? <div className="inline-error">{exampleError ?? "Examples could not be loaded"}</div> : null}
          {exampleStatus === "ready" ? (
            <div className="example-grid">
              {examples.map((example) => (
                <button
                  key={example.title}
                  onClick={() => onExampleClick(example)}
                  title={example.description}
                  type="button"
                >
                  {example.title}
                </button>
              ))}
            </div>
          ) : null}
        </section>

        <div className="toolbar-row">
          <button className="secondary-button" onClick={onCopy} type="button">
            <Copy aria-hidden="true" size={16} />
            {copied ? "Copied" : "Copy URL"}
          </button>
          <button className="secondary-button" onClick={onResetCircles} type="button">
            <RotateCcw aria-hidden="true" size={16} />
            Reset Circles
          </button>
        </div>

        <div className="share-line">
          <Link aria-hidden="true" size={15} />
          <code>{shareSearch}</code>
        </div>

        {urlError !== null ? <div className="inline-error">{urlError}</div> : null}

        <section className="saved-section" aria-label="Saved programs">
          <div className="section-heading">
            <h2>Saved</h2>
            <span>{savedPrograms.length}</span>
          </div>
          <div className="saved-form">
            <input
              aria-label="Saved program name"
              onChange={(event) => setSavedName(event.currentTarget.value)}
              placeholder="Program name"
              value={savedName}
            />
            <button className="secondary-button" onClick={onSaveProgram} type="button">
              <Save aria-hidden="true" size={16} />
              Save
            </button>
          </div>
          {savedError !== null ? <div className="inline-error">{savedError}</div> : null}
          {savedPrograms.length === 0 ? (
            <p className="compact-state">No saved programs.</p>
          ) : (
            <ul className="saved-list">
              {savedPrograms.map((program) => (
                <li className="saved-item" key={program.name}>
                  <span>{program.name}</span>
                  <button
                    aria-label={`Load ${program.name}`}
                    className="icon-button"
                    onClick={() => onLoadProgram(program.name)}
                    title="Load saved program"
                    type="button"
                  >
                    <FolderOpen aria-hidden="true" size={16} />
                  </button>
                  <button
                    aria-label={`Delete ${program.name}`}
                    className="icon-button"
                    onClick={() => onDeleteProgram(program.name)}
                    title="Delete saved program"
                    type="button"
                  >
                    <Trash2 aria-hidden="true" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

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
            <p className="empty-state">Add an expression to color matching regions.</p>
          ) : (
            <ul className="overlay-list">
              {overlays.map((overlay) => (
                <li className="overlay-item" key={overlay.id}>
                  <div className="overlay-head">
                    <input
                      aria-label={`Color for ${overlay.canonical}`}
                      className="color-input"
                      onChange={(event) =>
                        setOverlays((current) =>
                          updateOverlayById(current, overlay.id, (entry) => ({
                            ...entry,
                            color: event.currentTarget.value
                          }))
                        )
                      }
                      type="color"
                      value={overlay.color}
                    />
                    <span className="overlay-expression">{overlay.canonical}</span>
                    <button
                      aria-label={overlay.visible ? `Hide ${overlay.canonical}` : `Show ${overlay.canonical}`}
                      className="icon-button"
                      onClick={() =>
                        setOverlays((current) =>
                          updateOverlayById(current, overlay.id, (entry) => ({
                            ...entry,
                            visible: !entry.visible
                          }))
                        )
                      }
                      title={overlay.visible ? "Hide overlay" : "Show overlay"}
                      type="button"
                    >
                      {overlay.visible ? <Eye aria-hidden="true" size={16} /> : <EyeOff aria-hidden="true" size={16} />}
                    </button>
                    <button
                      aria-label={`Remove ${overlay.canonical}`}
                      className="icon-button"
                      onClick={() => setOverlays((current) => current.filter((entry) => entry.id !== overlay.id))}
                      title="Remove overlay"
                      type="button"
                    >
                      <Trash2 aria-hidden="true" size={16} />
                    </button>
                  </div>
                  <label className="opacity-control">
                    <span>Opacity</span>
                    <input
                      max="0.9"
                      min="0.15"
                      onChange={(event) =>
                        setOverlays((current) =>
                          updateOverlayById(current, overlay.id, (entry) => ({
                            ...entry,
                            opacity: Number(event.currentTarget.value)
                          }))
                        )
                      }
                      step="0.01"
                      type="range"
                      value={overlay.opacity}
                    />
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>
      </section>

      <section className="visual-panel" aria-label="Venn diagram">
        <VennCanvas circles={circles} overlays={overlays} setCircles={setCircles} onInspectRegion={setInspectedRegion} />
        <DiagramLegend inspectedRegion={inspectedRegion} />
      </section>
    </main>
  )
}
