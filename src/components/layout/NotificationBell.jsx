import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, CheckCheck } from 'lucide-react'
import { useNotifications } from '../../contexts/NotificationContext'

const typeDot = {
  ACTION: 'bg-orange',
  SUCCESS: 'bg-forest',
  WARNING: 'bg-red-500',
  INFO: 'bg-forest/50',
}

const notificationTarget = (notification) => {
  if (!notification.ConnectionID) return '/notifications'
  if (notification.Title === 'New buying enquiry' || notification.Title === 'New exchange enquiry') return `/messages/${notification.ConnectionID}`
  if (notification.Title === 'New sale enquiry' || notification.Title === 'New exchange request') return '/connections?tab=received'
  if (notification.Title === 'Connection rejected') return '/connections?tab=rejected'
  if (notification.Title === 'Conversation closed' || notification.Title === 'Conversation blocked') return '/connections?tab=closed'
  if (notification.Title === 'Connection accepted' || notification.Title === 'Conversation ready' || notification.Title === 'New chat message') return `/messages/${notification.ConnectionID}`
  return '/connections'
}

const timeAgo = (value) => {
  if (!value) return ''
  const date = new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return value
  const diff = Date.now() - date.getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return date.toLocaleDateString()
}

const NotificationBell = () => {
  const { notifications, unread, markRead, markAllRead } = useNotifications()
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onClick = (event) => {
      if (boxRef.current && !boxRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative p-2 rounded-xl text-charcoal/60 hover:text-forest hover:bg-sage transition-colors"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
      >
        <Bell className="w-5 h-5" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-orange text-charcoal text-[10px] font-bold flex items-center justify-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] bg-white rounded-2xl shadow-card border border-charcoal/10 overflow-hidden z-[80]">
          <div className="flex items-center justify-between px-4 py-3 border-b border-charcoal/5">
            <p className="font-serif font-semibold text-charcoal">
              Notifications
            </p>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-charcoal/50">
                No notifications yet.
              </p>
            ) : (
              notifications.slice(0, 8).map((n) => (
                <Link
                  key={n.NotificationID}
                  to={notificationTarget(n)}
                  onClick={() => {
                    setOpen(false)
                    if (!n.IsRead) markRead(n.NotificationID)
                  }}
                  className={`block px-4 py-3 border-b border-charcoal/5 last:border-0 hover:bg-cream transition-colors ${
                    n.IsRead ? '' : 'bg-sage/30'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                        n.IsRead
                          ? 'bg-charcoal/20'
                          : typeDot[n.Type] || 'bg-forest'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-charcoal truncate">
                        {n.Title}
                      </p>
                      <p className="text-xs text-charcoal/60 line-clamp-2">
                        {n.Message}
                      </p>
                      <p className="text-[11px] text-charcoal/40 mt-0.5">
                        {timeAgo(n.CreatedAt)}
                      </p>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>

          <Link
            to="/notifications"
            onClick={() => setOpen(false)}
            className="block px-4 py-3 text-center text-sm font-medium text-forest hover:bg-cream border-t border-charcoal/5"
          >
            View all notifications
          </Link>
        </div>
      )}
    </div>
  )
}

export default NotificationBell
