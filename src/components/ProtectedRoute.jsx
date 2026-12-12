import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import AuthLoading from './AuthLoading'

// Wraps pages that need a logged-in user. Not logged in -> sent to /login.
function ProtectedRoute() {
  const { user, isLoading } = useAuth()

  if (isLoading) return <AuthLoading />
  if (!user) return <Navigate to="/login" replace />

  return <Outlet /> // renders the page nested inside this route
}

export default ProtectedRoute
