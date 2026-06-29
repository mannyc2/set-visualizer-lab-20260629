import * as KeyValueStore from "@effect/platform/KeyValueStore"
import { describe, expect } from "bun:test"
import * as Effect from "effect/Effect"
import {
  deleteProgram,
  listSavedPrograms,
  loadProgram,
  saveProgram
} from "../../../src/effect/savedPrograms"
import { defaultCircleLayout, moveCircle } from "../../../src/venn/geometry"
import { testEffect } from "../helpers/effectTest"

const withMemoryStore = <A, E>(effect: Effect.Effect<A, E, KeyValueStore.KeyValueStore>) =>
  effect.pipe(Effect.provide(KeyValueStore.layerMemory))

describe("saved programs", () => {
  testEffect("lists empty storage as an empty list", () =>
    withMemoryStore(
      Effect.gen(function*() {
        const programs = yield* listSavedPrograms
        expect(programs).toEqual([])
      })
    )
  )

  testEffect("saves and loads expressions with circle layout", () =>
    withMemoryStore(
      Effect.gen(function*() {
        const circles = moveCircle(defaultCircleLayout, "A", { x: 0.31, y: 0.44 })
        yield* saveProgram({ name: "Intersection", expressions: ["A ∩ B"], circles })
        const loaded = yield* loadProgram("Intersection")

        expect(loaded.expressions).toEqual(["A ∩ B"])
        expect(loaded.circles.A.center.x).toBe(0.31)
        expect(loaded.circles.A.center.y).toBe(0.44)
      })
    )
  )

  testEffect("updates existing names without duplicating them", () =>
    withMemoryStore(
      Effect.gen(function*() {
        yield* saveProgram({ name: "Union", expressions: ["A"], circles: defaultCircleLayout })
        yield* saveProgram({ name: "Union", expressions: ["A ∪ B"], circles: defaultCircleLayout })
        const programs = yield* listSavedPrograms

        expect(programs).toHaveLength(1)
        expect(programs[0]?.expressions).toEqual(["A ∪ B"])
      })
    )
  )

  testEffect("deletes a program", () =>
    withMemoryStore(
      Effect.gen(function*() {
        yield* saveProgram({ name: "Complement", expressions: ["Aᶜ"], circles: defaultCircleLayout })
        yield* deleteProgram("Complement")
        const programs = yield* listSavedPrograms

        expect(programs).toEqual([])
      })
    )
  )

  testEffect("fails typed on corrupt stored JSON", () =>
    withMemoryStore(
      Effect.gen(function*() {
        const store = yield* KeyValueStore.KeyValueStore
        yield* store.set("set-visualizer:saved-programs:v1", "{")
        const error = yield* Effect.flip(listSavedPrograms)

        expect(error._tag).toBe("SavedProgramsError")
      })
    )
  )
})
