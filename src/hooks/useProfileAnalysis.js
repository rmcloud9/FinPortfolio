import { useEffect, useState, useSyncExternalStore } from 'react'
import { requestProfileAnalysis } from '../services/portfolioAnalysisService'
import { createAnalysisController } from '../utils/analysisRequestController'

// Requests the AI portfolio analysis when the page opens (the backend may answer from its saved analysis),
// and offers `regenerate` for the button (which always asks the AI again).
// Returns { status, data, error, regenerate }:
//   status 'idle' or 'loading' -> show the loading state     'success' -> data is the analysis
//   status 'error'             -> error is an ApiError (data may still hold the previous analysis)
// All the "when to request" rules live in analysisRequestController.js.
export function useProfileAnalysis() {
  const [controller] = useState(() => createAnalysisController((signal, options) => requestProfileAnalysis({ signal, ...options })))
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState)

  useEffect(() => controller.attach(), [controller])

  return { ...state, regenerate: controller.regenerate }
}
