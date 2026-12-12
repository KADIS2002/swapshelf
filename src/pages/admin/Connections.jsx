import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, MessageCircle, RefreshCw, Repeat2, Search, XCircle } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { confirmWhatsAppDeal, getAdminConnections } from '../../api/endpoints'
import { useToast } from '../../components/common/Toast'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import BookCover from '../../components/common/BookCover'
import Skeleton from '../../components/common/Skeleton'
import { toList } from '../../utils/normalize'

const Toast = useToast

const FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'PENDING', label: 'Pending follow-up' },
  { id: 'SOLD', label: 'Sold' },
  { id: 'EXCHANGED', label: 'Exchanged' },
  { id: 'NOT_COMPLETED', label: 'Not completed' },
]

const STATUS_STYLE = {
  CONTACTED: 'bg-orange/15 text-orange border-orange/30',
  SOLD: 'bg-forest/15 text-forest border-forest/30',
  EXCHANGED: 'bg-forest/15 text-forest border-forest/30',
  NOT_COMPLETED: 'bg-charcoal/10 text-charcoal/65 border-charcoal/20',
  BOOK_UNAVAILABLE: 'bg-charcoal/10 text-charcoal/65 border-charcoal/20',
}

const statusLabel = (status) => {
  if (status === 'CONTACTED') return 'Pending follow-up'
  if (status === 'SOLD') return 'Sold'
  if (status === 'EXCHANGED') return 'Exchanged'
  if (status === 'NOT_COMPLETED') return 'Deal not completed'
  if (status === 'BOOK_UNAVAILABLE') return 'Book no longer available'
  return status || 'Pending follow-up'
}

const formatDate = (value) => {
  if (!value) return '—'
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

export default function AdminConnections() {
  const { adminToken } = useAuth()
  const toast = Toast()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('ALL')
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setRows(toList(await getAdminConnections(adminToken), ['connections']))
    } catch (err) {
      toast.error(err.message || 'Could not load WhatsApp connections')
    } finally {
      setLoading(false)
    }
  }, [adminToken, toast])

  useEffect(() => { load() }, [load])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return rows.filter((row) => {
      if (filter === 'PENDING' && row.Status !== 'CONTACTED') return false
      if (!['ALL', 'PENDING'].includes(filter) && row.Status !== filter) return false
      if (!needle) return true
      return [row.BookTitle, row.OwnerName, row.InterestedUserName, row.ConnectionID]
        .some((value) => String(value || '').toLowerCase().includes(needle))
    })
  }, [rows, filter, query])

  const decide = async (row, decision) => {
    const label = decision === 'SOLD' ? 'sold' : decision === 'EXCHANGED' ? 'exchanged' : 'not completed'
    if (['SOLD', 'EXCHANGED'].includes(decision) &&
      !window.confirm(`Mark “${row.BookTitle}” as ${label}? The owner will be notified and the book leaves Browse.`)) return
    setBusyId(row.ConnectionID)
    try {
      await confirmWhatsAppDeal({ token: adminToken, connectionId: row.ConnectionID, decision })
      toast.success(decision === 'NOT_COMPLETED'
        ? 'Marked as not completed. The book remains available.'
        : `Book marked as ${label}.`)
      await load()
    } catch (err) {
      toast.error(err.message || 'Could not update this connection')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="font-serif font-bold text-2xl text-charcoal">WhatsApp Connections</h1>
          <p className="text-sm text-charcoal/55">
            Every contact event recorded when a reader opens WhatsApp for a listing.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} loading={loading}>
          <RefreshCw className="w-4 h-4 mr-2" /> Refresh
        </Button>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium ${
                filter === item.id
                  ? 'bg-forest text-white'
                  : 'bg-white border border-charcoal/10 text-charcoal/65 hover:text-forest'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <label className="relative block sm:w-64">
          <Search className="w-4 h-4 text-charcoal/40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search book or person"
            className="w-full rounded-xl border border-charcoal/15 bg-white py-2 pl-9 pr-3 text-sm text-charcoal outline-none focus:border-forest"
          />
        </label>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-28 w-full" />)}
        </div>
      ) : visible.length === 0 ? (
        <Card className="p-10 text-center">
          <MessageCircle className="w-9 h-9 text-forest/35 mx-auto mb-3" />
          <p className="font-serif font-semibold text-charcoal">No connections found</p>
          <p className="text-sm text-charcoal/55 mt-1">
            Contact events appear here as soon as readers use a Connect via WhatsApp button.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {visible.map((row) => (
            <Card key={row.ConnectionID} className="p-4">
              <div className="flex flex-col sm:flex-row gap-4">
                <BookCover
                  imageURL={row.BookImage}
                  alt={row.BookTitle}
                  className="w-16 h-24 rounded-xl object-cover bg-sage shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-xs uppercase tracking-wide text-forest font-semibold">{row.ConnectionType}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[row.Status] || STATUS_STYLE.CONTACTED}`}>
                      {statusLabel(row.Status)}
                    </span>
                    <span className="text-[11px] text-charcoal/40">{row.ConnectionID}</span>
                  </div>
                  <h3 className="font-serif font-semibold text-charcoal">{row.BookTitle || '(deleted book)'}</h3>
                  <p className="text-sm text-charcoal/60 mt-1">
                    <span className="font-medium text-charcoal">{row.InterestedUserName}</span>
                    {' → '}
                    <span className="font-medium text-charcoal">{row.OwnerName}</span>
                  </p>
                  <p className="text-xs text-charcoal/45 mt-1">Contacted {formatDate(row.CreatedAt)}</p>
                  {row.CompletedAt && (
                    <p className="text-xs text-charcoal/45">Completed {formatDate(row.CompletedAt)}</p>
                  )}

                  {row.Status === 'CONTACTED' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button size="sm" loading={busyId === row.ConnectionID} disabled={!!busyId} onClick={() => decide(row, 'SOLD')}>
                        <CheckCircle2 className="w-4 h-4 mr-1.5" /> Sold
                      </Button>
                      <Button size="sm" variant="outline" disabled={!!busyId} onClick={() => decide(row, 'EXCHANGED')}>
                        <Repeat2 className="w-4 h-4 mr-1.5" /> Exchanged
                      </Button>
                      <Button size="sm" variant="ghost" disabled={!!busyId} onClick={() => decide(row, 'NOT_COMPLETED')}>
                        <XCircle className="w-4 h-4 mr-1.5" /> Not completed
                      </Button>
                    </div>
                  )}

                  {row.BookID && ['Available', 'Unavailable', 'Pending'].includes(row.BookStatus) && (
                    <Link
                      to={`/books/${row.BookID}`}
                      className="mt-3 inline-flex items-center text-xs font-medium text-forest hover:underline"
                    >
                      View listing
                    </Link>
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
