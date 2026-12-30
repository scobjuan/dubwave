/**
 * Where the floating button sits over a player: the top right corner, unless the player's own
 * buttons are there (ADR 0041). Then it moves down the right edge, past them, or along the top
 * edge to their left.
 */

/** A rectangle in viewport coordinates. */
export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** The button's distance from the top and right edges of the player, in CSS pixels. */
export interface Spot {
  top: number
  right: number
}

/** Distance from the player's edges in the corner. */
export const EDGE = 12

/** Space kept between the button and a control of the player. */
export const GAP = 8

/** The corner spot, used when the corner is free or no free spot exists. */
export const CORNER: Spot = { top: EDGE, right: EDGE }

/** Most moves before giving up and keeping the corner. */
const MAX_MOVES = 12

/**
 * Elements that a viewer clicks: what the button must not cover. Containers that only hold
 * controls are not listed, so a player-wide clickable area does not count.
 */
export const CONTROL_SELECTOR = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  '[role="button"]',
  '[role="link"]',
  '[role="menuitem"]',
  '[role="checkbox"]',
  '[role="switch"]'
].join(', ')

/** Returns the box of a player control inside a box, or null when the box is free. */
export type ObstacleAt = (box: Box) => Box | null

/**
 * Finds the first spot, from the top right corner, where the button covers no control.
 * The button moves down the right edge, at most to the middle of the player; past the middle it
 * goes back to the top, left of the control that stopped it, at most to the middle too.
 * @param frame - the player's box (the video's)
 * @param size - the button's width and height
 * @param obstacleAt - finds a control inside a box
 * @returns the free spot, or the corner when there is none
 */
export function findSpot(
  frame: Box,
  size: number,
  obstacleAt: ObstacleAt
): Spot {
  const width = frame.right - frame.left
  const height = frame.bottom - frame.top
  let spot: Spot = CORNER
  for (let move = 0; move < MAX_MOVES; move++) {
    const right = frame.right - spot.right
    const top = frame.top + spot.top
    const hit = obstacleAt({
      left: right - size - GAP,
      top: top - GAP,
      right: right + GAP,
      bottom: top + size + GAP
    })
    if (!hit) return spot
    const below = hit.bottom - frame.top + GAP
    const beside = frame.right - hit.left + GAP
    if (below > spot.top && below + size <= height / 2)
      spot = { top: below, right: spot.right }
    else if (beside > spot.right && beside + size <= width / 2)
      spot = { top: EDGE, right: beside }
    else return CORNER
  }
  return CORNER
}

/**
 * True when a spot is farther from the corner than another: more to the left, or as far left and
 * lower. A layer keeps the farthest spot it found while the player keeps its size, so the button
 * does not jump back when the player fades its controls out.
 * @param next - spot just found
 * @param current - spot in use
 * @returns whether the next spot should replace the current one
 */
export function isFarther(next: Spot, current: Spot): boolean {
  return (
    next.right > current.right ||
    (next.right === current.right && next.top > current.top)
  )
}

const toBox = (rect: DOMRect): Box => ({
  left: rect.left,
  top: rect.top,
  right: rect.right,
  bottom: rect.bottom
})

/** The parent of an element, crossing out of a shadow root to its host. */
const parentOf = (node: Element): Element | null => {
  if (node.parentElement) return node.parentElement
  const parent = node.parentNode
  return parent && 'host' in parent ? (parent as ShadowRoot).host : null
}

/** How much larger than the video a player container may be (its fullscreen pillarbox). */
const PLAYER_SLACK = 1.5

/**
 * Most elements inside a player. A page that goes fullscreen as a whole is as large as its video,
 * but it is not the player (YouTube: 40,000 elements, about 1,000 in the player; ADR 0046).
 */
export const MAX_PLAYER_ELEMENTS = 3000

/**
 * The player around a video: its highest ancestor no larger than {@link PLAYER_SLACK} times the
 * video in either direction and with at most {@link MAX_PLAYER_ELEMENTS} elements. Its controls are the obstacles; a page header or menu that happens to
 * cover the video is not part of it.
 * @param video - the video element
 * @returns the player element (the video itself when its parent is already larger)
 */
export function playerOf(video: Element): Element {
  const own = video.getBoundingClientRect()
  let player = video
  for (let node = parentOf(video); node; node = parentOf(node)) {
    const rect = node.getBoundingClientRect()
    if (
      rect.width > own.width * PLAYER_SLACK ||
      rect.height > own.height * PLAYER_SLACK ||
      node.getElementsByTagName('*').length > MAX_PLAYER_ELEMENTS
    )
      break
    player = node
  }
  return player
}

/**
 * True when an element is inside another, also through shadow roots.
 * @param outer - the containing element
 * @param inner - the element to look for
 * @returns whether outer holds inner
 */
export function holds(outer: Element, inner: Element): boolean {
  for (let node: Element | null = inner; node; node = parentOf(node))
    if (node === outer) return true
  return false
}

/** Shadow roots looked into below the page, for players that draw their controls in one. */
const MAX_DEPTH = 3

/** Which elements {@link pageObstacles} skips and which controls it reports. */
export interface ObstacleFilter {
  /** True for Dubwave's own elements, which are never obstacles nor looked into. */
  isOwn: (element: Element) => boolean
  /** The player (see {@link playerOf}): only its controls count. */
  player: Element
}

/** The boxes of the controls inside an element, also in open shadow roots. */
const controlBoxes = (
  root: Element | ShadowRoot,
  accepts: (box: Box) => boolean,
  depth: number
): Box[] => {
  const boxes = [...root.querySelectorAll(CONTROL_SELECTOR)]
    .map((control) => toBox(control.getBoundingClientRect()))
    .filter(accepts)
  if (depth >= MAX_DEPTH) return boxes
  const hosts = 'shadowRoot' in root ? [root] : []
  for (const element of [...hosts, ...root.querySelectorAll('*')])
    if (element.shadowRoot)
      boxes.push(...controlBoxes(element.shadowRoot, accepts, depth + 1))
  return boxes
}

const contains = (box: Box, x: number, y: number): boolean =>
  box.left <= x && x <= box.right && box.top <= y && y <= box.bottom

const controlAtPoint = (
  root: Document | ShadowRoot,
  x: number,
  y: number,
  accepts: (control: Element, box: Box) => boolean,
  isOwn: (element: Element) => boolean,
  depth: number
): Box | null => {
  for (const element of root.elementsFromPoint(x, y)) {
    if (isOwn(element)) continue
    const control = element.closest(CONTROL_SELECTOR)
    if (control) {
      const box = toBox(control.getBoundingClientRect())
      if (accepts(control, box)) return box
    }
    const inner = element.shadowRoot
    if (inner && depth < MAX_DEPTH) {
      const found = controlAtPoint(inner, x, y, accepts, isOwn, depth + 1)
      if (found) return found
    }
  }
  return null
}

/**
 * Builds an {@link ObstacleAt} that hit-tests the page: it looks at nine points of the box (near
 * the corners, the edge middles and the center) and reports the first control of the player found
 * there, also inside open shadow roots. Controls as large as half the player in either direction
 * are ignored (a title link or a clickable cover spans the player; a button does not).
 * Hit-testing is slow on large pages (14 ms per point on YouTube, ADR 0046), so only the points
 * inside the box of some control are tested; the test tells whether that control is really there.
 * @param doc - the player's document
 * @param frame - the player's box
 * @param filter - Dubwave's own elements and the player's controls
 * @returns the obstacle finder
 */
export function pageObstacles(
  doc: Document,
  frame: Box,
  filter: ObstacleFilter
): ObstacleAt {
  const maxWidth = (frame.right - frame.left) / 2
  const maxHeight = (frame.bottom - frame.top) / 2
  const isButton = (box: Box): boolean =>
    box.right - box.left > 0 &&
    box.bottom - box.top > 0 &&
    box.right - box.left <= maxWidth &&
    box.bottom - box.top <= maxHeight
  const accepts = (control: Element, box: Box): boolean =>
    isButton(box) && holds(filter.player, control)
  let boxes: Box[] | null = null
  return (box) => {
    if (typeof doc.elementsFromPoint !== 'function') return null
    const candidates = (boxes ??= controlBoxes(filter.player, isButton, 0))
    // One pixel inside the box: a control that only touches its edge is not under it.
    const xs = [box.left + 1, (box.left + box.right) / 2, box.right - 1]
    const ys = [box.top + 1, (box.top + box.bottom) / 2, box.bottom - 1]
    for (const y of ys)
      for (const x of xs) {
        if (!candidates.some((control) => contains(control, x, y))) continue
        const found = controlAtPoint(doc, x, y, accepts, filter.isOwn, 0)
        if (found) return found
      }
    return null
  }
}
