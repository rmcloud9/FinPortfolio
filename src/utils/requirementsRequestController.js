// Decides WHEN a question is sent, for "Based on Your Requirements". Plain JavaScript (no React), so it can be
// tested on its own. Unlike the profile-based analysis page, NOTHING is requested when the page opens.
//
// Rules it enforces:
//   * A question is sent only when the user submits it, and only once it passes the basic checks (not empty,
//     not too long). A question that fails them never leaves the browser.
//   * While a request is running, a second submit is ignored (no duplicate requests).
//   * A new submit clears the previous answer first, so an old answer is never shown under a new question or error.
//   * A failure ends the loading state with an error. Nothing is retried automatically.
//   * If the user leaves the page, the request in flight is cancelled. React Strict Mode (development) mounts a
//     page twice to find bugs, so leaving only counts if the page does not come straight back.
//
// State: { status: 'idle' | 'loading' | 'success' | 'error', data, error }
import { checkQuestion } from './requirementsPresentation.js'

export const IDLE_REQUIREMENTS_STATE = Object.freeze({ status: 'idle', data: null, error: null })

// `request(question, signal)` must return a promise of the answer and honour the AbortSignal.
export function createRequirementsController(request) {
  let state = IDLE_REQUIREMENTS_STATE
  let inFlight = null // the AbortController of the running request, if any
  let isAttached = false
  let detachTimer = null
  const listeners = new Set()

  const update = (changes) => {
    state = { ...state, ...changes }
    listeners.forEach((listener) => listener())
  }

  return {
    getState: () => state,

    // For React's useSyncExternalStore
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    // Called when the page appears. Returns the function to call when it disappears. Sends nothing.
    attach() {
      isAttached = true
      clearTimeout(detachTimer)
      return () => {
        isAttached = false
        detachTimer = setTimeout(() => {
          if (!isAttached) inFlight?.abort()
        }, 0)
      }
    },

    // The "Generate Analysis" button. Returns true when a request was started.
    async submit(text) {
      if (inFlight) return false // already running: ignore a second click

      const checked = checkQuestion(text)
      if (!checked.ok) {
        update({ status: 'error', data: null, error: { name: 'QuestionError', status: 400, code: 'INVALID_QUESTION', message: checked.message } })
        return false
      }

      const abort = new AbortController()
      inFlight = abort
      update({ status: 'loading', data: null, error: null })
      try {
        const data = await request(checked.question, abort.signal)
        if (abort.signal.aborted) return true
        update({ status: 'success', data, error: null })
      } catch (error) {
        if (abort.signal.aborted || error?.name === 'AbortError') return true // we cancelled it on purpose
        update({ status: 'error', data: null, error })
      } finally {
        if (inFlight === abort) inFlight = null
      }
      return true
    },
  }
}
