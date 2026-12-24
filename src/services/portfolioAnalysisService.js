// The one AI-analysis API call (same idea as investmentService.js and investorProfileService.js).
import { apiRequest } from './api'

// Asks the backend to generate a NEW profile-based analysis for the logged-in user.
// It is a POST with no body: the backend finds the user from the login cookie, which apiRequest sends
// (credentials: 'include'). `signal` lets the caller cancel the request.
// Resolves to { generatedAt, disclaimer, facts, analysis, definitions, meta }.
export const requestProfileAnalysis = ({ signal } = {}) =>
  apiRequest('/portfolio-analysis/profile-based', { method: 'POST', signal })
