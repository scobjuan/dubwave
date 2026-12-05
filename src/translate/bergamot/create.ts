import { BergamotEngine } from './engine'
import { WORKER_PATH } from './engine-files'
import { IndexedDbFileStore } from './file-store'
import { ModelManager } from './model-manager'
import { EngineWorkerClient, type WorkerLike } from './worker-client'

/**
 * Opens the engine worker of the extension.
 * @returns the worker
 */
export const openEngineWorker = (): WorkerLike => new Worker(WORKER_PATH)

/**
 * Builds the production Bergamot engine of a translation host: models in IndexedDB, engine in
 * `/bergamot-worker.js`. Nothing opens until the first request.
 * @param openWorker - opens the engine worker (replaced in tests)
 * @returns the engine
 */
export function createBergamotEngine(
  openWorker: () => WorkerLike = openEngineWorker
): BergamotEngine {
  return new BergamotEngine(
    new ModelManager(new IndexedDbFileStore()),
    new EngineWorkerClient(openWorker)
  )
}
