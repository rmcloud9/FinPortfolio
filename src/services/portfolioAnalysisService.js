// The one AI-analysis API call (same idea as investmentService.js and investorProfileService.js).
import { apiRequest } from './api'

// Asks the backend for the profile-based analysis of the logged-in user.
//
// Normally (no option) the backend answers with the analysis it saved earlier when the profile and the
// investments have not changed since, and only asks the AI when they have. That is what happens when the page opens.
// `regenerate: true` (the "Regenerate Analysis" button) skips the saved analysis and always asks the AI again.
//
// The backend finds the user from the login cookie, which apiRequest sends (credentials: 'include'): no user
// id is ever sent. The body is only sent when regenerating, so the page-open request is exactly what it was
// before. `signal` lets the caller cancel the request.
// Resolves to { generatedAt, disclaimer, facts, analysis, definitions, meta }.
export const requestProfileAnalysis = ({ signal, regenerate = false } = {}) =>
  apiRequest('/portfolio-analysis/profile-based', {
    method: 'POST',
    body: regenerate ? { regenerate: true } : undefined,
    signal,
  })
