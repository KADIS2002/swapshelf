import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getBookById, getBooks, deleteBook, recordWhatsAppConnection } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { useToast } from '../components/common/Toast'
import BookCover from '../components/common/BookCover'
import Button from '../components/common/Button'
import Card from '../components/common/Card'
import ConditionBadge from '../components/common/ConditionBadge'
import StatusBadge from '../components/common/StatusBadge'
import { BookOpen, ChevronLeft, ChevronRight, Edit, Heart, MapPin, MessageCircle, RefreshCw, Trash2 } from 'lucide-react'
import { toList } from '../utils/normalize'
import { useWishlist } from '../contexts/WishlistContext'
import BookCard from '../components/common/BookCard'

const Toast = useToast

const normCat = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '')

const extractBook = (payload) => {
  let candidate = payload
  // The API normally unwraps { success, data }, but tolerate endpoint-level
  // wrappers too. A missing/null book must remain missing, not become a book.
  for (let depth = 0; depth < 3 && candidate && typeof candidate === 'object' && !Array.isArray(candidate); depth += 1) {
    if (Object.prototype.hasOwnProperty.call(candidate, 'book')) {
      candidate = candidate.book
      continue
    }
    if (Object.prototype.hasOwnProperty.call(candidate, 'data')) {
      candidate = candidate.data
      continue
    }
    break
  }
  return candidate && typeof candidate === 'object' && !Array.isArray(candidate) && candidate.BookID
    ? candidate
    : null
}

// Related categories use only the actual SwapShelf categories (see
// src/constants/categories.js). Examples from product spec mapped to real values.
const RELATED_CATEGORIES = {
  selfhelp: ['business', 'nonfiction', 'biography', 'finance'],
  fiction: ['fantasy', 'nonfiction', 'biography'],
  nonfiction: ['selfhelp', 'biography', 'business', 'history', 'science'],
  business: ['finance', 'selfhelp', 'nonfiction'],
  science: ['nonfiction', 'history', 'business'],
  history: ['biography', 'nonfiction', 'science'],
  biography: ['history', 'nonfiction', 'selfhelp'],
  fantasy: ['fiction', 'nonfiction'],
  finance: ['business', 'selfhelp', 'nonfiction'],
}

function buildRecommendations(candidates, currentBook, viewer) {
  const currentId = String(currentBook?.BookID || '')
  const viewerId = viewer?.UserID != null ? String(viewer.UserID) : ''
  const currentCat = normCat(currentBook?.Category)
  const related = new Set(RELATED_CATEGORIES[currentCat] || [])

  const eligible = []
  const seen = new Set()
  for (const b of toList(candidates, ['books'])) {
    const id = String(b?.BookID || '')
    if (!id || id === currentId || seen.has(id)) continue
    seen.add(id)

    const status = String(b?.Status || 'Available').trim()
    if (status !== 'Available') continue

    const ownerId = String(b?.SellerID || b?.OwnerID || '')
    if (viewerId && ownerId && ownerId === viewerId) continue

    const cat = normCat(b?.Category)
    let rank = 3
    if (currentCat && cat === currentCat) rank = 1
    else if (currentCat && related.has(cat)) rank = 2
    else if (!currentCat) rank = 2

    eligible.push({ book: b, rank })
  }

  eligible.sort((a, b) => a.rank - b.rank)
  return eligible.map((x) => x.book)
}

const whatsAppErrorMessage = (err) => {
  const raw = String(err?.message || 'Could not open WhatsApp')
  if (/unknown action/i.test(raw)) {
    return 'WhatsApp connections are not enabled on the server yet. The Google Apps Script backend needs to be redeployed before this button can work.'
  }
  return raw
}

const BookDetail = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { userToken, user } = useAuth()
  const { isSaved, isPending, toggle } = useWishlist()
  const routeBook = location.state?.book
  const initialBook = routeBook && String(routeBook.BookID) === String(id) ? routeBook : null
  const [book, setBook] = useState(initialBook)
  const [loading, setLoading] = useState(!initialBook)
  const [action, setAction] = useState(null)
  const [actionError, setActionError] = useState('')
  const [error, setError] = useState('')
  const [recommendations, setRecommendations] = useState([])
  const recommendationsRef = useRef(null)
  const toast = Toast()

  useEffect(() => {
    let active = true
    const routeBook = location.state?.book
    const preview = routeBook && String(routeBook.BookID) === String(id) ? routeBook : null
    const loadBook = async () => {
      setLoading(!preview)
      setError('')
      setBook(preview)
      try {
        // Always refresh status/visibility from the backend; the route book is
        // only an instant preview and is never trusted for transaction state.
        const data = await getBookById(id, userToken, { skipCache: true })
        const found = extractBook(data)
        if (!active) return
        if (!found) {
          setBook(null)
          setError('Book not found or no longer available.')
        } else {
          setBook(found)
        }
      } catch (err) {
        if (!active) return
        if (!preview) {
          setBook(null)
          setError(err.message || 'Failed to load book')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    loadBook()
    return () => { active = false }
  }, [id, userToken, location.state])

  useEffect(() => {
    if (!book?.BookID) {
      setRecommendations([])
      return
    }
    let active = true
    const loadRecommendations = async () => {
      try {
        // Reuse existing book list endpoint; compute category-priority picks client-side.
        const result = await getBooks({
          view: 'listing',
          ...(userToken ? { token: userToken } : {}),
          limit: 24,
          sortBy: 'newest',
        })
        if (!active) return
        setRecommendations(buildRecommendations(result, book, user))
      } catch {
        if (active) setRecommendations([])
      }
    }
    loadRecommendations()
    return () => { active = false }
  }, [book?.BookID, book?.Category, book?.SellerID, userToken, user?.UserID])

  const scrollRecommendations = (direction) => {
    const track = recommendationsRef.current
    if (track) track.scrollBy({ left: direction * Math.max(260, track.clientWidth * 0.8), behavior: 'smooth' })
  }

  const handleDelete = async () => {
    if (!window.confirm('Delete this listing? This cannot be undone.')) return
    setAction('delete')
    try {
      await deleteBook(book.BookID, userToken)
      navigate('/my-books')
    } catch (err) {
      alert(err.message || 'Failed to delete')
      setAction(null)
    }
  }

  const connectViaWhatsApp = async (intent) => {
    if (!userToken) {
      navigate('/login', { state: { from: location.pathname } })
      return
    }

    setActionError('')
    setAction(intent)
    try {
      const result = await recordWhatsAppConnection({
        bookId: book.BookID,
        intent,
        token: userToken,
      })
      const url = String(result?.whatsappUrl || '').trim()
      if (!url) throw new Error('WhatsApp link was not returned by the server')

      const opened = window.open(url, '_blank', 'noopener,noreferrer')
      if (!opened) {
        window.location.assign(url)
      }
      requestNotificationRefresh()
    } catch (err) {
      setActionError(whatsAppErrorMessage(err))
    } finally {
      setAction(null)
    }
  }

  const handleWishlist = async () => {
    if (!userToken) {
      navigate('/login', { state: { from: location.pathname } })
      return
    }
    if (!book?.BookID) return
    try {
      const result = await toggle(book.BookID)
      if (result?.ok) {
        toast.success(result.saved ? 'Added to wishlist' : 'Removed from wishlist')
      } else {
        toast.error(result?.message || 'Could not update wishlist')
      }
    } catch (err) {
      toast.error(err.message || 'Could not update wishlist')
    }
  }

  const wishlistSaved = book?.BookID ? isSaved(book.BookID) : false
  const wishlistPending = book?.BookID ? isPending(book.BookID) : false

  if (loading || (book && String(book.BookID) !== String(id))) {
    return (
      <div className="container-page py-10 sm:py-12">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-2 lg:gap-14">
          <div className="animate-pulse bg-sage/70 rounded-3xl aspect-[4/5] max-h-[620px]" />
          <div className="space-y-5 py-2">
            <div className="animate-pulse bg-sage/70 rounded-lg h-4 w-28" />
            <div className="animate-pulse bg-sage/70 rounded-xl h-12 w-4/5" />
            <div className="animate-pulse bg-sage/70 rounded-lg h-5 w-40" />
            <div className="animate-pulse bg-sage/70 rounded-2xl h-44 w-full" />
            <div className="animate-pulse bg-sage/70 rounded-xl h-12 w-full" />
          </div>
        </div>
      </div>
    )
  }

  if (error || !book) {
    return (
      <div className="container-page py-16 sm:py-20">
        <div className="mx-auto max-w-lg rounded-3xl border border-line bg-surface p-8 text-center shadow-soft sm:p-10">
          <p className="eyebrow">Book details</p>
          <h1 className="mt-3 font-serif text-3xl font-medium text-charcoal">We couldn&rsquo;t load this book</h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted sm:text-base">
            {error || 'This book may have been removed or is no longer available.'}
          </p>
          <Link
            to="/books"
            className="mt-7 inline-flex items-center justify-center rounded-xl bg-forest px-6 py-3 text-sm font-semibold text-cream transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary-hover hover:shadow-soft"
          >
            Back to Browse
          </Link>
        </div>
      </div>
    )
  }

  // Keep the detail render behind a final object check, even if a future API
  // response or state update bypasses the fetch validation above.
  if (typeof book !== 'object' || Array.isArray(book)) return null

  const rawType = String(book.ListingType || '').toLowerCase()
  const isSell = rawType.includes('sell')
  const isExchange = rawType.includes('exchange')
  const offersBoth = isSell && isExchange
  const price = book.Price ?? 0
  const district = String(book.District || book.Location || '').trim()
  const isOwner = user?.UserID && String(book.SellerID) === String(user.UserID)
  const isAvailable = book.Status === 'Available'
  const hasWhatsAppNumber = String(book.SellerWhatsApp || '').trim().length > 0
  const whatsAppUnavailable = !isOwner && isSell && isAvailable && !hasWhatsAppNumber

  return (
    <div className="container-page py-8 sm:py-10">
      <Link to="/books" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-ink-muted transition-colors duration-200 hover:text-forest sm:mb-8">
        <span aria-hidden="true" className="text-base leading-none">&larr;</span>
        Back to browse
      </Link>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:items-start lg:gap-14 xl:gap-16">
        <div className="relative">
          <div className="relative overflow-hidden rounded-3xl border border-line bg-sage/40 shadow-card">
            <div className="aspect-[4/5] max-h-[680px]">
              <BookCover imageURL={book.ImageURL} placeholderImageURL={location.state?.book?.ImageURL} alt={book.Title || 'Book cover'} className="h-full w-full object-cover" priority imageWidth={1000} sizes="(max-width: 1024px) 100vw, 50vw" />
            </div>
            <span className="absolute left-4 top-4 inline-flex items-center rounded-full border border-white/50 bg-surface/95 px-3.5 py-1.5 text-[11px] font-semibold tracking-wide text-forest shadow-soft backdrop-blur-sm">
              {book.Condition || 'Condition'}
            </span>
            {!isOwner && (
              <button
                type="button"
                aria-label={wishlistSaved ? 'Remove from wishlist' : 'Add to wishlist'}
                aria-pressed={wishlistSaved}
                disabled={wishlistPending}
                onClick={handleWishlist}
                className={`absolute right-4 top-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface/95 shadow-soft backdrop-blur-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60 ${wishlistSaved ? 'text-accent' : 'text-forest'}`}
              >
                <Heart className="h-5 w-5" fill={wishlistSaved ? 'currentColor' : 'none'} strokeWidth={1.8} />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col pt-1 lg:pt-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-ink-muted">{book.Category || 'Book'}</p>
          <h1 className="mt-3 font-serif text-4xl font-medium leading-[1.08] tracking-tight text-charcoal sm:text-5xl">{book.Title || 'Untitled book'}</h1>
          <p className="mt-3 text-base text-ink-muted sm:text-lg">by {book.Author || 'Unknown author'}</p>

          <div className="mt-6 border-t border-line" />

          <div className="mt-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-serif text-4xl font-medium tracking-tight text-charcoal sm:text-[2.6rem]">{isSell ? `₹${price}` : 'Exchange only'}</p>
              <p className="mt-1 text-xs uppercase tracking-[0.16em] text-ink-muted">{isSell ? 'Listed price' : 'Available for exchange'}</p>
            </div>
            <StatusBadge status={book.Status || 'Available'} className="mt-1" />
          </div>

          <div className="mt-5 flex flex-wrap gap-2.5">
            <ConditionBadge condition={book.Condition} />
            <span className="inline-flex items-center rounded-full border border-line bg-sage/50 px-3 py-1 text-xs font-semibold tracking-wide text-forest">
              {String(book.ListingType || '').replace(/sell/gi, 'BUY').replace(/exchange/gi, 'EXCHANGE') || 'Listing'}
            </span>
          </div>

          <div className="mt-6 space-y-3 text-sm text-ink-muted">
            <div className="flex items-center gap-3">
              <MapPin className="h-4 w-4 shrink-0 text-forest" strokeWidth={1.8} />
              <span>{district || 'District not specified'}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <p><span className="font-medium text-charcoal">Seller:</span> {book.SellerName || 'Unknown'}</p>
              {book.AddedDate && <p><span className="font-medium text-charcoal">Listed:</span> {book.AddedDate}</p>}
            </div>
          </div>

          <div className="mt-8 border-t border-line pt-7">
            {isOwner ? (
              <div className="space-y-3">
                {book.Status === 'Pending' && (
                  <p className="rounded-2xl border border-accent/25 bg-accent/10 p-4 text-sm leading-relaxed text-charcoal/80">
                    This listing is awaiting admin approval. It is only visible to you until it is approved.
                  </p>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Link to={`/edit-book/${book.BookID}`} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-charcoal/20 bg-surface px-6 py-3 text-sm font-semibold text-charcoal transition-all duration-200 hover:-translate-y-0.5 hover:bg-cream hover:shadow-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                    <Edit className="h-4 w-4" /> Edit Listing
                  </Link>
                  <button onClick={handleDelete} disabled={action === 'delete'} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-charcoal px-6 py-3 text-sm font-semibold text-cream transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary-hover hover:shadow-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-50">
                    <Trash2 className="h-4 w-4" />
                    {action === 'delete' ? 'Deleting…' : 'Delete Listing'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {offersBoth && <p className="text-sm leading-relaxed text-ink-muted">This listing is available for buy and exchange. Choose how you’d like to connect.</p>}

                {whatsAppUnavailable && (
                  <p role="alert" className="rounded-2xl border border-accent/25 bg-accent/10 p-4 text-sm leading-relaxed text-charcoal/80">
                    The owner has not added a valid WhatsApp number yet, so WhatsApp cannot be opened for this listing.
                  </p>
                )}

                {(isSell || isExchange) && (
                  <div className={`grid grid-cols-1 gap-3 ${offersBoth ? 'sm:grid-cols-2' : ''}`}>
                    {isSell && (
                      <Button type="button" variant="primary" size="lg" loading={action === 'PURCHASE'} disabled={!!action || whatsAppUnavailable} onClick={() => connectViaWhatsApp('PURCHASE')} className="w-full justify-center rounded-xl border border-primary bg-primary text-white shadow-none hover:-translate-y-0.5 hover:bg-primary-hover hover:text-white hover:shadow-soft">
                        <MessageCircle className="mr-2 h-4 w-4" />
                        Buy
                      </Button>
                    )}
                    {isExchange && (
                      <Button type="button" variant="outline" size="lg" loading={action === 'EXCHANGE'} disabled={!!action} onClick={() => { if (!userToken) { navigate('/login', { state: { from: `/exchange-offer/${book.BookID}` } }); return } navigate(`/exchange-offer/${book.BookID}`) }} className="w-full justify-center rounded-xl border-primary bg-primary text-white hover:-translate-y-0.5 hover:bg-primary-hover hover:text-white hover:shadow-soft">
                        <RefreshCw className="mr-2 h-4 w-4" />
                        Exchange
                      </Button>
                    )}
                  </div>
                )}

                <Button type="button" variant="outline" size="lg" loading={wishlistPending} disabled={wishlistPending} onClick={handleWishlist} className={`w-full justify-center rounded-xl bg-surface hover:-translate-y-0.5 hover:shadow-soft ${wishlistSaved ? 'border-accent/40 text-accent hover:bg-accent/5' : 'border-charcoal/20 text-charcoal hover:bg-cream'}`}>
                  <Heart className="mr-2 h-4 w-4" fill={wishlistSaved ? 'currentColor' : 'none'} />
                  {wishlistSaved ? 'Remove from Wishlist' : 'Add to Wishlist'}
                </Button>

                {actionError && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm leading-relaxed text-red-700">{actionError}</p>}

                {!isAvailable && <Button variant="outline" size="lg" disabled className="w-full justify-center rounded-xl">This book is no longer available</Button>}
                {!isSell && !isExchange && isAvailable && <Button variant="outline" size="lg" disabled className="w-full justify-center rounded-xl">Not available for buy or exchange</Button>}

                {(isSell || isExchange) && <p className="text-center text-xs leading-relaxed text-charcoal/50">WhatsApp opens with a prefilled message. SwapShelf does not handle payment, delivery, or the exchange itself. All arrangements are made directly between you and the owner.</p>}

                <Link to={`/report?bookId=${encodeURIComponent(book.BookID || '')}`} className="block pt-1 text-center text-xs text-charcoal/40 transition-colors hover:text-red-600">Report this listing</Link>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mt-10 border-t border-line pt-10 sm:mt-12">
        <Card className="rounded-3xl border-line bg-surface p-6 shadow-soft sm:p-8">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-sage/70 text-forest">
              <BookOpen className="h-5 w-5" strokeWidth={1.7} />
            </span>
            <h2 className="font-serif text-2xl font-medium text-charcoal">About This Book</h2>
          </div>
          <div className="mt-5 max-w-3xl">
            {book.Description && String(book.Description).trim() ? (
              <p className="whitespace-pre-wrap break-words font-sans text-[15px] leading-8 text-charcoal/75 sm:text-base">{book.Description}</p>
            ) : (
              <p className="font-sans text-sm italic text-charcoal/50">No description provided.</p>
            )}
          </div>
        </Card>
      </div>

      {recommendations.length > 0 && (
        <section className="mt-14 border-t border-line pt-10 sm:mt-16" aria-labelledby="book-recommendations-heading">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="eyebrow">MORE TO DISCOVER</p>
              <h2 id="book-recommendations-heading" className="mt-2 font-serif text-3xl font-medium tracking-tight text-charcoal sm:text-4xl">
                You May Also Like
              </h2>
              <p className="mt-2 text-sm text-ink-muted sm:text-base">
                More stories and ideas worth exploring.
              </p>
            </div>
            <div className="hidden shrink-0 items-center gap-2 sm:flex">
              <button
                type="button"
                onClick={() => scrollRecommendations(-1)}
                aria-label="Scroll recommendations left"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-forest/15 bg-surface text-forest shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-forest hover:bg-forest hover:text-cream focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                onClick={() => scrollRecommendations(1)}
                aria-label="Scroll recommendations right"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-forest/15 bg-surface text-forest shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-forest hover:bg-forest hover:text-cream focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>

          <div
            ref={recommendationsRef}
            className="shelf-track flex gap-4 overflow-x-auto pb-4 scroll-smooth snap-x snap-mandatory touch-pan-x sm:gap-5"
            aria-label="Recommended books"
          >
            {recommendations.map((item) => (
              <div
                key={item.BookID}
                className="shelf-item w-[72vw] min-w-[170px] max-w-[260px] shrink-0 snap-start sm:w-[44vw] md:w-[31vw] lg:w-[calc(25%-15px)] lg:min-w-0"
              >
                <BookCard book={item} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

export default BookDetail
