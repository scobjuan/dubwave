import { isPlain } from '../messages'
import { parseWorkerRequest, type WorkerResponse } from './protocol'
import { type BergamotModule, BergamotRuntime } from './runtime'

/**
 * Builds the message handler of the engine worker. Requests run one at a time, in arrival
 * order; the engine starts on the first request and again after a failed start.
 * @param start - starts the engine (see `startEngine`)
 * @returns a handler that answers each message, or returns null when the message cannot be
 *   answered (no request id); it never throws
 */
export function createWorkerHandler(
  start: () => Promise<BergamotModule>
): (raw: unknown) => Promise<WorkerResponse | null> {
  let runtime: Promise<BergamotRuntime> | null = null
  let queue: Promise<unknown> = Promise.resolve()

  const engine = (): Promise<BergamotRuntime> => {
    runtime ??= start().then(
      (module) => new BergamotRuntime(module),
      (error: unknown) => {
        runtime = null
        throw error
      }
    )
    return runtime
  }

  const answer = async (raw: unknown): Promise<WorkerResponse | null> => {
    const request = parseWorkerRequest(raw)
    if (!request) {
      const id = isPlain(raw) ? raw.id : undefined
      return typeof id === 'number' && Number.isSafeInteger(id) && id >= 0
        ? { id, ok: false, error: 'invalid' }
        : null
    }
    const { id } = request
    try {
      const current = await engine()
      if (request.kind === 'init') return { id, ok: true }
      if (request.kind === 'load') {
        current.load(request.pair, request.files, request.precision)
        return { id, ok: true }
      }
      if (!current.has(request.pair))
        return { id, ok: false, error: 'not-loaded' }
      return {
        id,
        ok: true,
        texts: current.translate(request.pair, request.texts)
      }
    } catch {
      return { id, ok: false, error: 'failed' }
    }
  }

  return (raw) => {
    const next = queue.then(() => answer(raw))
    queue = next
    return next
  }
}
