import * as KeyValueStore from "@effect/platform/KeyValueStore"
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import type { CircleLayout } from "../venn/types"

const storageKey = "set-visualizer:saved-programs:v1"

export interface SavedProgram {
  readonly name: string
  readonly expressions: ReadonlyArray<string>
  readonly circles: CircleLayout
  readonly createdAt: string
  readonly updatedAt: string
}

export interface SavedProgramInput {
  readonly name: string
  readonly expressions: ReadonlyArray<string>
  readonly circles: CircleLayout
}

export type SavedProgramsState = ReadonlyArray<SavedProgram>

export interface SavedProgramsErrorFields {
  readonly message: string
  readonly cause?: unknown
}

export class SavedProgramsError extends Data.TaggedError("SavedProgramsError")<SavedProgramsErrorFields> {
  static make(fields: SavedProgramsErrorFields): SavedProgramsError {
    return new SavedProgramsError(fields)
  }
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value)

const isStringArray = (value: unknown): value is ReadonlyArray<string> =>
  Array.isArray(value) && value.every((entry) => typeof entry === "string")

const savedSetNames: ReadonlyArray<keyof CircleLayout> = ["A", "B", "C"]

const isCircleLayout = (value: unknown): value is CircleLayout => {
  if (!isRecord(value)) {
    return false
  }

  for (const setName of savedSetNames) {
    const circle = value[setName]
    if (!isRecord(circle) || !isRecord(circle.center)) {
      return false
    }
    if (
      !isFiniteNumber(circle.center.x) ||
      !isFiniteNumber(circle.center.y) ||
      !isFiniteNumber(circle.radius)
    ) {
      return false
    }
  }

  return true
}

const decodeSavedProgram = (value: unknown): SavedProgram | null => {
  if (!isRecord(value)) {
    return null
  }

  const { name, expressions, circles, createdAt, updatedAt } = value
  if (
    typeof name !== "string" ||
    name.trim().length === 0 ||
    !isStringArray(expressions) ||
    !isCircleLayout(circles) ||
    typeof createdAt !== "string" ||
    typeof updatedAt !== "string"
  ) {
    return null
  }

  return { name, expressions, circles, createdAt, updatedAt }
}

const parseSavedPrograms = (raw: string): Effect.Effect<SavedProgramsState, SavedProgramsError> =>
  Effect.try({
    try: () => {
      const parsed: unknown = JSON.parse(raw)
      return parsed
    },
    catch: (cause) => SavedProgramsError.make({ message: "Saved programs could not be decoded", cause })
  }).pipe(
    Effect.flatMap((value) => {
      if (!Array.isArray(value)) {
        return Effect.fail(SavedProgramsError.make({ message: "Saved programs storage is not a list" }))
      }

      const decoded: Array<SavedProgram> = []
      for (const entry of value) {
        const program = decodeSavedProgram(entry)
        if (program === null) {
          return Effect.fail(SavedProgramsError.make({ message: "Saved programs storage has an invalid entry" }))
        }
        decoded.push(program)
      }

      return Effect.succeed(decoded)
    })
  )

const readSavedPrograms = Effect.gen(function*() {
  const store = yield* KeyValueStore.KeyValueStore
  const stored = yield* store.get(storageKey).pipe(
    Effect.mapError((cause) => SavedProgramsError.make({ message: "Saved programs could not be read", cause }))
  )

  if (Option.isNone(stored)) {
    return []
  }

  return yield* parseSavedPrograms(stored.value)
})

const writeSavedPrograms = (programs: SavedProgramsState): Effect.Effect<void, SavedProgramsError, KeyValueStore.KeyValueStore> =>
  Effect.gen(function*() {
    const store = yield* KeyValueStore.KeyValueStore
    yield* store.set(storageKey, JSON.stringify(programs)).pipe(
      Effect.mapError((cause) => SavedProgramsError.make({ message: "Saved programs could not be written", cause }))
    )
  })

const sortPrograms = (programs: SavedProgramsState): SavedProgramsState =>
  [...programs].sort((left, right) => left.name.localeCompare(right.name))

const normalizeName = (name: string): Effect.Effect<string, SavedProgramsError> => {
  const trimmed = name.trim()
  if (trimmed.length === 0) {
    return Effect.fail(SavedProgramsError.make({ message: "Program name is required" }))
  }
  return Effect.succeed(trimmed)
}

export const listSavedPrograms = readSavedPrograms.pipe(Effect.map(sortPrograms))

export const saveProgram = Effect.fn("saveProgram")(function*(input: SavedProgramInput) {
  const name = yield* normalizeName(input.name)
  const programs = yield* readSavedPrograms
  const now = yield* Effect.sync(() => new Date().toISOString())
  const existing = programs.find((program) => program.name === name)
  const saved: SavedProgram = {
    name,
    expressions: [...input.expressions],
    circles: input.circles,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  }
  const next = sortPrograms([
    ...programs.filter((program) => program.name !== name),
    saved
  ])
  yield* writeSavedPrograms(next)
  return saved
})

export const loadProgram = Effect.fn("loadProgram")(function*(nameInput: string) {
  const name = yield* normalizeName(nameInput)
  const programs = yield* readSavedPrograms
  const program = programs.find((entry) => entry.name === name)
  if (program === undefined) {
    return yield* Effect.fail(SavedProgramsError.make({ message: `Saved program "${name}" was not found` }))
  }
  return program
})

export const deleteProgram = Effect.fn("deleteProgram")(function*(nameInput: string) {
  const name = yield* normalizeName(nameInput)
  const programs = yield* readSavedPrograms
  yield* writeSavedPrograms(programs.filter((program) => program.name !== name))
})
