/** A promise that did not settle in time. */
export class TimeoutError extends Error {
  constructor() {
    super('Timed out')
    this.name = 'TimeoutError'
  }
}

/**
 * Waits for a promise at most a given time. The promise itself keeps running: callers that can
 * stop the work behind it do so when this rejects.
 * @param promise - work to wait for
 * @param ms - longest wait
 * @returns the promise's outcome; rejects with a {@link TimeoutError} once the time is up
 */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new TimeoutError())
    }, ms)
  })
  return Promise.race([promise, expired]).finally(() => {
    clearTimeout(timer)
  })
}
