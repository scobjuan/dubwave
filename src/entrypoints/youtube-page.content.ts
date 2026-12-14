import { installPageScript } from '@/adapters/youtube/page-script'

// Runs in the page's own world on YouTube pages (ADR 0033): registered at runtime for the granted
// YouTube origins, or injected with the content script when a click grants the tab.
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
