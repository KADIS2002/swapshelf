import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, RefreshCw, Check } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { getMyConnectionHistory, selectWhatsAppExchangeBook } from '../api/endpoints'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import BookCover from '../components/common/BookCover'
import { toList } from '../utils/normalize'

const Toast = useToast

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
  const [preferred, setPreferred] = useState({})
  const [selecting, setSelecting] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setError('')
      setItems(toList(await getMyConnectionHistory(userToken), ['connections']))
    } catch (err) {
      const message = err.message || 'Could not load your WhatsApp connections'
      setError(message)
      toast.error(message)
    } finally {
      setLoading(false)
    }
  }, [userToken, toast])

  useEffect(() => { refresh() }, [refresh])

  const renderCard = (item) => {
    const isOwner = item.MyRole === 'OWNER'
    const isOffer = item.ConnectionTypeValue === 'WHATSAPP_EXCHANGE_OFFER'
    const selectedBookId = item.SelectedOfferedBookID || preferred[item.ConnectionID] || ''
    const continueToWhatsApp = async () => {
      if (!selectedBookId || selecting) return
      const popup = window.open('', '_blank')
      setSelecting(item.ConnectionID)
      try {
        const result = await selectWhatsAppExchangeBook({ token: userToken, connectionId: item.ConnectionID, offeredBookId: selectedBookId })
        if (!result?.WhatsAppURL) throw new Error('The server did not return a WhatsApp link.')
        if (popup) popup.location.href = result.WhatsAppURL
        else window.location.href = result.WhatsAppURL
        await refresh()
      } catch (err) {
        if (popup) popup.close()
        toast.error(err.message || 'Could not continue to WhatsApp')
      } finally { setSelecting('') }
    }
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
                {item.ConnectionType || 'BUY'}
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[item.Status] || STATUS_STYLE.CONTACTED}`}>
                {statusLabel(item.Status)}
              </span>
            </div>
            <h3 className="font-serif font-semibold text-charcoal">{item.BookTitle || 'Book'}</h3>
            <p className="text-sm text-charcoal/60 mt-1">
              Owner: <span className="font-medium text-charcoal">{item.OwnerName || 'SwapShelf reader'}</span>
            </p>
            {isOwner && (
              <p className="text-sm text-charcoal/60 mt-0.5">
                Interested reader: <span className="font-medium text-charcoal">{item.InterestedUserName || 'SwapShelf reader'}</span>
              </p>
            )}
            <p className="text-xs text-charcoal/45 mt-2">Contacted {formatDate(item.CreatedAt)}</p>

            {isOffer && <div className="mt-4">
              <p className="mb-2 text-sm font-semibold text-charcoal">{isOwner ? 'Books offered' : 'Your offered books'}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(item.OfferedBooks || []).map((book) => {
                  const active = selectedBookId === book.BookID
                  const canChoose = isOwner && item.Status === 'CONTACTED' && !item.SelectedOfferedBookID
                  return <button key={book.BookID} type="button" disabled={!canChoose} onClick={() => setPreferred((state) => ({ ...state, [item.ConnectionID]: book.BookID }))} className={`flex items-center gap-2 rounded-xl border p-2 text-left ${active ? 'border-forest bg-sage' : 'border-charcoal/10 bg-cream/50'} ${canChoose ? 'hover:border-forest/50' : 'cursor-default'}`}>
                    <BookCover imageURL={book.ImageURL} alt={book.Title} className="h-14 w-10 rounded-md bg-sage object-cover"/>
                    <span className="min-w-0"><span className="block truncate text-xs font-semibold text-charcoal">{book.Title}</span><span className="block truncate text-[11px] text-charcoal/55">{book.Author} · {book.Condition}</span>{active && <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-forest"><Check className="h-3 w-3"/>Preferred</span>}</span>
                  </button>
                })}
              </div>
              {isOwner && item.Status === 'CONTACTED' && (item.SelectedOfferedBookID ? <Button size="sm" className="mt-3" loading={selecting === item.ConnectionID} onClick={continueToWhatsApp}>Continue to WhatsApp</Button> : <div className="mt-3 flex flex-wrap items-center gap-3"><span className="text-xs text-charcoal/55">Select one book, then continue.</span><Button size="sm" disabled={!selectedBookId} loading={selecting === item.ConnectionID} onClick={continueToWhatsApp}>Continue to WhatsApp</Button></div>)}
              {item.SelectedOfferedBook && <p className="mt-3 text-sm text-charcoal/70">Owner selected: <strong>{item.SelectedOfferedBook.Title}</strong></p>}
            </div>}

            {item.BookID && item.BookStatus && (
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

  return (
    <div className="container-page py-8 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="font-serif font-medium tracking-tight text-forest text-3xl">My WhatsApp Connections</h1>
          <p className="text-sm text-charcoal/55">
            Books you contacted or that contacted you. The conversation itself happens on WhatsApp.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={refresh} loading={loading}>
          <RefreshCw className="w-4 h-4 mr-2" /> Refresh
        </Button>
      </div>

      {loading && items.length === 0 ? (
        <div className="space-y-3">
          <div className="h-32 rounded-2xl bg-sage/60 animate-pulse" />
          <div className="h-32 rounded-2xl bg-sage/60 animate-pulse" />
        </div>
      ) : error && items.length === 0 ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-charcoal/65">{error}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={refresh}>Try again</Button>
        </Card>
      ) : items.length ? (
        <div className="space-y-3">{items.map(renderCard)}</div>
      ) : (
        <Card className="p-10 text-center">
          <MessageCircle className="w-9 h-9 text-forest/35 mx-auto mb-3" />
          <h2 className="font-serif font-semibold text-charcoal">Nothing here yet</h2>
          <p className="text-sm text-charcoal/55 mt-1">
            When you connect with an owner on WhatsApp, the contact appears here.
          </p>
          <Link to="/books" className="mt-3 inline-block text-sm font-medium text-forest hover:underline">
            Browse books
          </Link>
        </Card>
      )}
    </div>
  )
}

