import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, ChevronRight } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { getBookById, getMyBooks, submitWhatsAppExchangeOffer } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { useToast } from '../components/common/Toast'
import { toList, toObject } from '../utils/normalize'
import BookCover from '../components/common/BookCover'
import Button from '../components/common/Button'
import Card from '../components/common/Card'

const ExchangeOffer = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const { userToken, user } = useAuth()
  const toast = useToast()
  const [requested, setRequested] = useState(null)
  const [books, setBooks] = useState([])
  const [selected, setSelected] = useState([])
  const [step, setStep] = useState('select')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const submissionLock = useRef(false)

  useEffect(() => {
    Promise.all([getBookById(id, userToken), getMyBooks(userToken)])
      .then(([requestedResult, ownBooks]) => {
        setRequested(toObject(requestedResult))
        setBooks(toList(ownBooks, ['books']).filter((book) =>
          String(book.SellerID) === String(user?.UserID) && book.Status === 'Available' && !book.ReservedExchangeID && String(book.ListingType || '').toLowerCase().includes('exchange') && String(book.BookID) !== String(id),
        ))
      })
      .catch((err) => toast.error(err.message || 'Could not load books for your offer'))
      .finally(() => setLoading(false))
  }, [id, userToken, user?.UserID])

  const chosen = useMemo(() => selected.map((bookId) => books.find((book) => String(book.BookID) === String(bookId))).filter(Boolean), [selected, books])
  const toggle = (bookId) => setSelected((current) => current.includes(bookId)
    ? current.filter((item) => item !== bookId)
    : current.length >= 3 ? current : [...current, bookId])

  const sendOffer = async () => {
    if (submissionLock.current || sending) return
    if (selected.length < 1 || selected.length > 3 || chosen.length !== selected.length) {
      toast.error('Select between 1 and 3 available books before sending your offer.')
      return
    }
    submissionLock.current = true
    setSending(true)
    // Reserve the click gesture synchronously. If the browser blocks a new
    // tab, successful submission falls back to navigating this tab to wa.me.
    let whatsappTab = null
    try { whatsappTab = window.open('about:blank', '_blank') } catch { /* Use the same-tab fallback after saving. */ }
    try {
      let result
      try {
        result = await submitWhatsAppExchangeOffer({ token: userToken, bookId: id, offeredBookIds: selected })
      } catch (err) {
        if (whatsappTab && !whatsappTab.closed) whatsappTab.close()
        toast.error(err.message || 'Could not send your exchange offer')
        return
      }
      if (!result?.WhatsAppURL) {
        if (whatsappTab && !whatsappTab.closed) whatsappTab.close()
        toast.error('The server did not return a WhatsApp link. Your offer may be recorded; check Connections before trying again.')
        return
      }
      requestNotificationRefresh()
      try {
        if (whatsappTab && !whatsappTab.closed) {
          whatsappTab.location.replace(result.WhatsAppURL)
          toast.success('Your exchange offer was sent. WhatsApp is opening in a new tab.')
          navigate('/connections')
        } else {
          toast.success('Your exchange offer was sent. Opening WhatsApp here.')
          window.location.assign(result.WhatsAppURL)
        }
      } catch {
        if (whatsappTab && !whatsappTab.closed) whatsappTab.close()
        try {
          window.location.assign(result.WhatsAppURL)
        } catch {
          toast.error('Your offer was saved, but this browser could not open WhatsApp. You can continue from your Connections page.')
          navigate('/connections')
        }
      }
    } finally {
      submissionLock.current = false
      setSending(false)
    }
  }

  if (loading) return <div className="container-page py-12 text-center text-charcoal/60">Loading your books…</div>
  if (!requested) return <div className="container-page py-12"><Card className="p-8 text-center">Book unavailable. <Link className="text-forest underline" to="/books">Browse books</Link></Card></div>

  return <main className="container-page max-w-5xl py-8">
    <Link to={`/books/${id}`} className="inline-flex items-center gap-2 text-sm text-charcoal/60 hover:text-forest"><ArrowLeft className="h-4 w-4"/> Back to book</Link>
    <header className="my-6">
      <h1 className="font-serif text-3xl font-bold text-charcoal">Offer Your Books for Exchange</h1>
      <p className="mt-2 text-charcoal/60">Select up to 3 books from your listings that you would like to offer in exchange.</p>
    </header>
    {step === 'select' ? <>
      <div className="mb-4 flex items-center justify-between text-sm"><span className="font-medium text-charcoal">{selected.length} of 3 selected <span className="text-charcoal/50">(choose at least 1)</span></span><span className="text-charcoal/50">{books.length} eligible {books.length === 1 ? 'book' : 'books'}</span></div>
      {books.length ? <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {books.map((book) => { const active = selected.includes(book.BookID); return <button key={book.BookID} type="button" onClick={() => toggle(book.BookID)} disabled={!active && selected.length >= 3} aria-pressed={active} className={`rounded-2xl border p-3 text-left transition ${active ? 'border-forest bg-sage ring-2 ring-forest/20' : 'border-charcoal/10 bg-white hover:border-forest/40 disabled:opacity-50'}`}>
          <div className="relative"><BookCover imageURL={book.ImageURL} alt={book.Title} className="h-48 w-full rounded-xl bg-sage object-cover"/>{active && <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-forest text-white"><Check className="h-4 w-4"/></span>}</div>
          <h2 className="mt-3 font-serif font-semibold text-charcoal">{book.Title}</h2><p className="text-sm text-charcoal/60">by {book.Author}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-cream px-2.5 py-1 text-charcoal/70">{book.Condition}</span><span className="rounded-full bg-sage px-2.5 py-1 text-charcoal/70">{book.ListingType}</span></div>
          <span className={`mt-3 inline-flex text-sm font-medium ${active ? 'text-forest' : 'text-charcoal/60'}`}>{active ? 'Selected · Deselect' : 'Select this book'}</span>
        </button>})}
      </div> : <Card className="p-8 text-center text-charcoal/60">You have no approved, available books to offer.</Card>}
      <div className="mt-6 flex justify-end"><Button disabled={!selected.length || !chosen.length} onClick={() => setStep('summary')}>Continue <ChevronRight className="ml-2 h-4 w-4"/></Button></div>
    </> : <>
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5"><p className="mb-3 text-xs font-semibold uppercase tracking-wide text-forest">Requested book</p><div className="flex gap-3"><BookCover imageURL={requested.ImageURL} alt={requested.Title} className="h-28 w-20 rounded-lg bg-sage object-cover"/><div><h2 className="font-serif text-lg font-semibold text-charcoal">{requested.Title}</h2><p className="text-sm text-charcoal/60">by {requested.Author}</p><p className="mt-2 text-sm text-charcoal/60">Owner: {requested.SellerName || 'SwapShelf reader'}</p></div></div></Card>
        <Card className="p-5"><p className="mb-3 text-xs font-semibold uppercase tracking-wide text-forest">Your offer ({chosen.length})</p><div className="space-y-3">{chosen.map((book) => <div key={book.BookID} className="flex items-center gap-3"><BookCover imageURL={book.ImageURL} alt={book.Title} className="h-16 w-12 rounded-lg bg-sage object-cover"/><div><p className="font-medium text-charcoal">{book.Title}</p><p className="text-sm text-charcoal/60">{book.Author} · {book.Condition}</p></div></div>)}</div></Card>
      </div>
      <div className="mt-6 flex flex-col-reverse justify-between gap-3 sm:flex-row"><Button variant="outline" disabled={sending} onClick={() => setStep('select')}>Back and change selection</Button><Button loading={sending} disabled={sending || selected.length < 1 || selected.length > 3 || chosen.length !== selected.length} onClick={sendOffer}>Send exchange offer</Button></div>
    </>}
  </main>
}

export default ExchangeOffer
