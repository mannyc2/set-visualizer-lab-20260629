import type { BinaryOperator, ExpressionAst } from "./types"

const precedence = (expression: ExpressionAst): number => {
  switch (expression._tag) {
    case "set":
    case "universe":
    case "empty":
      return 6
    case "not":
      return 5
    case "binary":
      switch (expression.operator) {
        case "and":
          return 4
        case "difference":
          return 3
        case "xor":
          return 2
        case "or":
          return 1
      }
  }
}

const operatorSymbol = (operator: BinaryOperator): string => {
  switch (operator) {
    case "and":
      return "∩"
    case "or":
      return "∪"
    case "difference":
      return "\\"
    case "xor":
      return "△"
  }
}

const formatWithParentPrecedence = (
  expression: ExpressionAst,
  parentPrecedence: number,
  isRightDifference = false
): string => {
  const formatted = formatExpression(expression)
  const expressionPrecedence = precedence(expression)
  if (expressionPrecedence < parentPrecedence || (isRightDifference && expressionPrecedence <= parentPrecedence)) {
    return `(${formatted})`
  }
  return formatted
}

export const formatExpression = (expression: ExpressionAst): string => {
  switch (expression._tag) {
    case "set":
      return expression.name
    case "universe":
      return "Ω"
    case "empty":
      return "∅"
    case "not": {
      const inner = expression.expression
      const formatted = inner._tag === "set" || inner._tag === "universe" || inner._tag === "empty"
        ? formatExpression(inner)
        : `(${formatExpression(inner)})`
      return `${formatted}ᶜ`
    }
    case "binary": {
      const parent = precedence(expression)
      const left = formatWithParentPrecedence(expression.left, parent)
      const right = formatWithParentPrecedence(
        expression.right,
        parent,
        expression.operator === "difference"
      )
      return `${left} ${operatorSymbol(expression.operator)} ${right}`
    }
  }
}
