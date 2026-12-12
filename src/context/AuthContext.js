import { createContext } from 'react'

// The "shared box" that holds the login state. AuthProvider fills it, useAuth reads it.
export const AuthContext = createContext(null)
