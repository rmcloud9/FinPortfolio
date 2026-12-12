import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import AuthLoading from './AuthLoading'

// Wraps /login and /register. Already logged in -> sent straight to the dashboard.
function PublicOnlyRoute() {
  const { user, isLoading } = useAuth()

  if (isLoading) return <AuthLoading />
  if (user) return <Navigate to="/dashboard" replace />

  return <Outlet />
}

export default PublicOnlyRoute
