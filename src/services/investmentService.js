// The five investment API calls, one function each (same idea as authService.js).
import { apiRequest } from './api'

export const fetchInvestments = () => apiRequest('/investments')

export const createInvestment = (payload) => apiRequest('/investments', { method: 'POST', body: payload })

export const updateInvestmentById = (id, payload) =>
  apiRequest(`/investments/${id}`, { method: 'PATCH', body: payload })

export const deleteInvestmentById = (id) => apiRequest(`/investments/${id}`, { method: 'DELETE' })
