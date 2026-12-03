import { markOwnTrack } from '@/shared/own-tracks'

/** Label of the track Dubwave adds to a video (visible in some players' caption menus). */
export const FALLBACK_LABEL = 'Dubwave'

/** End time far beyond any video, so the single cue stays active wherever the viewer seeks. */
const FOREVER = 1e9

type CueConstructor = new (
  start: number,
  end: number,
  text: string
) => TextTrackCue

/**
 * Shows Dubwave's text through a native text track. Used only when the `<video>` element itself
 * is fullscreen: the browser then draws nothing over it except its own captions.
 */
export class NativeFallback {
  private track: TextTrack | null = null
  private enabled = false
  private text = ''

  /**
   * @param video - video element
   */
  constructor(private readonly video: HTMLVideoElement) {}

  /**
   * Turns the native track on or off.
   * @param enabled - whether the video element is fullscreen
   */
  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return
    this.enabled = enabled
    if (enabled) {
      this.ensureTrack().mode = 'showing'
      this.render()
    } else if (this.track) {
      this.clearCues()
      this.track.mode = 'disabled'
    }
  }

  /**
   * Sets the text to show (one line per row); shown only while enabled.
   * @param text - plain text, possibly empty
   */
  show(text: string): void {
    this.text = text
    if (this.enabled) this.render()
  }

  /** Turns the track off; the browser keeps the (empty) track until the page reloads. */
  destroy(): void {
    this.setEnabled(false)
  }

  private ensureTrack(): TextTrack {
    if (!this.track) {
      this.track = this.video.addTextTrack('subtitles', FALLBACK_LABEL)
      markOwnTrack(this.track)
    }
    return this.track
  }

  private clearCues(): void {
    const track = this.track
    if (!track?.cues) return
    for (const cue of [...track.cues]) track.removeCue(cue)
  }

  private render(): void {
    const track = this.ensureTrack()
    this.clearCues()
    const view = this.video.ownerDocument.defaultView as
      (Window & { VTTCue?: CueConstructor }) | null
    if (!this.text || !view?.VTTCue) return
    track.addCue(new view.VTTCue(0, FOREVER, this.text))
  }
}
