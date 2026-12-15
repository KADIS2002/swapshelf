import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useAuth } from './AuthContext'
import {
  getMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../api/endpoints'
import { toList } from '../utils/normalize'

const NotificationContext = createContext(null)

const POLL_MS = 60000

export function NotificationProvider({ children }) {
  const { userToken } = useAuth()
  const [notifications, setNotifications] = useState([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const hasLoaded = useRef(false)

  const refresh = useCallback(async () => {
    if (!userToken || inFlight.current || (typeof document !== 'undefined' && document.hidden)) return
    inFlight.current = true
    const initialLoad = !hasLoaded.current
    if (initialLoad) setLoading(true)
    try {
      const res = await getMyNotifications(userToken)
      const list = toList(res?.notifications, ['notifications'])
      setNotifications((current) => {
        const unchanged = current.length === list.length && current.every((item, index) => {
          const next = list[index]
          if (!next) return false
          const currentKeys = Object.keys(item)
          return currentKeys.length === Object.keys(next).length &&
            currentKeys.every((key) => item[key] === next[key])
        })
        return unchanged ? current : list
      })
      setUnread(
        typeof res?.unread === 'number'
          ? res.unread
          : list.filter((n) => !n.IsRead).length,
      )
      setError('')
    } catch (err) {
      // A 401 is handled globally by AuthContext; keep other errors quiet here
      // so the navbar does not spam toasts on every poll.
      setError(err?.message || 'Could not load notifications')
    } finally {
      hasLoaded.current = true
      if (initialLoad) setLoading(false)
      inFlight.current = false
    }
  }, [userToken])

  useEffect(() => {
    if (!userToken) {
      hasLoaded.current = false
      setNotifications([])
      setUnread(0)
      setLoading(false)
      setError('')
      return undefined
    }

    hasLoaded.current = false
    refresh()
    const timer = window.setInterval(refresh, POLL_MS)
    const handleVisibility = () => {
      if (!document.hidden) refresh()
    }

    const handleRefresh = () => refresh()
    window.addEventListener('swapshelf:notifications-refresh', handleRefresh)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      window.clearInterval(timer)
      window.removeEventListener(
        'swapshelf:notifications-refresh',
        handleRefresh,
      )
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [userToken, refresh])

  const markRead = useCallback(
    async (notificationId) => {
      if (!userToken || !notificationId) return
      setNotifications((current) =>
        current.map((n) =>
          n.NotificationID === notificationId ? { ...n, IsRead: true } : n,
        ),
      )
      setUnread((current) => Math.max(0, current - 1))
      try {
        await markNotificationRead({ token: userToken, notificationId })
      } catch {
        refresh()
      }
    },
    [userToken, refresh],
  )

  const markAllRead = useCallback(async () => {
    if (!userToken) return
    setNotifications((current) => current.map((n) => ({ ...n, IsRead: true })))
    setUnread(0)
    try {
      await markAllNotificationsRead(userToken)
    } catch {
      refresh()
    }
  }, [userToken, refresh])

  const value = useMemo(() => ({
    notifications,
    unread,
    loading,
    error,
    refresh,
    markRead,
    markAllRead,
  }), [notifications, unread, loading, error, refresh, markRead, markAllRead])

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  )
}

export const useNotifications = () => {
  const ctx = useContext(NotificationContext)
  if (!ctx) {
    throw new Error('useNotifications must be used within NotificationProvider')
  }
  return ctx
}

// Call after any connection action so the bell updates without waiting for the
// next poll.
export function requestNotificationRefresh() {
  window.dispatchEvent(new CustomEvent('swapshelf:notifications-refresh'))
}
