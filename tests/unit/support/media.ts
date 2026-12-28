/** Minimal cue as delivered by a VTT track. */
export interface FakeCue {
  id: string
  startTime: number
  endTime: number
  text: string
}

/** Text track double: happy-dom does not implement media tracks. */
export class FakeTrack extends EventTarget {
  mode: TextTrackMode
  activeCues: FakeCue[] | null = []
  cues: FakeCue[] | null = []

  constructor(
    readonly kind: string,
    readonly language = '',
    mode: TextTrackMode = 'disabled'
  ) {
    super()
    this.mode = mode
  }

  /**
   * Sets the active cues and fires `cuechange`.
   * @param cues - cues active now
   */
  say(...cues: FakeCue[]): void {
    this.activeCues = cues
    this.dispatchEvent(new Event('cuechange'))
  }

  addCue(cue: FakeCue): void {
    this.cues?.push(cue)
  }

  removeCue(cue: FakeCue): void {
    this.cues = this.cues?.filter((item) => item !== cue) ?? null
  }
}

/** `VTTCue` double for `window.VTTCue` (happy-dom has none). */
export class FakeVttCue implements FakeCue {
  id = ''
  constructor(
    readonly startTime: number,
    readonly endTime: number,
    readonly text: string
  ) {}
}

/** Text track list double, iterable like the real one. */
export class FakeTrackList extends EventTarget {
  [Symbol.iterator](): Iterator<FakeTrack> {
    return this.tracks[Symbol.iterator]()
  }

  readonly tracks: FakeTrack[] = []

  /**
   * Adds a track and fires `addtrack`.
   * @param track - new track
   */
  add(track: FakeTrack): void {
    this.tracks.push(track)
    this.dispatchEvent(new Event('addtrack'))
  }

  /**
   * Removes a track and fires `removetrack`.
   * @param track - a track of the list
   */
  remove(track: FakeTrack): void {
    this.tracks.splice(this.tracks.indexOf(track), 1)
    this.dispatchEvent(new Event('removetrack'))
  }
}

/**
 * Creates a video element with fake text tracks and a fixed on-screen box.
 * @param doc - document
 * @param tracks - its text tracks
 * @param rect - its box
 * @param rect.width - width in pixels
 * @param rect.height - height in pixels
 * @returns the video and its track list
 */
export function makeVideo(
  doc: Document,
  tracks: FakeTrack[] = [],
  rect = { width: 640, height: 360 }
): { video: HTMLVideoElement; list: FakeTrackList } {
  const video = doc.createElement('video')
  const list = new FakeTrackList()
  list.tracks.push(...tracks)
  Object.defineProperty(video, 'textTracks', { value: list })
  Object.defineProperty(video, 'addTextTrack', {
    value: (kind: string, label: string) => {
      const track = new FakeTrack(kind)
      Object.assign(track, { label })
      list.add(track)
      return track
    }
  })
  video.getBoundingClientRect = () => ({
    left: 10,
    top: 20,
    width: rect.width,
    height: rect.height,
    right: 10 + rect.width,
    bottom: 20 + rect.height,
    x: 10,
    y: 20,
    toJSON: () => ({})
  })
  return { video, list }
}

/**
 * Builds a cue.
 * @param text - cue text
 * @param startTime - start in seconds
 * @param id - cue id
 * @returns the cue
 */
export function cue(text: string, startTime = 1, id = ''): FakeCue {
  return { id, startTime, endTime: startTime + 2, text }
}
