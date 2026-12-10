import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, CheckCheck, BookOpen } from 'lucide-react'
import { useNotifications } from '../contexts/NotificationContext'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import Skeleton from '../components/common/Skeleton'

const typeStyle = {
  ACTION: 'border-l-orange',
  SUCCESS: 'border-l-forest',
  WARNING: 'border-l-red-500',
  INFO: 'border-l-forest/40',
}

const notificationTarget = (notification) => {
  if (notification.Title === 'Buyer confirmation required' || notification.ReminderType === 'BUYER_CONFIRMATION_48H') return '/my-deals'
  if (notification.ReminderType) return `/messages/${notification.ConnectionID}`
  if (notification.Title === 'New buying enquiry' || notification.Title === 'New exchange enquiry') return `/messages/${notification.ConnectionID}`
  if (notification.Title === 'New sale enquiry' || notification.Title === 'New exchange request') return '/connections?tab=received'
  if (notification.Title === 'Connection rejected') return '/connections?tab=rejected'
  if (notification.Title === 'Conversation closed' || notification.Title === 'Conversation blocked') return '/connections?tab=closed'
  if (notification.Title === 'Connection accepted' || notification.Title === 'Conversation ready' || notification.Title === 'New chat message') return `/messages/${notification.ConnectionID}`
  return '/connections'
}

const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

const Notifications = () => {
  const { notifications, unread, loading, error, refresh, markRead, markAllRead } =
    useNotifications()
  const [filter, setFilter] = useState('all')

  const shown = useMemo(
    () =>
      filter === 'unread'
        ? notifications.filter((n) => !n.IsRead)
        : notifications,
    [notifications, filter],
  )

  return (
    <div className="container-page py-8 max-w-3xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="font-serif font-bold text-2xl text-charcoal flex items-center gap-2">
            <Bell className="w-6 h-6 text-forest" /> Notifications
          </h2>
          <p className="text-charcoal/50 text-sm">
            Updates about your SwapShelf conversations and connection requests.
            {unread > 0 ? ` ${unread} unread.` : ''}
          </p>
        </div>
        {unread > 0 && (
          <Button variant="outline" size="sm" onClick={markAllRead}>
            <CheckCheck className="w-4 h-4 mr-1.5" /> Mark all read
          </Button>
        )}
      </div>

      <div className="flex gap-2 mb-4">
        {[
          { id: 'all', label: 'All' },
          { id: 'unread', label: `Unread (${unread})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
              filter === tab.id
                ? 'bg-forest text-white'
                : 'bg-white text-charcoal/60 border border-charcoal/10 hover:text-forest'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && notifications.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="w-full h-24" />
          ))}
        </div>
      ) : error && notifications.length === 0 ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-charcoal/60 mb-3">{error}</p>
          <Button variant="outline" size="sm" onClick={refresh}>
            Try again
          </Button>
        </Card>
      ) : shown.length === 0 ? (
        <Card className="p-10 text-center">
          <Bell className="w-10 h-10 text-forest/30 mx-auto mb-3" />
          <p className="font-serif font-semibold text-charcoal">
            Nothing here yet
          </p>
              <p className="text-sm text-charcoal/50">
                Request updates will appear here.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {shown.map((n) => (
            <Card
              key={n.NotificationID}
              className={`p-4 border-l-4 ${
                typeStyle[n.Type] || 'border-l-charcoal/20'
              } ${n.IsRead ? 'opacity-80' : ''}`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-charcoal">{n.Title}</p>
                  <p className="text-sm text-charcoal/65 mt-0.5">{n.Message}</p>
                  <p className="text-xs text-charcoal/40 mt-1">
                    {formatDate(n.CreatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {n.ConnectionID && (
                    <Link
                      to={notificationTarget(n)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                    >
                      <BookOpen className="w-3.5 h-3.5" /> Open connection
                    </Link>
                  )}
                  {!n.IsRead && (
                    <button
                      type="button"
                      onClick={() => markRead(n.NotificationID)}
                      className="text-xs font-medium text-charcoal/50 hover:text-forest"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

export default Notifications
