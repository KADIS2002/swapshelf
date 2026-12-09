import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'
import { toast } from 'sonner'
import { loginUser, adminLogin } from '../api/endpoints'

const USER_TOKEN_KEY = 'swapshelf_user_token'
const ADMIN_TOKEN_KEY = 'swapshelf_admin_token'
const USER_PROFILE_KEY = 'swapshelf_user_profile'
const ADMIN_PROFILE_KEY = 'swapshelf_admin_profile'

const AuthContext = createContext(null)

function readStoredProfile(key) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    // Corrupted storage should never crash the app.
    localStorage.removeItem(key)
    return null
  }
}

// The API layer already unwraps `{ success, data }`, so `res` is normally
// `{ token, user }`. Accept a nested `data` shape too, just in case.
function readAuthPayload(res) {
  const payload =
    res && res.data && (res.data.token || res.data.user) ? res.data : res

  if (!payload || !payload.token || !payload.user) {
    throw { message: 'Unexpected response from the server', code: 500 }
  }

  return payload
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [admin, setAdmin] = useState(null)
  const [userToken, setUserToken] = useState(null)
  const [adminToken, setAdminToken] = useState(null)
  const [loading, setLoading] = useState(true)

  // Restore persisted sessions on first mount.
  useEffect(() => {
    const ut = localStorage.getItem(USER_TOKEN_KEY)
    const at = localStorage.getItem(ADMIN_TOKEN_KEY)
    const up = readStoredProfile(USER_PROFILE_KEY)
    const ap = readStoredProfile(ADMIN_PROFILE_KEY)

    if (ut) setUserToken(ut)
    if (at) setAdminToken(at)
    if (up) setUser(up)
    if (ap) setAdmin(ap)
    setLoading(false)
  }, [])

  const logoutUser = useCallback(() => {
    setUser(null)
    setUserToken(null)
    localStorage.removeItem(USER_TOKEN_KEY)
    localStorage.removeItem(USER_PROFILE_KEY)
  }, [])

  const logoutAdmin = useCallback(() => {
    setAdmin(null)
    setAdminToken(null)
    localStorage.removeItem(ADMIN_TOKEN_KEY)
    localStorage.removeItem(ADMIN_PROFILE_KEY)
  }, [])

  // The API layer dispatches this when an authenticated request returns 401.
  useEffect(() => {
    const handleExpired = (event) => {
      const token = event.detail?.token
      if (!token) return

      const currentUserToken = localStorage.getItem(USER_TOKEN_KEY)
      const currentAdminToken = localStorage.getItem(ADMIN_TOKEN_KEY)

      if (token === currentUserToken) {
        logoutUser()
        toast.error(
          event.detail?.message || 'Your session expired. Please log in again.',
        )
      } else if (token === currentAdminToken) {
        logoutAdmin()
        toast.error(
          event.detail?.message ||
            'Your admin session expired. Please log in again.',
        )
      }
    }

    window.addEventListener('swapshelf:session-expired', handleExpired)
    return () =>
      window.removeEventListener('swapshelf:session-expired', handleExpired)
  }, [logoutUser, logoutAdmin])

  const loginAsUser = async (email, password) => {
    const res = await loginUser({ email, password })
    const { token, user: authenticatedUser } = readAuthPayload(res)

    setUserToken(token)
    setUser(authenticatedUser)
    localStorage.setItem(USER_TOKEN_KEY, token)
    localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(authenticatedUser))

    return { token, user: authenticatedUser }
  }

  const loginAsAdmin = async (email, password) => {
    const res = await adminLogin({ email, password })
    const { token, user: authenticatedAdmin } = readAuthPayload(res)

    setAdminToken(token)
    setAdmin(authenticatedAdmin)
    localStorage.setItem(ADMIN_TOKEN_KEY, token)
    localStorage.setItem(ADMIN_PROFILE_KEY, JSON.stringify(authenticatedAdmin))

    return { token, user: authenticatedAdmin }
  }

  // Keep the in-memory profile in sync after a profile update.
  const updateUser = useCallback((patch) => {
    setUser((prev) => {
      const next = { ...(prev || {}), ...(patch || {}) }
      localStorage.setItem(USER_PROFILE_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const role = adminToken ? 'admin' : userToken ? 'user' : null

  const value = {
    user,
    admin,
    userToken,
    adminToken,
    role,
    loading,
    isAuthenticated: () => !!userToken || !!adminToken,
    isUser: () => !!userToken,
    isAdmin: () => !!adminToken,
    loginAsUser,
    loginAsAdmin,
    logoutUser,
    logoutAdmin,
    updateUser,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
