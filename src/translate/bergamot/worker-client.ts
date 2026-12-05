import {
  parseWorkerResponse,
  type WorkerRequest,
  type WorkerResponse
} from './protocol'

/** The parts of a `Worker` the client uses (replaced in tests). */
export interface WorkerLike {
  postMessage: (message: unknown, transfer: Transferable[]) => void
  addEventListener: (
    type: 'message' | 'error' | 'messageerror',
    listener: (event: { data?: unknown }) => void
  ) => void
  terminate: () => void
}

type WithoutId<Request> = Request extends unknown ? Omit<Request, 'id'> : never

/** A worker request before the client gives it an id. */
export type OutgoingRequest = WithoutId<WorkerRequest>

interface Pending {
  resolve: (response: WorkerResponse) => void
  reject: (error: Error) => void
}

/**
 * Talks to the engine worker of the translation host: numbers requests, matches answers and
 * restarts the worker after it crashes (pending requests then fail).
 */
export class EngineWorkerClient {
  private worker: WorkerLike | null = null
  private nextId = 1
  private readonly pending = new Map<number, Pending>()

  /**
   * @param create - opens a new engine worker
   */
  constructor(private readonly create: () => WorkerLike) {}

  /**
   * Sends a request and waits for its answer.
   * @param request - request without id
   * @param transfer - buffers to move to the worker instead of copying them
   * @returns the validated answer; rejects when the worker crashes or cannot be opened
   */
  request(
    request: OutgoingRequest,
    transfer: Transferable[] = []
  ): Promise<WorkerResponse> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++
      this.pending.set(id, { resolve, reject })
      try {
        this.open().postMessage({ ...request, id }, transfer)
      } catch (error) {
        this.pending.delete(id)
        reject(error instanceof Error ? error : new Error('Worker failed'))
      }
    })
  }

  /** Stops the worker; pending requests fail. */
  close(): void {
    this.worker?.terminate()
    this.worker = null
    const pending = [...this.pending.values()]
    this.pending.clear()
    for (const { reject } of pending) reject(new Error('Worker stopped'))
  }

  private open(): WorkerLike {
    if (this.worker) return this.worker
    const worker = this.create()
    worker.addEventListener('message', (event) => {
      const response = parseWorkerResponse(event.data)
      const waiting = response && this.pending.get(response.id)
      if (!response || !waiting) return
      this.pending.delete(response.id)
      waiting.resolve(response)
    })
    const crash = (): void => {
      if (this.worker === worker) this.close()
    }
    worker.addEventListener('error', crash)
    worker.addEventListener('messageerror', crash)
    this.worker = worker
    return worker
  }
}
