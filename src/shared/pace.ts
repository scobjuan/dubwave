/** Largest share of time that repeated work on the page may take: one part in this many. */
export const PACE_SHARE = 50

/**
 * Keeps repeated work cheap on every page: after each run it asks for a rest in proportion to what
 * the run took, so slow pages are looked at less often instead of being slowed down (ADR 0046).
 */
export class Pace {
  private next = 0

  /**
   * @param minMs - shortest time between two runs
   * @param maxMs - longest rest, however slow a run was
   */
  constructor(
    private readonly minMs: number,
    private readonly maxMs: number
  ) {}

  /** Milliseconds left until the next run is due; 0 when it is due now. */
  get wait(): number {
    return Math.max(0, this.next - Date.now())
  }

  /**
   * Runs the work now and sets the rest after it.
   * @param work - what to run
   * @returns what the work returns
   */
  run<T>(work: () => T): T {
    const start = performance.now()
    try {
      return work()
    } finally {
      const rest = (performance.now() - start) * PACE_SHARE
      this.next = Date.now() + Math.min(this.maxMs, Math.max(this.minMs, rest))
    }
  }
}
