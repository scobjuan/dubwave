import { type EngineScope, startEngine } from '@/translate/bergamot/load-engine'
import { createWorkerHandler } from '@/translate/bergamot/worker-handler'

/** The worker global scope, as far as this script uses it. */
interface WorkerScope extends EngineScope {
  postMessage: (message: unknown) => void
  addEventListener: (
    type: 'message',
    listener: (event: { data: unknown }) => void
  ) => void
}

// Worker of the translation host that runs the Bergamot engine (ADR 0028). It is opened from the
// offscreen document (Chromium) or the background page (Firefox) at `/bergamot-worker.js`.
export default defineUnlistedScript(() => {
  const scope = globalThis as unknown as WorkerScope
  const handle = createWorkerHandler(() => startEngine(scope))
  scope.addEventListener('message', (event) => {
    void handle(event.data).then((response) => {
      if (response) scope.postMessage(response)
    })
  })
})
