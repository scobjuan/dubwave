/** An sRGB color with channels from 0 to 255 and alpha from 0 to 1. */
export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

/**
 * Parses `#rgb`, `#rrggbb` or `rgb(r g b / a%)`.
 * @param value - CSS color
 * @returns the color
 */
export function parseColor(value: string): Rgba {
  const color = value.trim().toLowerCase()
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(color)
  if (short) {
    const [r = 0, g = 0, b = 0] = short.slice(1).map((c) => parseInt(c + c, 16))
    return { r, g, b, a: 1 }
  }
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(color)
  if (long) {
    const [r = 0, g = 0, b = 0] = long.slice(1).map((c) => parseInt(c, 16))
    return { r, g, b, a: 1 }
  }
  const rgb = /^rgb\((\d+) (\d+) (\d+)(?: \/ (\d+)%)?\)$/.exec(color)
  if (rgb) {
    const [r = 0, g = 0, b = 0] = rgb.slice(1, 4).map(Number)
    return { r, g, b, a: rgb[4] === undefined ? 1 : Number(rgb[4]) / 100 }
  }
  throw new Error(`Unsupported color: ${value}`)
}

/**
 * Composites a translucent color over an opaque one.
 * @param top - color on top
 * @param bottom - opaque color below
 * @returns the opaque result
 */
export function blend(top: Rgba, bottom: Rgba): Rgba {
  const mix = (t: number, b: number): number => t * top.a + b * (1 - top.a)
  return {
    r: mix(top.r, bottom.r),
    g: mix(top.g, bottom.g),
    b: mix(top.b, bottom.b),
    a: 1
  }
}

const channel = (value: number): number => {
  const c = value / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/**
 * WCAG 2 contrast ratio between two opaque colors.
 * @param a - first color
 * @param b - second color
 * @returns the ratio, from 1 to 21
 */
export function contrastRatio(a: Rgba, b: Rgba): number {
  const luminance = (c: Rgba): number =>
    0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b)
  const hi = Math.max(luminance(a), luminance(b))
  const lo = Math.min(luminance(a), luminance(b))
  return (hi + 0.05) / (lo + 0.05)
}
