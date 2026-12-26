import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from '../api/client'

interface AuthContextValue {
  token: string | null
  isAuthenticated: boolean
  login: (token: string) => void
  updateToken: (token: string) => void
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [token, setToken] = useState<string | null>(() => getStoredToken())

  const logout = useCallback(() => {
    clearStoredToken()
    setToken(null)
    queryClient.clear()
  }, [queryClient])

  const login = useCallback((newToken: string) => {
    setStoredToken(newToken)
    setToken(newToken)
  }, [])

  const updateToken = useCallback((newToken: string) => {
    setStoredToken(newToken)
    setToken(newToken)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearStoredToken()
      setToken(null)
      queryClient.clear()
    })
    return () => {
      setUnauthorizedHandler(null)
    }
  }, [queryClient])

  // Sync auth state across tabs
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'docdesk_admin_token') {
        const nextToken = event.newValue
        setToken(nextToken)
        if (!nextToken) {
          queryClient.clear()
        }
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [queryClient])

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      isAuthenticated: Boolean(token),
      login,
      updateToken,
      logout,
    }),
    [token, login, updateToken, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
