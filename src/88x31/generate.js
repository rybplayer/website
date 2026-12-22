// Generates the light and dark 88×31 GIFs and WebPs in public/static.
// Run `npm run 88x31` or `npm run 88x31 -- 1234 --scale 4` to use seed 1234 and save 4× previews.

import assert from "node:assert/strict"
import { resolve } from "node:path"
import { parseArgs } from "node:util"
import sharp from "sharp"
import { glyphs, logo } from "./art.js"
import { saveGif } from "./gif.js"

const output = resolve(import.meta.dirname, "../../public/static")
const height = 31
const width = 88
const frameCount = 6 * height
const periods = [3, 2, 3, 3, 2, 3, 2, 3, 2, 3, 2, 3]
const offsets = [4, 26, 13, 49, 17, 39, 70, 23, 54, 9, 42, 30]
const { values, positionals } = parseArgs({
  options: { scale: { type: "string", default: "1" } },
  allowPositionals: true,
})
if (!["1", "4"].includes(values.scale) || positionals.length > 1) {
  throw new Error("Usage: npm run 88x31 -- [seed] [--scale 1|4]")
}
const scale = Number(values.scale)
let seed = Number(positionals[0] ?? 20261222) >>> 0

function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}

const palette = ["fbfff8", "060606", "506e2c", "ffffff", "9fb789", "000000"]
for (const dark of [false, true]) {
  const bg = dark ? [6, 6, 6] : [251, 255, 248]
  const ink = dark ? [188, 217, 158] : [69, 101, 32]
  for (let n = 1; n <= 29; n++) {
    palette.push(
      bg
        .map((v, i) =>
          Math.round(v + ((ink[i] - v) * n) / 29)
            .toString(16)
            .padStart(2, "0"),
        )
        .join(""),
    )
  }
}

const bag = []
function nextGlyph(used) {
  if (!bag.length) bag.push(...Object.keys(glyphs))
  const choices = bag.filter((id) => !used.has(id))
  const pool = choices.length
    ? choices
    : Object.keys(glyphs).filter((id) => !used.has(id))
  const id = pool[Math.floor(random() * pool.length)]
  if (bag.includes(id)) bag.splice(bag.indexOf(id), 1)
  return id
}

const columns = periods.map((period, i) => {
  const length = frameCount / period
  assert.equal(length % height, 0)
  const count = Math.round(length / 9)
  const used = new Set()
  const glyphsInColumn = Array.from({ length: count }, (_, j) => {
    const id = nextGlyph(used)
    used.add(id)
    return {
      id,
      start: Math.round((j * length) / count),
      gain: 0.67 + 0.33 * random(),
    }
  })
  return {
    period,
    length,
    items: glyphsInColumn,
    x: 3 + i * 7 + Number(i >= 6),
    offset: offsets[i],
  }
})

const pulseOrder = [
  [3, 0, 2, 1, 3, 1, 0, 2],
  [10, 8, 11, 9, 8, 10, 9, 11],
]
const pulseRows = [11, 18, 14, 20, 16, 10, 19, 13]
const radius = 9.5

function position(col, item, frame) {
  return ((item.start + col.offset + frame / col.period) % col.length) - 8
}

const pulses = pulseOrder.flatMap((order, side) =>
  order.map((index, i) => {
    const col = columns[index]
    assert(col.x < 30 || col.x >= 58)
    const peak = ((i + 0.5 * side) * frameCount) / order.length
    const target = pulseRows[(i + 3 * side) % pulseRows.length]
    const distance = (item) => Math.abs(position(col, item, peak) + 3 - target)
    const source = col.items.reduce((best, item) =>
      distance(item) < distance(best) ? item : best,
    )
    return { col, source, peak }
  }),
)

function lightsAt(frame) {
  const lights = []
  for (const { col, source, peak } of pulses) {
    const dt = Math.abs(frame - peak)
    const age = Math.min(dt, frameCount - dt) / (frameCount / 8)
    if (age >= 1) continue
    const power = Math.cos((age * Math.PI) / 2) ** 2
    const y = position(col, source, frame) + 3
    lights.push({ x: col.x + 2, y, source, power })
  }
  return lights
}

function draw(frame, dark) {
  const pixels = new Uint8Array(width * height).fill(dark)
  const coverage = new Float32Array(width * height)
  const lights = lightsAt(frame)
  for (const col of columns) {
    const { items, x } = col
    const behind = x >= 30 && x < 58
    for (const item of items) {
      const y = position(col, item, frame)
      if (y >= 30) continue
      const row = Math.floor(y)
      const frac = y - row
      let direct = 0
      let spill = 0
      for (const light of lights) {
        if (light.source === item) direct += light.power
        else {
          const d2 = (x + 2 - light.x) ** 2 + (y + 3 - light.y) ** 2
          spill += light.power * Math.exp(-d2 / (2 * radius ** 2))
        }
      }
      const base = (behind ? 0.095 : 0.27) * item.gain
      const reflected = (behind ? 0.34 : 0.59) * Math.min(1, spill)
      const intensity = Math.min(1, base + reflected + 0.84 * direct)
      for (const [v, bits] of glyphs[item.id].entries()) {
        for (let u = 0; u < 5; u++) {
          if (!(bits & (16 >> u))) continue
          const index = (row + v) * width + x + u
          if (row + v >= 1 && row + v < 30)
            coverage[index] += intensity * (1 - frac)
          if (row + v >= 0 && row + v < 29)
            coverage[index + width] += intensity * frac
        }
      }
    }
  }
  for (let i = 0; i < pixels.length; i++) {
    const shade = Math.min(29, Math.round(coverage[i] * 29))
    if (shade) pixels[i] = 5 + 29 * dark + shade
    if (
      i < width ||
      i >= pixels.length - width ||
      i % width === 0 ||
      i % width === width - 1
    )
      pixels[i] = dark ? 4 : 2
  }
  for (const [y, row] of logo.entries()) {
    for (const [x, color] of [...row].entries()) {
      if (color !== ".")
        pixels[(3 + y) * width + 33 + x] = color === "w" ? 3 : 2
    }
  }
  return pixels
}

const themes = ["light", "dark"]
const buttons = themes.map((_, dark) => {
  const frames = Array.from({ length: frameCount }, (_, frame) =>
    draw(frame, dark),
  )
  assert.deepEqual(draw(frameCount, dark), frames[0])
  return frames
})

for (const [index, theme] of themes.entries()) {
  const path = resolve(output, `88x31-${theme}`)
  saveGif(`${path}.gif`, width, height, buttons[index], palette)
  await sharp(`${path}.gif`, { animated: true })
    .webp({ lossless: true })
    .toFile(`${path}.webp`)
}

if (scale === 4) {
  const w = width * scale
  const h = height * scale
  const padding = 16
  const panel = w + 2 * padding
  const gap = 21
  const rows = h + height + padding + gap + 19
  const preview = Array.from({ length: frameCount }, () => {
    const canvas = new Uint8Array(2 * panel * rows)
    for (let y = 0; y < rows; y++)
      canvas.fill(1, (2 * y + 1) * panel, (2 * y + 2) * panel)
    return canvas
  })
  for (const [index, theme] of themes.entries()) {
    const left = index * panel
    const enlarged = buttons[index].map((frame, f) => {
      const pixels = new Uint8Array(w * h)
      for (let y = 0; y < h; y++) {
        const row = pixels.subarray(y * w, (y + 1) * w)
        for (let x = 0; x < width; x++)
          row.fill(
            frame[Math.floor(y / scale) * width + x],
            x * scale,
            (x + 1) * scale,
          )
        preview[f].set(row, (padding + y) * 2 * panel + left + padding)
      }
      for (let y = 0; y < height; y++) {
        preview[f].set(
          frame.subarray(y * width, (y + 1) * width),
          (padding + gap + h + y) * 2 * panel + left + (panel - width) / 2,
        )
      }
      return pixels
    })
    saveGif(`88x31-${theme}-4x.gif`, w, h, enlarged, palette)
  }
  saveGif("88x31-preview.gif", 2 * panel, rows, preview, palette)
}
