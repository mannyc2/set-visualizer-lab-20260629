import type { ExpressionAst, MembershipMask } from "./types"
import { membershipMasks, setBits } from "./types"

export const evaluateExpression = (
  expression: ExpressionAst,
  mask: MembershipMask
): boolean => {
  switch (expression._tag) {
    case "set":
      return (mask & setBits[expression.name]) !== 0
    case "universe":
      return true
    case "empty":
      return false
    case "not":
      return !evaluateExpression(expression.expression, mask)
    case "binary": {
      const left = evaluateExpression(expression.left, mask)
      const right = evaluateExpression(expression.right, mask)
      switch (expression.operator) {
        case "and":
          return left && right
        case "or":
          return left || right
        case "difference":
          return left && !right
        case "xor":
          return left !== right
      }
    }
  }
}

export const selectedMasks = (expression: ExpressionAst): ReadonlyArray<MembershipMask> =>
  membershipMasks.filter((mask) => evaluateExpression(expression, mask))
