// The two investor-profile API calls (same idea as investmentService.js).
import { apiRequest } from './api'

// Resolves to { profile } where profile is null until the user has saved one
export const fetchInvestorProfile = () => apiRequest('/investor-profile')

// Creates the profile the first time, replaces it afterwards. Resolves to { profile }.
export const saveInvestorProfileRequest = (payload) =>
  apiRequest('/investor-profile', { method: 'PUT', body: payload })
