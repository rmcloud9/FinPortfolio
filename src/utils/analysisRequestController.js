// Decides WHEN the AI analysis is requested. Plain JavaScript (no React), so it can be tested on its own.
//
// Rules it enforces:
//   * One request when the page opens. Re-rendering the page never sends another.
//   * React Strict Mode (development) mounts, unmounts and mounts a page again to find bugs. That must not
//     send two requests, so leaving is only treated as real if the page does not come back straight away.
//   * If the user really leaves the page, the request in flight is cancelled (the backend then also stops
//     waiting for Gemini).
//   * The request made when the page opens lets the backend answer from its saved analysis. "Regenerate"
//     starts a new request that tells the backend to skip it ({ regenerate: true }), but not while one is
//     already running.
//   * A failed request is never retried automatically. The user decides.
//   * A failure keeps the last successful analysis, so one bad attempt does not throw away a good result.
//
// State: { status: 'idle' | 'loading' | 'success' | 'error', data, error }

export const IDLE_ANALYSIS_STATE = Object.freeze({ status: 'idle', data: null, error: null })

// `request(signal, { regenerate })` must return a promise of the analysis and honour the AbortSignal.
export function createAnalysisController(request) {
  let state = IDLE_ANALYSIS_STATE
  let inFlight = null // the AbortController of the running request, if any
  let isAttached = false
  let detachTimer = null
  const listeners = new Set()

  const update = (changes) => {
    state = { ...state, ...changes }
    listeners.forEach((listener) => listener())
  }

  async function run({ regenerate }) {
    const abort = new AbortController()
    inFlight = abort
    update({ status: 'loading', error: null })
    try {
      const data = await request(abort.signal, { regenerate })
      if (abort.signal.aborted) return
      update({ status: 'success', data, error: null })
    } catch (error) {
      if (abort.signal.aborted || error?.name === 'AbortError') return // we cancelled it on purpose
      update({ status: 'error', error }) // `data` keeps the previous analysis, if there was one
    } finally {
      if (inFlight === abort) inFlight = null
    }
  }

  return {
    getState: () => state,

    // For React's useSyncExternalStore
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    // Called when the page appears. Returns the function to call when it disappears.
    attach() {
      isAttached = true
      clearTimeout(detachTimer)
      if (state.status === 'idle') run({ regenerate: false }) // the first time only: a saved analysis is fine
      return () => {
        isAttached = false
        // Wait one tick: Strict Mode attaches again immediately, a real navigation does not
        detachTimer = setTimeout(() => {
          if (!isAttached) inFlight?.abort()
        }, 0)
      }
    },

    // The "Regenerate Analysis" button (also "Try again" after an error): always a fresh analysis
    regenerate() {
      if (inFlight) return false // already generating
      run({ regenerate: true })
      return true
    },
  }
}
