import * as Atom from "@effect-atom/atom/Atom"
import { defaultCircleLayout } from "../venn/geometry"
import type { CircleLayout } from "../venn/types"
import type { OverlayEntry } from "./overlays"

export const circlesAtom = Atom.make<CircleLayout>(defaultCircleLayout)

export const overlaysAtom = Atom.make<ReadonlyArray<OverlayEntry>>([])

export const draftExpressionAtom = Atom.make("A cap B")

export const urlErrorAtom = Atom.make<string | null>(null)
