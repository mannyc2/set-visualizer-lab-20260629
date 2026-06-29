export type SetName = "A" | "B" | "C"

export type MembershipMask = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7

export type BinaryOperator = "and" | "or" | "difference" | "xor"

export interface SetExpression {
  readonly _tag: "set"
  readonly name: SetName
}

export interface UniverseExpression {
  readonly _tag: "universe"
}

export interface EmptyExpression {
  readonly _tag: "empty"
}

export interface NotExpression {
  readonly _tag: "not"
  readonly expression: ExpressionAst
}

export interface BinaryExpression {
  readonly _tag: "binary"
  readonly operator: BinaryOperator
  readonly left: ExpressionAst
  readonly right: ExpressionAst
}

export type ExpressionAst =
  | SetExpression
  | UniverseExpression
  | EmptyExpression
  | NotExpression
  | BinaryExpression

export const membershipMasks: ReadonlyArray<MembershipMask> = [0, 1, 2, 3, 4, 5, 6, 7]

export const setBits: Record<SetName, MembershipMask> = {
  A: 1,
  B: 2,
  C: 4
}

export const makeSet = (name: SetName): SetExpression => ({ _tag: "set", name })

export const universe: UniverseExpression = { _tag: "universe" }

export const empty: EmptyExpression = { _tag: "empty" }

export const makeNot = (expression: ExpressionAst): NotExpression => ({
  _tag: "not",
  expression
})

export const makeBinary = (
  operator: BinaryOperator,
  left: ExpressionAst,
  right: ExpressionAst
): BinaryExpression => ({
  _tag: "binary",
  operator,
  left,
  right
})
