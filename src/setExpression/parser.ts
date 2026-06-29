import * as Effect from "effect/Effect"
import { ExpressionParseError } from "./errors"
import {
  empty,
  type ExpressionAst,
  makeBinary,
  makeNot,
  makeSet,
  type SetName,
  universe
} from "./types"

type TokenKind =
  | "set"
  | "universe"
  | "empty"
  | "and"
  | "or"
  | "not"
  | "difference"
  | "xor"
  | "lparen"
  | "rparen"
  | "postfixComplement"

interface Token {
  readonly kind: TokenKind
  readonly text: string
  readonly position: number
  readonly setName?: SetName
}

const isWhitespace = (char: string): boolean => /\s/.test(char)

const isWordChar = (char: string): boolean => /[A-Za-z]/.test(char)

const setNameFromWord = (word: string): SetName | null => {
  const upper = word.toUpperCase()
  if (upper === "A" || upper === "B" || upper === "C") {
    return upper
  }
  return null
}

const readWord = (input: string, start: number): readonly [word: string, end: number] => {
  let end = start
  while (end < input.length && isWordChar(input[end] ?? "")) {
    end += 1
  }
  return [input.slice(start, end), end]
}

const skipWhitespace = (input: string, start: number): number => {
  let index = start
  while (index < input.length && isWhitespace(input[index] ?? "")) {
    index += 1
  }
  return index
}

const isExpressionParseError = (cause: unknown): cause is ExpressionParseError =>
  cause instanceof ExpressionParseError ||
  (typeof cause === "object" &&
    cause !== null &&
    "_tag" in cause &&
    cause._tag === "ExpressionParseError")

const tokenize = (input: string): Effect.Effect<ReadonlyArray<Token>, ExpressionParseError> =>
  Effect.try({
    try: () => {
      const tokens: Array<Token> = []
      let index = 0

      while (index < input.length) {
        const char = input[index] ?? ""

        if (isWhitespace(char)) {
          index += 1
          continue
        }

        const two = input.slice(index, index + 2)
        if (two.toLowerCase() === "^c") {
          tokens.push({ kind: "postfixComplement", text: two, position: index })
          index += 2
          continue
        }

        if (char === "(") {
          tokens.push({ kind: "lparen", text: char, position: index })
          index += 1
          continue
        }

        if (char === ")") {
          tokens.push({ kind: "rparen", text: char, position: index })
          index += 1
          continue
        }

        if (char === "∩" || char === "&") {
          tokens.push({ kind: "and", text: char, position: index })
          index += 1
          continue
        }

        if (char === "∪" || char === "|") {
          tokens.push({ kind: "or", text: char, position: index })
          index += 1
          continue
        }

        if (char === "¬" || char === "!") {
          tokens.push({ kind: "not", text: char, position: index })
          index += 1
          continue
        }

        if (char === "\\" || char === "-") {
          tokens.push({ kind: "difference", text: char, position: index })
          index += 1
          continue
        }

        if (char === "△") {
          tokens.push({ kind: "xor", text: char, position: index })
          index += 1
          continue
        }

        if (char === "'" || char === "ᶜ") {
          tokens.push({ kind: "postfixComplement", text: char, position: index })
          index += 1
          continue
        }

        if (char === "Ω" || char === "∅") {
          tokens.push({
            kind: char === "Ω" ? "universe" : "empty",
            text: char,
            position: index
          })
          index += 1
          continue
        }

        if (isWordChar(char)) {
          const [word, afterWord] = readWord(input, index)
          const lower = word.toLowerCase()
          const nextStart = skipWhitespace(input, afterWord)
          const [nextWord, afterNextWord] = readWord(input, nextStart)
          const nextLower = nextWord.toLowerCase()
          const setName = setNameFromWord(word)

          if (setName !== null) {
            tokens.push({ kind: "set", text: word, position: index, setName })
            index = afterWord
            continue
          }

          if (lower === "sample" && nextLower === "space") {
            tokens.push({
              kind: "universe",
              text: input.slice(index, afterNextWord),
              position: index
            })
            index = afterNextWord
            continue
          }

          if (lower === "symmetric" && nextLower === "difference") {
            tokens.push({
              kind: "xor",
              text: input.slice(index, afterNextWord),
              position: index
            })
            index = afterNextWord
            continue
          }

          if (lower === "u" || lower === "omega" || lower === "s") {
            tokens.push({ kind: "universe", text: word, position: index })
            index = afterWord
            continue
          }

          if (lower === "empty") {
            tokens.push({ kind: "empty", text: word, position: index })
            index = afterWord
            continue
          }

          if (lower === "and" || lower === "cap" || lower === "intersection") {
            tokens.push({ kind: "and", text: word, position: index })
            index = afterWord
            continue
          }

          if (lower === "or" || lower === "cup" || lower === "union") {
            tokens.push({ kind: "or", text: word, position: index })
            index = afterWord
            continue
          }

          if (lower === "not" || lower === "complement") {
            tokens.push({ kind: "not", text: word, position: index })
            index = afterWord
            continue
          }

          if (lower === "minus" || lower === "except" || lower === "difference") {
            tokens.push({ kind: "difference", text: word, position: index })
            index = afterWord
            continue
          }

          if (lower === "xor") {
            tokens.push({ kind: "xor", text: word, position: index })
            index = afterWord
            continue
          }

          throw ExpressionParseError.make({
            message: `Unexpected word "${word}"`,
            input,
            position: index
          })
        }

        throw ExpressionParseError.make({
          message: `Unexpected character "${char}"`,
          input,
          position: index
        })
      }

      return tokens
    },
    catch: (cause) =>
      isExpressionParseError(cause)
        ? cause
        : ExpressionParseError.make({
            message: "Could not tokenize expression",
            input,
            position: 0
          })
  })

class Parser {
  private index = 0

  constructor(
    private readonly input: string,
    private readonly tokens: ReadonlyArray<Token>
  ) {}

  parse(): Effect.Effect<ExpressionAst, ExpressionParseError> {
    return Effect.gen(this, function*() {
      const expression = yield* this.parseUnion()
      const token = this.peek()
      if (token !== undefined) {
        return yield* this.fail(`Unexpected token "${token.text}"`, token.position)
      }
      return expression
    })
  }

  private parseUnion(): Effect.Effect<ExpressionAst, ExpressionParseError> {
    return Effect.gen(this, function*() {
      let expression = yield* this.parseXor()
      while (this.match("or") !== undefined) {
        const right = yield* this.parseXor()
        expression = makeBinary("or", expression, right)
      }
      return expression
    })
  }

  private parseXor(): Effect.Effect<ExpressionAst, ExpressionParseError> {
    return Effect.gen(this, function*() {
      let expression = yield* this.parseDifference()
      while (this.match("xor") !== undefined) {
        const right = yield* this.parseDifference()
        expression = makeBinary("xor", expression, right)
      }
      return expression
    })
  }

  private parseDifference(): Effect.Effect<ExpressionAst, ExpressionParseError> {
    return Effect.gen(this, function*() {
      let expression = yield* this.parseIntersection()
      while (this.match("difference") !== undefined) {
        const right = yield* this.parseIntersection()
        expression = makeBinary("difference", expression, right)
      }
      return expression
    })
  }

  private parseIntersection(): Effect.Effect<ExpressionAst, ExpressionParseError> {
    return Effect.gen(this, function*() {
      let expression = yield* this.parseComplement()
      while (this.match("and") !== undefined) {
        const right = yield* this.parseComplement()
        expression = makeBinary("and", expression, right)
      }
      return expression
    })
  }

  private parseComplement(): Effect.Effect<ExpressionAst, ExpressionParseError> {
    return Effect.gen(this, function*() {
      if (this.match("not") !== undefined) {
        const expression = yield* this.parseComplement()
        return makeNot(expression)
      }

      let expression = yield* this.parsePrimary()
      while (this.match("postfixComplement") !== undefined) {
        expression = makeNot(expression)
      }
      return expression
    })
  }

  private parsePrimary(): Effect.Effect<ExpressionAst, ExpressionParseError> {
    const token = this.peek()
    if (token === undefined) {
      return this.fail("Expected an expression", this.input.length)
    }

    if (token.kind === "set") {
      this.index += 1
      if (token.setName === undefined) {
        return this.fail("Expected set name", token.position)
      }
      return Effect.succeed(makeSet(token.setName))
    }

    if (token.kind === "universe") {
      this.index += 1
      return Effect.succeed(universe)
    }

    if (token.kind === "empty") {
      this.index += 1
      return Effect.succeed(empty)
    }

    if (token.kind === "lparen") {
      this.index += 1
      return Effect.gen(this, function*() {
        const expression = yield* this.parseUnion()
        const closing = this.match("rparen")
        if (closing === undefined) {
          return yield* this.fail("Expected closing parenthesis", token.position)
        }
        return expression
      })
    }

    return this.fail(`Expected an expression before "${token.text}"`, token.position)
  }

  private peek(): Token | undefined {
    return this.tokens[this.index]
  }

  private match(kind: TokenKind): Token | undefined {
    const token = this.peek()
    if (token?.kind !== kind) {
      return undefined
    }
    this.index += 1
    return token
  }

  private fail(message: string, position: number): Effect.Effect<never, ExpressionParseError> {
    return Effect.fail(ExpressionParseError.make({ message, input: this.input, position }))
  }
}

export const parseSetExpression = (
  input: string
): Effect.Effect<ExpressionAst, ExpressionParseError> =>
  Effect.gen(function*() {
    const trimmed = input.trim()
    if (trimmed.length === 0) {
      return yield* Effect.fail(
        ExpressionParseError.make({
          message: "Expected an expression",
          input,
          position: 0
        })
      )
    }

    const tokens = yield* tokenize(trimmed)
    return yield* new Parser(trimmed, tokens).parse()
  })
