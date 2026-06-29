import { test } from "bun:test"
import * as Effect from "effect/Effect"

export const testEffect = (
  name: string,
  run: () => Effect.Effect<unknown, unknown, never>
): void => {
  test(name, () => {
    Effect.runSync(run())
  })
}
