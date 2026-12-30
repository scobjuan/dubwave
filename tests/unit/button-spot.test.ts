import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  type Box,
  CORNER,
  EDGE,
  findSpot,
  GAP,
  holds,
  isFarther,
  MAX_PLAYER_ELEMENTS,
  pageObstacles,
  playerOf
} from '@/overlay/button-spot'

const frame: Box = { left: 100, top: 50, right: 1060, bottom: 590 }
const SIZE = 44

const box = (
  left: number,
  top: number,
  width: number,
  height: number
): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height
})

const overlaps = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

/** Obstacle finder over fixed control boxes. */
const among =
  (controls: Box[]) =>
  (area: Box): Box | null =>
    controls.find((control) => overlaps(control, area)) ?? null

const buttonBox = (spot: { top: number; right: number }): Box =>
  box(frame.right - spot.right - SIZE, frame.top + spot.top, SIZE, SIZE)

describe('findSpot', () => {
  it('keeps the corner when nothing is there', () => {
    expect(findSpot(frame, SIZE, among([]))).toEqual(CORNER)
  })

  it('moves down past a column of player buttons', () => {
    const controls = [
      box(1012, 58, 40, 40),
      box(1012, 102, 40, 40),
      box(1012, 146, 40, 40)
    ]
    const spot = findSpot(frame, SIZE, among(controls))
    expect(spot).toEqual({ top: 146 + 40 - 50 + GAP, right: EDGE })
    for (const control of controls)
      expect(overlaps(buttonBox(spot), control)).toBe(false)
  })

  it('moves left of a control it cannot pass before the middle', () => {
    const tall = box(1000, 50, 60, 260)
    const spot = findSpot(frame, SIZE, among([tall]))
    expect(spot).toEqual({ top: EDGE, right: 1060 - 1000 + GAP })
    expect(overlaps(buttonBox(spot), tall)).toBe(false)
  })

  it('goes back to the top when it moves left after moving down', () => {
    const controls = [box(1012, 58, 40, 40), box(980, 106, 80, 200)]
    const spot = findSpot(frame, SIZE, among(controls))
    expect(spot).toEqual({ top: EDGE, right: 1060 - 980 + GAP })
  })

  it('keeps the corner when the player has no free spot', () => {
    const wall = box(580, 50, 480, 270)
    expect(findSpot(frame, SIZE, among([wall]))).toEqual(CORNER)
  })

  it('keeps the corner after too many moves', () => {
    let next = 0
    const endless = (area: Box): Box => {
      next += 1
      return next % 2
        ? box(area.left, area.top, SIZE, 1)
        : box(area.right - 1, area.top, 1, 1)
    }
    expect(findSpot(box(0, 0, 4000, 4000), SIZE, endless)).toEqual(CORNER)
  })
})

describe('isFarther', () => {
  it('prefers spots to the left, then lower ones', () => {
    expect(isFarther({ top: 12, right: 60 }, { top: 100, right: 12 })).toBe(
      true
    )
    expect(isFarther({ top: 100, right: 12 }, { top: 12, right: 12 })).toBe(
      true
    )
    expect(isFarther(CORNER, { top: 100, right: 12 })).toBe(false)
    expect(isFarther(CORNER, CORNER)).toBe(false)
  })
})

const inPage = () => ({ isOwn: () => false, player: document.body })

const rectOf = (element: Element, area: Box): void => {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({
      x: area.left,
      y: area.top,
      width: area.right - area.left,
      height: area.bottom - area.top
    })
  )
}

describe('playerOf and holds', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.replaceChildren()
  })

  it('takes the highest container about the size of the video, through shadow roots', () => {
    const page = document.createElement('div')
    const player = document.createElement('div')
    const shadow = player.attachShadow({ mode: 'open' })
    const wrapper = document.createElement('div')
    const video = document.createElement('video')
    const control = document.createElement('button')
    wrapper.append(video, control)
    shadow.append(wrapper)
    page.append(player)
    document.body.append(page)
    rectOf(video, box(0, 60, 1067, 600))
    rectOf(wrapper, box(0, 60, 1067, 600))
    rectOf(player, box(0, 0, 1280, 800))
    rectOf(page, box(0, 0, 1280, 3000))
    expect(playerOf(video)).toBe(player)
    expect(holds(player, control)).toBe(true)
    expect(holds(wrapper, page)).toBe(false)
  })

  it('is the video itself when its parent is already much larger', () => {
    const video = document.createElement('video')
    document.body.append(video)
    rectOf(video, box(0, 0, 320, 180))
    rectOf(document.body, box(0, 0, 1280, 3000))
    rectOf(document.documentElement, box(0, 0, 1280, 3000))
    expect(playerOf(video)).toBe(video)
  })
})

describe('a page that goes fullscreen as a whole', () => {
  it('is not the player', () => {
    const player = document.createElement('div')
    const video = document.createElement('video')
    player.append(video)
    document.body.append(player)
    for (let i = 0; i <= MAX_PLAYER_ELEMENTS; i += 1)
      document.body.append(document.createElement('i'))
    expect(playerOf(video)).toBe(player)
    document.body.replaceChildren()
  })
})

describe('pageObstacles', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    Reflect.deleteProperty(document, 'elementsFromPoint')
    document.body.replaceChildren()
  })

  const atPoints = (root: Document | ShadowRoot, elements: Element[]) =>
    Object.defineProperty(root, 'elementsFromPoint', {
      configurable: true,
      value: vi.fn(() => elements)
    })

  it('reports a control under the box, also from inside it', () => {
    const dock = document.createElement('div')
    const button = document.createElement('button')
    const icon = document.createElement('span')
    button.append(icon)
    dock.append(button)
    document.body.append(dock)
    rectOf(button, box(1012, 58, 40, 40))
    atPoints(document, [icon, button, dock, document.body])
    const find = pageObstacles(document, frame, inPage())
    expect(find(box(1000, 50, 60, 60))).toEqual(box(1012, 58, 40, 40))
  })

  it('ignores its own layer, controls outside the player, large controls and containers', () => {
    const own = document.createElement('div')
    const ownShadow = own.attachShadow({ mode: 'open' })
    const ownButton = document.createElement('button')
    ownShadow.append(ownButton)
    const player = document.createElement('div')
    const header = document.createElement('header')
    const signIn = document.createElement('button')
    header.append(signIn)
    const cover = document.createElement('a')
    cover.href = '#'
    const empty = document.createElement('button')
    const plain = document.createElement('div')
    player.append(cover, empty, plain)
    document.body.append(header, player, own)
    rectOf(ownButton, box(1012, 58, 40, 40))
    rectOf(signIn, box(1012, 58, 40, 40))
    rectOf(cover, box(100, 50, 960, 60))
    rectOf(empty, box(0, 0, 0, 0))
    atPoints(document, [own, signIn, cover, empty, plain])
    atPoints(ownShadow, [ownButton])
    const find = pageObstacles(document, frame, {
      isOwn: (element) => element === own,
      player
    })
    expect(find(box(1000, 50, 60, 60))).toBeNull()
  })

  it('looks into open shadow roots of the player', () => {
    const player = document.createElement('div')
    const shadow = player.attachShadow({ mode: 'open' })
    const button = document.createElement('button')
    shadow.append(button)
    document.body.append(player)
    rectOf(button, box(1012, 58, 40, 40))
    atPoints(document, [player])
    atPoints(shadow, [button])
    const find = pageObstacles(document, frame, inPage())
    expect(find(box(1000, 50, 60, 60))).toEqual(box(1012, 58, 40, 40))
  })

  it('hit-tests only where a control of the player is', () => {
    const button = document.createElement('button')
    document.body.append(button)
    rectOf(button, box(1012, 58, 40, 40))
    const hitTest = vi.fn(() => [button])
    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: hitTest
    })
    const find = pageObstacles(document, frame, inPage())
    expect(find(box(700, 50, 60, 60))).toBeNull()
    expect(hitTest).not.toHaveBeenCalled()
    expect(find(box(1000, 50, 60, 60))).not.toBeNull()
    expect(hitTest).toHaveBeenCalledOnce()
  })

  it('finds nothing where the page cannot hit-test', () => {
    Object.defineProperty(document, 'elementsFromPoint', {
      configurable: true,
      value: undefined
    })
    const find = pageObstacles(document, frame, inPage())
    expect(find(box(1000, 50, 60, 60))).toBeNull()
  })
})
