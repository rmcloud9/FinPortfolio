import { useEffect, useState, useSyncExternalStore } from 'react'
import { requestRequirementsAnalysis } from '../services/portfolioAnalysisService'
import { createRequirementsController } from '../utils/requirementsRequestController'

// Sends the user's question when they submit it (never when the page opens).
// Returns { status, data, error, submit }:
//   status 'idle'    -> nothing asked yet            'loading' -> a request is running
//   status 'success' -> data is the answer           'error'   -> error describes what went wrong (an ApiError or a
//                                                                 small object for a question that failed the checks)
// All the "when to send" rules live in requirementsRequestController.js.
export function useRequirementsAnalysis() {
  const [controller] = useState(() => createRequirementsController((question, signal) => requestRequirementsAnalysis({ question, signal })))
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState)

  useEffect(() => controller.attach(), [controller])

  return { ...state, submit: controller.submit }
}
