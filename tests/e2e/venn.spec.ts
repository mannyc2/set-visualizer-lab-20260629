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

interface ElementBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

const expectBoxesWithin = (actual: ElementBox, expected: ElementBox, tolerance = 1): void => {
  expect(Math.abs(actual.x - expected.x)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.y - expected.y)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.width - expected.width)).toBeLessThanOrEqual(tolerance)
  expect(Math.abs(actual.height - expected.height)).toBeLessThanOrEqual(tolerance)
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

  await expect(input).toHaveValue("")
  await expect(input).toHaveAttribute("placeholder", "A and B, not A, A minus B")
  await expect(page.getByText("Try A and B, not A, or sample space")).toBeVisible()
  const tripleBefore = await pixelAtSample(canvas, { x: 0.5, y: 0.52 })
  const aOnlyBefore = await pixelAtSample(canvas, { x: 0.25, y: 0.35 })

  await input.fill("A cap B")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByText("A ∩ B").first()).toBeVisible()

  const tripleAfterIntersection = await pixelAtSample(canvas, { x: 0.5, y: 0.52 })
  const aOnlyAfterIntersection = await pixelAtSample(canvas, { x: 0.25, y: 0.35 })
  expect(colorDistance(tripleBefore, tripleAfterIntersection)).toBeGreaterThan(40)
  expect(colorDistance(aOnlyBefore, aOnlyAfterIntersection)).toBeLessThan(15)

  await input.fill("A or B")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByText("A ∪ B").first()).toBeVisible()

  const aOnlyAfterUnion = await pixelAtSample(canvas, { x: 0.25, y: 0.35 })
  expect(colorDistance(aOnlyAfterIntersection, aOnlyAfterUnion)).toBeGreaterThan(35)
  await expect.poll(() => page.url()).toContain("e=A+%E2%88%A9+B")
  await expect.poll(() => page.url()).toContain("e=A+%E2%88%AA+B")
})

test("copies the current share link from the title action", async ({ page }) => {
  await page.addInitScript(() => {
    let copiedText = ""
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: {
        readText: () => Promise.resolve(copiedText),
        writeText: (text: string) => {
          copiedText = text
          return Promise.resolve()
        }
      }
    })
  })

  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })

  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible()
  await input.fill("A cap B")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByText(/\?v=1/)).toHaveCount(0)
  await page.getByRole("button", { name: "Copy link" }).click()

  await expect.poll(() => page.evaluate(() => window.navigator.clipboard.readText()))
    .toBe("http://127.0.0.1:5188/?v=1&e=A+%E2%88%A9+B")
})

test("mask-aware default styles keep overlapping regions readable without serializing styles", async ({ page }) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })
  const canvas = page.getByTestId("venn-canvas")

  await input.fill("A")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByText("A").first()).toBeVisible()

  await input.fill("B")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByText("B").first()).toBeVisible()

  await input.fill("A cap B")
  await page.getByRole("button", { name: "Add", exact: true }).click()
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

test("progressively discloses per-overlay opacity controls", async ({ page }) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })
  const canvas = page.getByTestId("venn-canvas")

  await input.fill("A")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByRole("slider", { name: "Opacity for A" })).toHaveCount(0)

  const before = await pixelAtSample(canvas, { x: 0.25, y: 0.35 })
  await page.getByRole("button", { name: "Adjust opacity for A" }).click()
  const slider = page.getByRole("slider", { name: "Opacity for A" })
  await expect(slider).toBeVisible()
  const originalOpacity = Number(await slider.inputValue())
  expect(originalOpacity).toBeGreaterThanOrEqual(0.15)
  expect(originalOpacity).toBeLessThanOrEqual(0.9)
  const changedOpacity = originalOpacity > 0.5 ? "0.15" : "0.9"

  await slider.focus()
  await slider.press(originalOpacity > 0.5 ? "Home" : "End")
  await expect(slider).toHaveValue(changedOpacity)

  const after = await pixelAtSample(canvas, { x: 0.25, y: 0.35 })
  expect(colorDistance(before, after)).toBeGreaterThan(20)
  expect(new URL(page.url()).search).not.toContain("opacity")

  await input.click()
  await expect(page.getByRole("slider", { name: "Opacity for A" })).toHaveCount(0)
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
  const legend = page.getByRole("complementary", { name: "Diagram legend" })

  await page.getByRole("button", { name: "Show diagram legend" }).click()
  await expect(legend).toBeVisible()
  await expect(legend.getByLabel("Set A")).toBeVisible()
  await expect(legend.getByLabel("Set B")).toBeVisible()
  await expect(legend.getByLabel("Set C")).toBeVisible()
  await expect(legend.getByText("A ∩ Bᶜ ∩ Cᶜ")).toHaveCount(0)
  await expect(legend.getByText("Aᶜ ∩ Bᶜ ∩ Cᶜ")).toHaveCount(0)
  await expect(legend.getByText(/sample space/i)).toHaveCount(0)

  const outsideBefore = await pixelAtSample(canvas, { x: 0.08, y: 0.08 })
  await input.fill("Ω")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByText("Ω").first()).toBeVisible()
  await expect.poll(() => new URL(page.url()).searchParams.getAll("e")).toEqual(["Ω"])

  const outsideAfter = await pixelAtSample(canvas, { x: 0.08, y: 0.08 })
  expect(colorDistance(outsideBefore, outsideAfter)).toBeGreaterThan(40)
})

test("clears successful submissions, preserves invalid drafts, and highlights or adds hovered regions", async ({ page }, testInfo) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })
  const canvas = page.getByTestId("venn-canvas")
  const legend = page.getByRole("complementary", { name: "Diagram legend" })

  await input.fill("A cap B")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(input).toHaveValue("")
  await expect(page.getByText("Try A and B, not A, or sample space")).toBeVisible()

  await input.fill("A maybe B")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(input).toHaveValue("A maybe B")
  await expect(page.getByText(/Expected|Invalid|Unexpected/).first()).toBeVisible()

  if (testInfo.project.name === "mobile") {
    return
  }

  await page.getByRole("button", { name: "Show diagram legend" }).click()
  await expect(legend).toBeVisible()

  await canvas.scrollIntoViewIfNeeded()
  const aOnly = await pointOnCanvas(canvas, { x: 0.25, y: 0.35 })
  await page.mouse.move(aOnly.x, aOnly.y)
  await expect(legend.locator('[aria-current="true"]')).toContainText("Set A")
  await expect(legend.getByText("A ∩ Bᶜ ∩ Cᶜ")).toHaveCount(0)

  await page.mouse.click(aOnly.x, aOnly.y)
  await page.getByRole("menuitem", { name: /Add region A ∩ Bᶜ ∩ Cᶜ/ }).click()
  await expect(page.locator(".overlay-expression", { hasText: "A ∩ Bᶜ ∩ Cᶜ" })).toBeVisible()
  await canvas.scrollIntoViewIfNeeded()
  const addedAOnly = await pointOnCanvas(canvas, { x: 0.25, y: 0.35 })
  await page.mouse.move(addedAOnly.x, addedAOnly.y)
  const activeRows = legend.locator('[aria-current="true"]')
  await expect(activeRows).toContainText(["Set A", "A ∩ Bᶜ ∩ Cᶜ"])
  const activeWeights = await activeRows.locator("strong").evaluateAll((nodes) =>
    nodes.map((node) => window.getComputedStyle(node).fontWeight)
  )
  expect(new Set(activeWeights).size).toBe(1)

  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  if (box !== null) {
    await page.mouse.move(box.x - 8, box.y - 8)
    await expect(legend.locator('[aria-current="true"]')).toHaveCount(0)
  }
})

test("clears all overlays and removes expression URL params", async ({ page }) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: "Expression" })

  await input.fill("A")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await input.fill("B")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.locator(".overlay-entry-item")).toHaveCount(2)

  await page.getByRole("button", { name: "Clear all" }).click()
  await expect(page.getByText("Start with an example")).toBeVisible()
  await expect(page.getByRole("button", { name: "Add Intersection example" })).toBeVisible()
  await expect(page.locator(".overlay-entry-item")).toHaveCount(0)
  await expect.poll(() => new URL(page.url()).searchParams.getAll("e")).toEqual([])
})

test("loads examples from the static catalog", async ({ page }) => {
  await page.goto("/")

  await expect(page.getByText("Start with an example")).toBeVisible()
  await expect(page.locator(".overlay-example-swatch")).toHaveCount(0)
  await expect(page.locator(".overlay-example-item .color-input")).toHaveCount(0)

  await page.getByRole("button", { name: "Add Intersection example" }).click()
  await expect(page.locator(".overlay-entry-item").getByText("A ∩ B")).toBeVisible()
  await expect(page.getByRole("button", { name: "Add Intersection example" })).toBeHidden()
  await expect.poll(() => new URL(page.url()).searchParams.getAll("e")).toEqual(["A ∩ B"])
})

test("desktop canvas remains centered when sidebar content grows", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Desktop viewport coupling is the regression this covers.")
  await page.setViewportSize({ width: 1280, height: 620 })
  await page.goto("/")

  const canvas = page.getByTestId("venn-canvas")
  const canvasCenterY = async (): Promise<number> => {
    const box = await canvas.boundingBox()
    expect(box).not.toBeNull()
    if (box === null) {
      return 0
    }
    return box.y + box.height / 2
  }

  const before = await canvasCenterY()
  const input = page.getByRole("textbox", { name: "Expression" })
  for (const expression of [
    "A",
    "B",
    "C",
    "A cap B",
    "A cap C",
    "B cap C",
    "A or B",
    "A or C",
    "B or C",
    "A and B and C",
    "not A",
    "not B",
    "not C",
    "sample space",
    "empty"
  ]) {
    await input.fill(expression)
    await page.getByRole("button", { name: "Add", exact: true }).click()
  }

  const after = await canvasCenterY()
  expect(Math.abs(after - before)).toBeLessThanOrEqual(1)
  expect(Math.abs(after - 310)).toBeLessThanOrEqual(1)
})

test("legend overlay toggles without moving the canvas", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Desktop viewport coupling is the regression this covers.")
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto("/")

  const canvas = page.getByTestId("venn-canvas")
  const toggle = page.getByRole("button", { name: "Show diagram legend" })
  const legend = page.getByRole("complementary", { name: "Diagram legend" })
  const before = await canvas.boundingBox()
  expect(before).not.toBeNull()
  if (before === null) {
    return
  }

  await expect(legend).toBeHidden()
  await expect(toggle).toBeVisible()
  await expect(toggle).toHaveAttribute("aria-expanded", "false")

  await toggle.click()
  await expect(page.getByRole("button", { name: "Hide diagram legend" })).toHaveAttribute("aria-expanded", "true")
  await expect(legend).toBeVisible()
  await expect.poll(() => legend.evaluate((node) => getComputedStyle(node).position)).toBe("absolute")

  const open = await canvas.boundingBox()
  expect(open).not.toBeNull()
  if (open === null) {
    return
  }
  expectBoxesWithin(open, before)

  await page.getByRole("button", { name: "Hide diagram legend" }).click()
  await expect(legend).toBeHidden()
  const closed = await canvas.boundingBox()
  expect(closed).not.toBeNull()
  if (closed === null) {
    return
  }
  expectBoxesWithin(closed, before)
})

test("constrained desktop legend overlay does not change canvas geometry", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Constrained desktop fallback is wider than the mobile project.")
  await page.setViewportSize({ width: 900, height: 700 })
  await page.goto("/")

  const canvas = page.getByTestId("venn-canvas")
  const before = await canvas.boundingBox()
  expect(before).not.toBeNull()
  if (before === null) {
    return
  }

  await page.getByRole("button", { name: "Show diagram legend" }).click()
  await expect(page.getByRole("complementary", { name: "Diagram legend" })).toBeVisible()
  const after = await canvas.boundingBox()
  expect(after).not.toBeNull()
  if (after === null) {
    return
  }
  expectBoxesWithin(after, before)
})

test("legend overlay content growth does not move the canvas", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Desktop viewport coupling is the regression this covers.")
  await page.setViewportSize({ width: 1280, height: 620 })
  await page.goto("/")

  const canvas = page.getByTestId("venn-canvas")
  const legend = page.getByRole("complementary", { name: "Diagram legend" })
  await page.getByRole("button", { name: "Show diagram legend" }).click()
  await expect(legend).toBeVisible()
  const before = await canvas.boundingBox()
  expect(before).not.toBeNull()
  if (before === null) {
    return
  }

  const input = page.getByRole("textbox", { name: "Expression" })
  for (const expression of [
    "A",
    "B",
    "C",
    "A cap B",
    "A cap C",
    "B cap C",
    "A or B",
    "A or C",
    "B or C",
    "A and B and C",
    "not A",
    "not B",
    "not C",
    "sample space",
    "empty"
  ]) {
    await input.fill(expression)
    await page.getByRole("button", { name: "Add", exact: true }).click()
  }

  await expect.poll(() => legend.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true)
  const after = await canvas.boundingBox()
  expect(after).not.toBeNull()
  if (after === null) {
    return
  }
  expectBoxesWithin(after, before)
})

test("mobile layout keeps controls and canvas within the viewport", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("textbox", { name: "Expression" })).toBeVisible()
  await expect(page.getByTestId("venn-canvas")).toBeVisible()

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})
