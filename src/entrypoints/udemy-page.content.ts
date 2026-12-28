import { installPageScript } from '@/adapters/udemy/page-script'

// Runs in the page's own world on Udemy pages (ADR 0044): registered at runtime for the granted
// Udemy origin, or injected with the content script when a click grants the tab.
export default defineContentScript({
  matches: [],
  registration: 'runtime',
  world: 'MAIN',
  allFrames: true,
  runAt: 'document_start',
  main() {
    installPageScript(window)
  }
})
