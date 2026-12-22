// Writes a looping GIF from indexed frames and a 64-color palette.
// Call saveGif(path, width, height, frames, palette) from generate.js.

import { writeFileSync } from "node:fs"

const clear = 64
const end = 65

function encode(frame) {
  const dictionary = new Map()
  const bytes = []
  let next = end + 1
  let bits = 7
  let buffer = 0
  let pending = 0

  function emit(code) {
    buffer |= code << pending
    pending += bits
    while (pending >= 8) {
      bytes.push(buffer & 255)
      buffer >>>= 8
      pending -= 8
    }
  }

  emit(clear)
  let prefix = frame[0]
  for (let i = 1; i < frame.length; i++) {
    const color = frame[i]
    const key = prefix * 64 + color
    const match = dictionary.get(key)
    if (match !== undefined) {
      prefix = match
      continue
    }
    emit(prefix)
    if (next === 1 << bits && bits < 12) bits++
    if (next < 4096) {
      dictionary.set(key, next++)
    } else {
      emit(clear)
      dictionary.clear()
      bits = 7
      next = end + 1
    }
    prefix = color
  }
  emit(prefix)
  if (next === 1 << bits && bits < 12) bits++
  emit(end)
  if (pending) bytes.push(buffer)
  return bytes
}

export function saveGif(path, width, height, frames, palette) {
  const data = [...Buffer.from("GIF89a")]
  function size() {
    data.push(width & 255, width >> 8, height & 255, height >> 8)
  }
  size()
  data.push(0xf5, 0, 0, ...Buffer.from(palette.join(""), "hex"))
  data.push(0x21, 0xff, 11, ...Buffer.from("NETSCAPE2.0"), 3, 1, 0, 0, 0)
  for (const frame of frames) {
    data.push(0x21, 0xf9, 4, 4, 4, 0, 0, 0)
    data.push(0x2c, 0, 0, 0, 0)
    size()
    data.push(0, 6)
    const bytes = encode(frame)
    for (let i = 0; i < bytes.length; i += 255) {
      const block = bytes.slice(i, i + 255)
      data.push(block.length, ...block)
    }
    data.push(0)
  }
  data.push(0x3b)
  writeFileSync(path, Buffer.from(data))
}
