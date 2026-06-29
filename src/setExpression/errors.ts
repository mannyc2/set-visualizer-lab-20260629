import * as Data from "effect/Data"

export interface ExpressionParseErrorFields {
  readonly message: string
  readonly input: string
  readonly position: number
}

export class ExpressionParseError extends Data.TaggedError("ExpressionParseError")<ExpressionParseErrorFields> {
  static make(fields: ExpressionParseErrorFields): ExpressionParseError {
    return new ExpressionParseError(fields)
  }
}
