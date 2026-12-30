import { watch, type WatchSource } from 'vue'

const REGIONS = 'section, main'

/** The control can no longer have the focus: it left the page or was disabled. */
const isLost = (element: Element): boolean =>
  !element.isConnected || element.matches(':disabled')

/**
 * Keeps the keyboard focus near its place when an update removes or disables the focused control
 * (a granted access, a removed site, a finished download): the heading of the closest section
 * that is still there takes it. Otherwise the browser sends the focus to the top of the page.
 * @param source - state whose changes can remove controls
 */
export function useKeptFocus(source: WatchSource | WatchSource[]): void {
  let held: Element | null = null
  let regions: Element[] = []
  watch(source, () => {
    const active = document.activeElement
    held = active === document.body ? null : active
    regions = []
    let region = held?.closest(REGIONS)
    while (region) {
      regions.push(region)
      region = region.parentElement?.closest(REGIONS)
    }
  })
  watch(
    source,
    () => {
      if (!held || !isLost(held)) return
      const home = regions
        .find((region) => region.isConnected)
        ?.querySelector<HTMLElement>('h1, h2')
      if (!home) return
      home.tabIndex = -1
      home.focus()
    },
    { flush: 'post' }
  )
}
