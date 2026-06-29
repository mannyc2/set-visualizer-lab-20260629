import { expect, test, type Locator } from "@playwright/test"

interface Pixel {
  readonly r: number
  readonly g: number
  readonly b: number
  readonly a: number
}

interface SamplePoint {
  readonly x: number
  readonly y: number
}

const pixelAtSample = async (
  canvas: Locator,
  point: SamplePoint
): Promise<Pixel> =>
  canvas.evaluate((node, sample) => {
    if (!(node instanceof HTMLCanvasElement)) {
      throw new Error("Expected a canvas element")
    }
    const context = node.getContext("2d")
    if (context === null) {
      throw new Error("Canvas context unavailable")
    }
    const size = Math.min(node.width, node.height)
    const x = Math.floor((node.width - size) / 2 + sample.x * size)
    const y = Math.floor((node.height - size) / 2 + sample.y * size)
    const data = context.getImageData(x, y, 1, 1).data
    return { r: data[0] ?? 0, g: data[1] ?? 0, b: data[2] ?? 0, a: data[3] ?? 0 }
  }, point)

const colorDistance = (left: Pixel, right: Pixel): number =>
  Math.abs(left.r - right.r) + Math.abs(left.g - right.g) + Math.abs(left.b - right.b)

const pointOnCanvas = async (
  canvas: Locator,
  point: SamplePoint
): Promise<{ readonly x: number; readonly y: number }> => {
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  if (box === null) {
    return { x: 0, y: 0 }
  }
  return {
    x: box.x + box.width * point.x,
    y: box.y + box.height * point.y
  }
}

test("adds canonical overlays and colors sampled regions", async ({ page }) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })
  const canvas = page.getByTestId("venn-canvas")

  await expect(input).toHaveValue("A cap B")
  const tripleBefore = await pixelAtSample(canvas, { x: 0.5, y: 0.52 })
  const aOnlyBefore = await pixelAtSample(canvas, { x: 0.25, y: 0.35 })

  await input.fill("A cap B")
  await page.getByRole("button", { name: "Add" }).click()
  await expect(page.getByText("A ∩ B").first()).toBeVisible()

  const tripleAfterIntersection = await pixelAtSample(canvas, { x: 0.5, y: 0.52 })
  const aOnlyAfterIntersection = await pixelAtSample(canvas, { x: 0.25, y: 0.35 })
  expect(colorDistance(tripleBefore, tripleAfterIntersection)).toBeGreaterThan(40)
  expect(colorDistance(aOnlyBefore, aOnlyAfterIntersection)).toBeLessThan(15)

  await input.fill("A or B")
  await page.getByRole("button", { name: "Add" }).click()
  await expect(page.getByText("A ∪ B").first()).toBeVisible()

  const aOnlyAfterUnion = await pixelAtSample(canvas, { x: 0.25, y: 0.35 })
  expect(colorDistance(aOnlyAfterIntersection, aOnlyAfterUnion)).toBeGreaterThan(35)
  await expect.poll(() => page.url()).toContain("e=A+%E2%88%A9+B")
  await expect.poll(() => page.url()).toContain("e=A+%E2%88%AA+B")
})

test("mask-aware default styles keep overlapping regions readable without serializing styles", async ({ page }) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })
  const canvas = page.getByTestId("venn-canvas")

  await input.fill("A")
  await page.getByRole("button", { name: "Add" }).click()
  await expect(page.getByText("A").first()).toBeVisible()

  await input.fill("B")
  await page.getByRole("button", { name: "Add" }).click()
  await expect(page.getByText("B").first()).toBeVisible()

  await input.fill("A cap B")
  await page.getByRole("button", { name: "Add" }).click()
  await expect(page.getByText("A ∩ B").first()).toBeVisible()

  const colorInputs = page.locator(".color-input")
  await expect(colorInputs).toHaveCount(3)
  const colors = await colorInputs.evaluateAll((nodes) =>
    nodes.map((node) => node instanceof HTMLInputElement ? node.value : "")
  )
  expect(new Set(colors).size).toBe(3)

  const aOnly = await pixelAtSample(canvas, { x: 0.25, y: 0.35 })
  const bOnly = await pixelAtSample(canvas, { x: 0.75, y: 0.35 })
  const intersectionOnly = await pixelAtSample(canvas, { x: 0.5, y: 0.32 })
  expect(colorDistance(aOnly, bOnly)).toBeGreaterThan(30)
  expect(colorDistance(aOnly, intersectionOnly)).toBeGreaterThan(30)
  expect(colorDistance(bOnly, intersectionOnly)).toBeGreaterThan(30)

  await expect.poll(() => new URL(page.url()).searchParams.getAll("e")).toEqual(["A", "B", "A ∩ B"])
  const search = new URL(page.url()).search
  expect(search).not.toContain("%23")
  expect(search).not.toContain("opacity")
  for (const color of colors) {
    expect(search).not.toContain(color.slice(1))
  }
})

test("dragging a circle writes declarative layout state", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Desktop mouse drag coverage is sufficient; mobile has layout smoke coverage.")
  await page.goto("/")
  const canvas = page.getByTestId("venn-canvas")
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  if (box === null) {
    return
  }

  const start = {
    x: box.x + box.width * 0.38,
    y: box.y + box.height * 0.42
  }
  const end = {
    x: box.x + box.width * 0.45,
    y: box.y + box.height * 0.48
  }

  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(end.x, end.y, { steps: 8 })
  await page.mouse.up()

  await expect.poll(() => new URL(page.url()).searchParams.get("c")).not.toBeNull()
  expect(new URL(page.url()).searchParams.get("c")).toContain("A:")
})

test("shows semantic legend and colors the sample space for Ω", async ({ page }) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })
  const canvas = page.getByTestId("venn-canvas")
  const legend = page.getByLabel("Diagram legend")

  await expect(legend.getByText("Set A")).toBeVisible()
  await expect(legend.getByText("Set B")).toBeVisible()
  await expect(legend.getByText("Set C")).toBeVisible()
  await expect(legend.getByText("Sample space")).toBeVisible()
  await expect(legend.getByText("Outside all sets")).toBeVisible()

  const outsideBefore = await pixelAtSample(canvas, { x: 0.08, y: 0.08 })
  await input.fill("Ω")
  await page.getByRole("button", { name: "Add" }).click()
  await expect(page.getByText("Ω").first()).toBeVisible()
  await expect.poll(() => new URL(page.url()).searchParams.getAll("e")).toEqual(["Ω"])

  const outsideAfter = await pixelAtSample(canvas, { x: 0.08, y: 0.08 })
  expect(colorDistance(outsideBefore, outsideAfter)).toBeGreaterThan(40)
})

test("clears successful submissions, preserves invalid drafts, and inspects regions", async ({ page }) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })
  const canvas = page.getByTestId("venn-canvas")

  await input.fill("A cap B")
  await page.getByRole("button", { name: "Add" }).click()
  await expect(input).toHaveValue("")
  await expect(page.getByText("Enter a set expression")).toBeVisible()

  await input.fill("A maybe B")
  await page.getByRole("button", { name: "Add" }).click()
  await expect(input).toHaveValue("A maybe B")
  await expect(page.getByText(/Expected|Invalid|Unexpected/).first()).toBeVisible()

  await canvas.scrollIntoViewIfNeeded()
  const aOnly = await pointOnCanvas(canvas, { x: 0.25, y: 0.35 })
  await page.mouse.move(aOnly.x, aOnly.y)
  await expect(page.getByText("A ∩ Bᶜ ∩ Cᶜ")).toBeVisible()

  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  if (box !== null) {
    await page.mouse.move(box.x - 8, box.y - 8)
    await expect(page.getByText("Outside sample space")).toBeVisible()
  }
})

test("clears all overlays and removes expression URL params", async ({ page }) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })

  await input.fill("A")
  await page.getByRole("button", { name: "Add" }).click()
  await input.fill("B")
  await page.getByRole("button", { name: "Add" }).click()
  await expect(page.locator(".overlay-item")).toHaveCount(2)

  await page.getByRole("button", { name: "Clear all" }).click()
  await expect(page.getByText("Add an expression to color matching regions.")).toBeVisible()
  await expect(page.locator(".overlay-item")).toHaveCount(0)
  await expect.poll(() => new URL(page.url()).searchParams.getAll("e")).toEqual([])
})

test("saves, reloads, and loads a local program", async ({ page }) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })

  await input.fill("A cap B")
  await page.getByRole("button", { name: "Add" }).click()
  await page.getByRole("textbox", { name: "Saved program name" }).fill("Intersection")
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("button", { name: "Load Intersection" })).toBeVisible()

  await page.reload()
  await expect(page.getByRole("button", { name: "Load Intersection" })).toBeVisible()
  await page.getByRole("button", { name: "Load Intersection" }).click()
  await expect(page.getByText("A ∩ B").first()).toBeVisible()
  await expect.poll(() => page.url()).toContain("e=A+%E2%88%A9+B")
})

test("loads examples from the static catalog", async ({ page }) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })

  await page.getByRole("button", { name: "Intersection" }).click()
  await expect(input).toHaveValue("A ∩ B")
  await page.getByRole("button", { name: "Add" }).click()
  await expect(page.getByText("A ∩ B").first()).toBeVisible()
})

test("mobile layout keeps controls and canvas within the viewport", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("textbox", { name: "Expression" })).toBeVisible()
  await expect(page.getByTestId("venn-canvas")).toBeVisible()

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})
