import { useEffect, useState } from 'react'
import { AuthContext } from './AuthContext'
import { getCurrentUser, loginUser, logoutUser, registerUser } from '../services/authService'
import { setUnauthorizedHandler } from '../services/api'

// Wraps the whole app (see main.jsx) so any component can ask "who is logged in?".
function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  // true until the first "who am I?" answer arrives from the backend
  const [isLoading, setIsLoading] = useState(true)
  // true when the user was logged in but the session ended (the login page then explains why)
  const [sessionExpired, setSessionExpired] = useState(false)

  // When the app loads or the page is refreshed, ask the backend who the cookie belongs to
  useEffect(() => {
    let isCancelled = false

    getCurrentUser()
      .then((data) => {
        if (!isCancelled) setUser(data.user)
      })
      .catch(() => {
        // 401 simply means "not logged in"; a network error also leaves us logged out
        if (!isCancelled) setUser(null)
      })
      .finally(() => {
        if (!isCancelled) setIsLoading(false)
      })

    // If the component is removed before the answer arrives, ignore the answer
    return () => {
      isCancelled = true
    }
  }, [])

  // If any data request comes back 401, the session is over: forget the user.
  // ProtectedRoute then sends them to the login page automatically.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null)
      setSessionExpired(true)
    })
    return () => setUnauthorizedHandler(null)
  }, [])

  // These throw an ApiError on failure, so the forms can show the message.
  const login = async (credentials) => {
    const data = await loginUser(credentials)
    setUser(data.user)
    setSessionExpired(false)
    return data.user
  }

  const register = async (details) => {
    const data = await registerUser(details)
    setUser(data.user)
    setSessionExpired(false)
    return data.user
  }

  const logout = async () => {
    await logoutUser()
    setUser(null)
    setSessionExpired(false)
  }

  return (
    <AuthContext.Provider value={{ user, isLoading, sessionExpired, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export default AuthProvider
