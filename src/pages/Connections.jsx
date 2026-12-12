import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, MessageCircle, RefreshCw, Repeat2, XCircle } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { confirmWhatsAppDeal, getMyConnectionHistory } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import BookCover from '../components/common/BookCover'
import { toList } from '../utils/normalize'

const Toast = useToast

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending follow-ups' },
  { id: 'completed', label: 'Completed' },
]

const STATUS_STYLE = {
  CONTACTED: 'bg-orange/15 text-orange border-orange/30',
  SOLD: 'bg-forest/15 text-forest border-forest/30',
  EXCHANGED: 'bg-forest/15 text-forest border-forest/30',
  NOT_COMPLETED: 'bg-charcoal/10 text-charcoal/65 border-charcoal/20',
  BOOK_UNAVAILABLE: 'bg-charcoal/10 text-charcoal/65 border-charcoal/20',
}

const statusLabel = (status) => {
  if (status === 'CONTACTED') return 'Contacted'
  if (status === 'SOLD') return 'Sold'
  if (status === 'EXCHANGED') return 'Exchanged'
  if (status === 'NOT_COMPLETED') return 'Deal not completed'
  if (status === 'BOOK_UNAVAILABLE') return 'Book no longer available'
  return status || 'Contacted'
}

const formatDate = (value) => {
  if (!value) return 'Date unavailable'
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

export default function Connections() {
  const { userToken } = useAuth()
  const toast = Toast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState('all')
  const [busyId, setBusyId] = useState('')

  const refresh = useCallback(async () => {
    try {
      setError('')
      setItems(toList(await getMyConnectionHistory(userToken), ['connections']))
    } catch (err) {
      setError(err.message || 'Could not load your WhatsApp connections')
    } finally {
      setLoading(false)
    }
  }, [userToken])

  useEffect(() => { refresh() }, [refresh])

  const lists = useMemo(() => ({
    all: items,
    pending: items.filter((item) => item.MyRole === 'OWNER' && item.FollowUpPending),
    completed: items.filter((item) => ['SOLD', 'EXCHANGED'].includes(item.Status)),
  }), [items])

  const decide = async (item, decision) => {
    const label = decision === 'SOLD' ? 'sold' : decision === 'EXCHANGED' ? 'exchanged' : 'not completed'
    if (['SOLD', 'EXCHANGED'].includes(decision) &&
      !window.confirm(`Mark “${item.BookTitle}” as ${label}? It will be removed from Browse and kept in My Listings.`)) return
    setBusyId(item.ConnectionID)
    try {
      await confirmWhatsAppDeal({ token: userToken, connectionId: item.ConnectionID, decision })
      toast.success(decision === 'NOT_COMPLETED'
        ? 'Marked as not completed. The book remains available.'
        : `Book marked as ${label}.`)
      requestNotificationRefresh()
      await refresh()
    } catch (err) {
      toast.error(err.message || 'Could not update this connection')
    } finally {
      setBusyId('')
    }
  }

  const renderCard = (item) => {
    const otherName = item.MyRole === 'OWNER' ? item.InterestedUserName : item.OwnerName
    const otherLabel = item.MyRole === 'OWNER' ? 'Interested reader' : 'Owner'
    return (
      <Card key={item.ConnectionID} className="p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row gap-4">
          <BookCover
            imageURL={item.BookImage}
            alt={item.BookTitle}
            className="w-20 h-28 rounded-xl object-cover bg-sage shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="text-xs uppercase tracking-wide text-forest font-semibold">
                {item.ConnectionType || 'Purchase'}
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[item.Status] || STATUS_STYLE.CONTACTED}`}>
                {statusLabel(item.Status)}
              </span>
            </div>
            <h3 className="font-serif font-semibold text-charcoal">{item.BookTitle || 'Book'}</h3>
            <p className="text-sm text-charcoal/60 mt-1">
              {otherLabel}: <span className="font-medium text-charcoal">{otherName || 'SwapShelf reader'}</span>
            </p>
            <p className="text-xs text-charcoal/45 mt-2">Contacted {formatDate(item.CreatedAt)}</p>

            {item.MyRole === 'OWNER' && item.FollowUpPending && (
              <div className="mt-4 rounded-xl border border-orange/30 bg-orange/10 p-3">
                <p className="text-sm text-charcoal/75 mb-2">
                  Did this deal complete? Confirm the outcome so Browse stays accurate.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" loading={busyId === item.ConnectionID} disabled={!!busyId} onClick={() => decide(item, 'SOLD')}>
                    <CheckCircle2 className="w-4 h-4 mr-1.5" /> Sold
                  </Button>
                  <Button size="sm" variant="outline" disabled={!!busyId} onClick={() => decide(item, 'EXCHANGED')}>
                    <Repeat2 className="w-4 h-4 mr-1.5" /> Exchanged
                  </Button>
                  <Button size="sm" variant="ghost" disabled={!!busyId} onClick={() => decide(item, 'NOT_COMPLETED')}>
                    <XCircle className="w-4 h-4 mr-1.5" /> Deal not completed
                  </Button>
                </div>
              </div>
            )}

            {item.MyRole === 'INTERESTED' && item.Status === 'CONTACTED' && (
              <p className="text-xs text-charcoal/55 mt-3">
                The owner can confirm this deal from their listings. Your book link stays valid.
              </p>
            )}

            {item.BookID && ['Available', 'Unavailable'].includes(item.BookStatus) && (
              <Link
                to={`/books/${item.BookID}`}
                className="mt-3 inline-flex items-center text-xs font-medium text-forest hover:underline"
              >
                View listing
              </Link>
            )}
          </div>
        </div>
      </Card>
    )
  }

  const current = lists[activeTab]

  return (
    <div className="container-page py-8 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="font-serif font-bold text-2xl text-charcoal">My WhatsApp Connections</h1>
          <p className="text-sm text-charcoal/55">
            Books you contacted or that contacted you. The conversation itself happens on WhatsApp.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} loading={loading}>
          <RefreshCw className="w-4 h-4 mr-2" /> Refresh
        </Button>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2 mb-5" role="tablist" aria-label="Connection categories">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium ${
              activeTab === tab.id
                ? 'bg-forest text-white'
                : 'bg-white border border-charcoal/10 text-charcoal/65 hover:text-forest'
            }`}
          >
            {tab.label}
            <span className={`ml-2 rounded-full px-1.5 py-0.5 text-xs ${activeTab === tab.id ? 'bg-white/20' : 'bg-sage'}`}>
              {lists[tab.id].length}
            </span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="h-32 rounded-2xl bg-sage/60 animate-pulse" />
          <div className="h-32 rounded-2xl bg-sage/60 animate-pulse" />
        </div>
      ) : error ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-charcoal/65">{error}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={refresh}>Try again</Button>
        </Card>
      ) : current.length ? (
        <div className="space-y-3">{current.map(renderCard)}</div>
      ) : (
        <Card className="p-10 text-center">
          <MessageCircle className="w-9 h-9 text-forest/35 mx-auto mb-3" />
          <h2 className="font-serif font-semibold text-charcoal">Nothing here yet</h2>
          <p className="text-sm text-charcoal/55 mt-1">
            {activeTab === 'pending'
              ? 'No WhatsApp contacts are waiting for your confirmation.'
              : 'When you connect with an owner on WhatsApp, the contact appears here.'}
          </p>
          <Link to="/books" className="mt-3 inline-block text-sm font-medium text-forest hover:underline">
            Browse books
          </Link>
        </Card>
      )}
    </div>
  )
}
