import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  BookOpen,
  CheckCheck,
  CheckCircle2,
  MessageCircle,
  Repeat2,
  XCircle,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useNotifications, requestNotificationRefresh } from '../contexts/NotificationContext'
import { confirmWhatsAppDeal } from '../api/endpoints'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import BookCover from '../components/common/BookCover'
import Skeleton from '../components/common/Skeleton'

const Toast = useToast

const isApproval = (notification) =>
  notification.ReminderType === 'BOOK_APPROVAL' ||
  notification.Title === 'Your book has been approved!'

const isRejection = (notification) =>
  notification.ReminderType === 'BOOK_REJECTION' ||
  notification.Title === 'Your book was not approved'

const isFollowUp = (notification) =>
  notification.ReminderType === 'WHATSAPP_FOLLOWUP' ||
  notification.Title === 'Book deal follow-up'

const isExchangeOffer = (notification) => notification.ReminderType === 'WHATSAPP_EXCHANGE_OFFER'
const isExchangeOutcome = (notification) => String(notification.ReminderType || '').startsWith('EXCHANGE_')

const KIND = {
  approved: {
    icon: CheckCircle2,
    iconClass: 'bg-forest/10 text-forest',
    borderClass: 'border-l-forest',
    badge: 'bg-forest/15 text-forest border-forest/30',
    label: 'Approved',
  },
  rejected: {
    icon: XCircle,
    iconClass: 'bg-red-50 text-red-600',
    borderClass: 'border-l-red-500',
    badge: 'bg-red-50 text-red-700 border-red-200',
    label: 'Rejected',
  },
  followUp: {
    icon: MessageCircle,
    iconClass: 'bg-orange/10 text-orange',
    borderClass: 'border-l-orange',
    badge: 'bg-orange/15 text-orange border-orange/30',
    label: 'Follow-up required',
  },
  sold: {
    icon: CheckCircle2,
    iconClass: 'bg-forest/10 text-forest',
    borderClass: 'border-l-forest',
    badge: 'bg-forest/15 text-forest border-forest/30',
    label: 'Sold',
  },
  exchanged: {
    icon: Repeat2,
    iconClass: 'bg-forest/10 text-forest',
    borderClass: 'border-l-forest',
    badge: 'bg-forest/15 text-forest border-forest/30',
    label: 'Exchanged',
  },
  notCompleted: {
    icon: XCircle,
    iconClass: 'bg-charcoal/10 text-charcoal/60',
    borderClass: 'border-l-charcoal/20',
    badge: 'bg-charcoal/10 text-charcoal/65 border-charcoal/20',
    label: 'Deal not completed',
  },
  exchangeAccepted: {
    icon: Repeat2,
    iconClass: 'bg-forest/10 text-forest',
    borderClass: 'border-l-forest',
    badge: 'bg-forest/15 text-forest border-forest/30',
    label: 'Exchange accepted',
  },
  unavailable: {
    icon: XCircle,
    iconClass: 'bg-charcoal/10 text-charcoal/60',
    borderClass: 'border-l-charcoal/20',
    badge: 'bg-charcoal/10 text-charcoal/65 border-charcoal/20',
    label: 'Book no longer available',
  },
}

const kindOf = (notification) => {
  if (isApproval(notification)) return KIND.approved
  if (isRejection(notification)) return KIND.rejected
  if (isExchangeOutcome(notification)) {
    if (notification.ReminderType.indexOf('REJECTED') >= 0) return KIND.rejected
    if (notification.ReminderType === 'EXCHANGE_COMPLETED') return KIND.exchanged
    if (['EXCHANGE_CANCELLED', 'EXCHANGE_INSPECTION_REJECTED', 'EXCHANGE_RETURN_IN_PROGRESS'].includes(notification.ReminderType)) return KIND.notCompleted
    return KIND.exchangeAccepted
  }
  if (isFollowUp(notification)) {
    if (notification.ConnectionStatus === 'SOLD') return KIND.sold
    if (notification.ConnectionStatus === 'EXCHANGED') return KIND.exchanged
    if (notification.ConnectionStatus === 'NOT_COMPLETED') return KIND.notCompleted
    if (notification.ConnectionStatus === 'BOOK_UNAVAILABLE') return KIND.unavailable
    return KIND.followUp
  }
  return KIND.followUp
}

const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

const timeValue = (value) => {
  if (!value) return 0
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? 0 : date.getTime()
}

const Notifications = () => {
  const { userToken } = useAuth()
  const { notifications, loading, error, refresh, markRead, markAllRead } =
    useNotifications()
  const [filter, setFilter] = useState('all')
  const [updatingId, setUpdatingId] = useState('')
  const toast = Toast()

  const relevant = useMemo(
    () =>
      notifications
        .filter((notification) => isApproval(notification) || isRejection(notification) || isFollowUp(notification) || isExchangeOffer(notification) || isExchangeOutcome(notification))
        .sort((a, b) => timeValue(b.CreatedAt) - timeValue(a.CreatedAt)),
    [notifications],
  )

  const shown = useMemo(
    () => (filter === 'unread' ? relevant.filter((n) => !n.IsRead) : relevant),
    [relevant, filter],
  )

  const unreadCount = useMemo(
    () => relevant.filter((n) => !n.IsRead).length,
    [relevant],
  )

  const handleDealDecision = async (notification, decision) => {
    if (!notification.ConnectionID || !userToken || updatingId) return
    const label = decision === 'SOLD' ? 'sold' : decision === 'EXCHANGED' ? 'exchanged' : 'not completed'
    if (['SOLD', 'EXCHANGED'].includes(decision)) {
      const confirmed = window.confirm(
        `Mark this book as ${label}? It will be removed from Browse and kept in My Listings.`,
      )
      if (!confirmed) return
    }
    setUpdatingId(notification.ConnectionID)
    try {
      await confirmWhatsAppDeal({
        token: userToken,
        connectionId: notification.ConnectionID,
        decision,
      })
      toast.success(
        decision === 'NOT_COMPLETED'
          ? 'Marked as not completed. The book remains available.'
          : `Book marked as ${label}.`,
      )
      markRead(notification.NotificationID)
      requestNotificationRefresh()
      await refresh()
    } catch (err) {
      toast.error(err.message || 'Could not update the book status')
    } finally {
      setUpdatingId('')
    }
  }

  const renderCard = (n) => {
    const kind = kindOf(n)
    const Icon = kind.icon
    const followUp = isFollowUp(n)
    const exchangeOffer = isExchangeOffer(n)
    const awaitingOwner = followUp && n.ConnectionStatus === 'CONTACTED' && !!n.ConnectionID
    const whatsappExchange = n.ConnectionType === 'WHATSAPP_EXCHANGE_OFFER'
    const approved = isApproval(n)

    return (
      <Card key={n.NotificationID} className={`p-4 border-l-4 ${kind.borderClass} ${n.IsRead ? 'opacity-90' : ''}`}>
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${kind.iconClass}`}>
            <Icon className="w-5 h-5" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium text-charcoal">{n.Title}</p>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${kind.badge}`}>
                {kind.label}
              </span>
            </div>
            <p className="text-sm text-charcoal/65 mt-0.5">{n.Message}</p>

            {(n.BookTitle || n.BookImage) && (
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-cream/60 p-2">
                <BookCover
                  imageURL={n.BookImage}
                  alt={n.BookTitle || 'Book'}
                  className="w-10 h-14 rounded-lg object-cover bg-sage shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wide text-charcoal/40">Book</p>
                  <p className="text-sm font-medium text-charcoal truncate">{n.BookTitle || 'Book'}</p>
                </div>
              </div>
            )}

            <p className="text-xs text-charcoal/40 mt-2">{formatDate(n.CreatedAt)}</p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {awaitingOwner && (
                <>
                  {!whatsappExchange && <Button
                    size="sm"
                    loading={updatingId === n.ConnectionID}
                    disabled={!!updatingId}
                    onClick={() => handleDealDecision(n, 'SOLD')}
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5" /> Sold
                  </Button>}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!updatingId}
                    onClick={() => handleDealDecision(n, 'EXCHANGED')}
                  >
                    <Repeat2 className="w-4 h-4 mr-1.5" /> Exchanged
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!!updatingId}
                    onClick={() => handleDealDecision(n, 'NOT_COMPLETED')}
                  >
                    <XCircle className="w-4 h-4 mr-1.5" /> Deal not completed
                  </Button>
                </>
              )}

              {approved && n.BookID && n.BookStatus === 'Available' && (
                <Link
                  to={`/books/${n.BookID}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                >
                  <BookOpen className="w-3.5 h-3.5" /> View listing
                </Link>
              )}

              {(isRejection(n) || (approved && n.BookID && n.BookStatus !== 'Available')) && (
                <Link
                  to="/my-books"
                  className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                >
                  <BookOpen className="w-3.5 h-3.5" /> My listings
                </Link>
              )}

              {followUp && (
                <Link
                  to="/connections"
                  className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> View connection
                </Link>
              )}

              {exchangeOffer && (
                <Link to="/connections" className="inline-flex items-center gap-1 text-xs font-medium text-forest hover:underline">
                  <MessageCircle className="w-3.5 h-3.5" /> Review exchange offer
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
        </div>
      </Card>
    )
  }

  return (
    <div className="container-page py-8 max-w-3xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="font-serif font-medium tracking-tight text-forest text-3xl flex items-center gap-2">
            <Bell className="w-6 h-6 text-forest" /> Notifications
          </h2>
          <p className="text-charcoal/50 text-sm">
            Updates about your listings and WhatsApp connections.
            {unreadCount > 0 ? ` ${unreadCount} unread.` : ''}
          </p>
        </div>
        {unreadCount > 0 && (
          <Button variant="outline" size="sm" onClick={markAllRead}>
            <CheckCheck className="w-4 h-4 mr-1.5" /> Mark all read
          </Button>
        )}
      </div>

      <div className="flex gap-2 mb-4">
        {[
          { id: 'all', label: 'All' },
          { id: 'unread', label: `Unread (${unreadCount})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
              filter === tab.id
                ? 'bg-forest text-cream'
                : 'bg-white text-charcoal/60 border border-line hover:text-forest'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && relevant.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="w-full h-24" />
          ))}
        </div>
      ) : error && relevant.length === 0 ? (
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
            Updates about your listings and WhatsApp connections will appear here.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">{shown.map(renderCard)}</div>
      )}
    </div>
  )
}

export default Notifications

