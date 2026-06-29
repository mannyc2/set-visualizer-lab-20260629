import type { SetName } from "../setExpression/types"

export interface SetDisplayStyle {
  readonly name: SetName
  readonly label: string
  readonly stroke: string
  readonly description: string
}

export const setDisplayStyles: Readonly<Record<SetName, SetDisplayStyle>> = {
  A: { name: "A", label: "A", stroke: "#0072b2", description: "Set A" },
  B: { name: "B", label: "B", stroke: "#d55e00", description: "Set B" },
  C: { name: "C", label: "C", stroke: "#009e73", description: "Set C" }
}
