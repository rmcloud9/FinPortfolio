// The four authentication calls, one function each. Components never call fetch directly.
import { apiRequest } from './api'

export const registerUser = ({ name, email, password }) =>
  apiRequest('/auth/register', { method: 'POST', body: { name, email, password } })

export const loginUser = ({ email, password, rememberMe }) =>
  apiRequest('/auth/login', { method: 'POST', body: { email, password, rememberMe } })

export const getCurrentUser = () => apiRequest('/auth/me')

export const logoutUser = () => apiRequest('/auth/logout', { method: 'POST' })
