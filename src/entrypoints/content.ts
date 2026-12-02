import { startDubwave } from '@/content/start'

// Registered at runtime for the sites the user granted, or injected into the current tab by the
// popup and the shortcut (ADR 0021). Never listed in the manifest.
export default defineContentScript({
  matches: [],
  registration: 'runtime',
  allFrames: true,
  main() {
    void startDubwave(window)
  }
})
