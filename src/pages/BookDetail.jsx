import { useState, useEffect } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getBookById, deleteBook, recordWhatsAppConnection } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { useToast } from '../components/common/Toast'
import BookCover from '../components/common/BookCover'
import Button from '../components/common/Button'
import Card from '../components/common/Card'
import ConditionBadge from '../components/common/ConditionBadge'
import StatusBadge from '../components/common/StatusBadge'
import { MapPin, RefreshCw, Edit, Trash2, MessageCircle, Heart } from 'lucide-react'
import { toObject } from '../utils/normalize'
import { useWishlist } from '../contexts/WishlistContext'

const Toast = useToast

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
  const [book, setBook] = useState(null)
  const [loading, setLoading] = useState(true)
  const [action, setAction] = useState(null)
  const [actionError, setActionError] = useState('')
  const [error, setError] = useState('')
  const toast = Toast()

  useEffect(() => {
    loadBook()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, userToken])

  const loadBook = async () => {
    setLoading(true)
    setError('')
    setActionError('')
    try {
      const res = await getBookById(id, userToken)
      setBook(toObject(res))
    } catch (err) {
      setError(err.message || 'Book not found')
      toast.error(err.message || 'Book not found')
    } finally {
      setLoading(false)
    }
  }

  const connectViaWhatsApp = async (connectionType) => {
    setActionError('')

    if (!userToken) {
      toast.info('Please log in to connect with the owner on WhatsApp')
      navigate('/login', { state: { from: location.pathname } })
      return
    }
    if (!book?.BookID) {
      const message = 'The book is still loading. Please try again in a moment.'
      setActionError(message)
      toast.error(message)
      return
    }
    if (!book.SellerID) {
      const message = 'This listing has no owner on record, so WhatsApp cannot be opened.'
      setActionError(message)
      toast.error(message)
      return
    }
    if (user?.UserID === book.SellerID) {
      const message = 'This is your own listing. You cannot connect to yourself.'
      setActionError(message)
      toast.error(message)
      return
    }
    if (action) return
    if (book.OwnerWhatsAppAvailable === false) {
      const message = 'The owner has not added a valid WhatsApp number yet. Please try another book or check back later.'
      setActionError(message)
      toast.error(message)
      return
    }

    // Open the tab while we still have the click gesture; mobile browsers block
    // window.open after an awaited network call.
    const popup = typeof window !== 'undefined' ? window.open('', '_blank') : null
    if (popup) {
      try {
        popup.document.title = 'Opening WhatsApp…'
        popup.document.body.innerHTML = '<p style="font-family:sans-serif;padding:24px;color:#2A1F18">Opening WhatsApp…</p>'
      } catch {
        // The about:blank document may be inaccessible in some browsers.
      }
    }

    setAction(connectionType)
    try {
      const result = await recordWhatsAppConnection({
        token: userToken,
        bookId: book.BookID,
        connectionType,
      })
      const url = result?.WhatsAppURL
      if (!url) throw { message: 'The server did not return a WhatsApp link. Please try again.' }

      requestNotificationRefresh()
      toast.success(result?.IsDuplicate ? 'Opening WhatsApp…' : 'WhatsApp connection recorded')

      if (popup) popup.location.href = url
      else window.location.href = url
    } catch (err) {
      if (popup) {
        try { popup.close() } catch { /* ignore */ }
      }
      const message = whatsAppErrorMessage(err)
      setActionError(message)
      toast.error(message)
    } finally {
      setAction(null)
    }
  }

  const handleDelete = async () => {
    if (!window.confirm('Are you sure you want to delete this listing?')) return

    setAction('delete')
    try {
      await deleteBook({ token: userToken, bookId: id })
      toast.success('Book deleted')
      navigate('/my-books')
    } catch (err) {
      toast.error(err.message || 'Delete failed')
    } finally {
      setAction(null)
    }
  }

  const handleWishlist = async () => {
    if (!userToken) {
      navigate('/login', { state: { from: location.pathname } })
      return
    }
    if (book?.BookID) await toggle(book)
  }

  if (loading) {
    return (
      <div className="container-page py-12">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="animate-pulse bg-sage rounded-3xl h-[500px]" />
          <div className="space-y-4">
            <div className="animate-pulse bg-sage rounded-xl h-8 w-1/3" />
            <div className="animate-pulse bg-sage rounded-xl h-12 w-3/4" />
            <div className="animate-pulse bg-sage rounded-2xl h-40 w-full" />
          </div>
        </div>
      </div>
    )
  }

  if (error || !book || !book.BookID) {
    return (
      <div className="container-page py-12">
        <div className="text-center py-20">
          <h3 className="font-serif font-semibold text-charcoal text-lg">
            {error || 'Book not found'}
          </h3>
          <Link
            to="/books"
            className="mt-4 inline-block text-forest hover:underline"
          >
            Back to browse
          </Link>
        </div>
      </div>
    )
  }

  const price = Number(book.Price) || 0
  const listingType = String(book.ListingType || '').toLowerCase()
  const isAvailable = !book.Status || book.Status === 'Available'
  const isSell = listingType.includes('sell') && isAvailable
  const isExchange = listingType.includes('exchange') && isAvailable
  const isOwner = !!user && user.UserID === book.SellerID
  const district = book.SellerDistrict || book.District
  const offersBoth = isSell && isExchange
  const whatsAppUnavailable = book.OwnerWhatsAppAvailable === false
  const wishlistSaved = isSaved(book.BookID)
  const wishlistPending = isPending(book.BookID)

  return (
    <div className="container-page py-8">
      <Link
        to="/books"
        className="mb-6 inline-flex items-center gap-1 text-charcoal/50 hover:text-forest transition-colors text-sm font-medium"
      >
        ← Back to browse
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="relative h-[380px] sm:h-[500px] rounded-3xl overflow-hidden shadow-soft border border-line">
          <BookCover
            imageURL={book.ImageURL}
            alt={book.Title}
            className="w-full h-full object-cover"
          />
          <span className="absolute top-4 left-4 bg-forest text-cream text-xs font-medium px-3 py-1.5 rounded-lg shadow-sm">
            {book.Condition}
          </span>
        </div>

        <div className="space-y-6">
          <div>
            <span className="text-forest font-medium text-sm uppercase tracking-wider">
              {book.Category}
            </span>
            <h1 className="font-serif font-bold text-3xl text-charcoal mb-2">
              {book.Title}
            </h1>
            <p className="text-charcoal/60 font-sans">by {book.Author}</p>
          </div>

          <Card className="p-5">
            <div className="flex justify-between items-baseline mb-2">
              <span className="font-serif font-bold text-2xl text-charcoal">
                {isSell ? `₹${price}` : 'Exchange only'}
              </span>
              <StatusBadge status={book.Status || 'Available'} />
            </div>
            <div className="flex flex-wrap gap-2 mb-4">
              <ConditionBadge condition={book.Condition} />
              <span className="px-2 py-1 bg-sage text-charcoal/80 text-xs rounded border border-line">
                {String(book.ListingType || '').replace(/sell/gi, 'BUY').replace(/exchange/gi, 'EXCHANGE')}
              </span>
            </div>
            <div className="flex items-center gap-3 text-sm text-charcoal/60 font-sans">
              <MapPin className="w-4 h-4" />
              <span>{district || 'District not specified'}</span>
            </div>
          </Card>

          <div className="space-y-3">
            <p className="text-sm text-charcoal/60 font-sans">
              <span className="font-medium text-charcoal">Seller:</span>{' '}
              {book.SellerName || 'Unknown'}
            </p>
            {district && (
              <p className="text-sm text-charcoal/60 font-sans">
                <span className="font-medium text-charcoal">Location:</span>{' '}
                {district}
              </p>
            )}
            {book.AddedDate && (
              <p className="text-sm text-charcoal/60 font-sans">
                <span className="font-medium text-charcoal">Listed:</span>{' '}
                {book.AddedDate}
              </p>
            )}
          </div>

          <Card className="p-5">
            <h2 className="font-serif font-semibold text-lg text-charcoal mb-2">About This Book</h2>
            {book.Description && String(book.Description).trim() ? (
              <p className="text-sm text-charcoal/70 font-sans leading-relaxed whitespace-pre-wrap break-words">
                {book.Description}
              </p>
            ) : (
              <p className="text-sm text-charcoal/50 font-sans italic">No description provided.</p>
            )}
          </Card>

          {isOwner ? (
            <div className="space-y-3">
              {book.Status === 'Pending' && (
                <p className="text-sm text-charcoal/60 bg-orange/10 border border-orange/30 rounded-xl p-3">
                  This listing is awaiting admin approval. It is only visible to
                  you until it is approved.
                </p>
              )}
              <Link
                to={`/edit-book/${book.BookID}`}
                className="w-full inline-flex items-center justify-center bg-white border border-charcoal/20 text-charcoal px-6 py-3 rounded-xl font-medium hover:bg-charcoal/5 transition-colors text-center"
              >
                <Edit className="w-4 h-4 mr-2" /> Edit Listing
              </Link>
              <button
                onClick={handleDelete}
                disabled={action === 'delete'}
                className="w-full inline-flex items-center justify-center bg-charcoal text-cream px-6 py-3 rounded-xl font-medium hover:bg-charcoal/90 transition-colors text-center disabled:opacity-50 disabled:pointer-events-none"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                {action === 'delete' ? 'Deleting…' : 'Delete Listing'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {offersBoth && (
                <p className="text-sm text-charcoal/60 font-sans">
                  This listing is available for BUY and EXCHANGE. Choose how you want to connect:
                </p>
              )}

              {whatsAppUnavailable && (
                <p
                  role="alert"
                  className="text-sm text-orange/90 bg-orange/10 border border-orange/30 rounded-xl p-3"
                >
                  The owner has not added a valid WhatsApp number yet, so WhatsApp cannot be opened for this listing.
                </p>
              )}

              {isSell && (
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  loading={action === 'PURCHASE'}
                  disabled={!!action || whatsAppUnavailable}
                  onClick={() => connectViaWhatsApp('PURCHASE')}
                  className="w-full"
                >
                  <MessageCircle className="w-4 h-4 mr-2" />
                  BUY
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                size="lg"
                loading={wishlistPending}
                disabled={wishlistPending}
                onClick={handleWishlist}
                className="w-full"
              >
                <Heart className="w-4 h-4 mr-2" fill={wishlistSaved ? 'currentColor' : 'none'} />
                {wishlistSaved ? 'Remove from Wishlist' : 'Add to Wishlist'}
              </Button>

              {isExchange && (
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  loading={action === 'EXCHANGE'}
                  disabled={!!action}
                  onClick={() => {
                    if (!userToken) {
                      navigate('/login', { state: { from: `/exchange-offer/${book.BookID}` } })
                      return
                    }
                    navigate(`/exchange-offer/${book.BookID}`)
                  }}
                  className="w-full"
                >
                  <RefreshCw className="w-4 h-4 mr-2" />
                  EXCHANGE
                </Button>
              )}

              {actionError && (
                <p
                  role="alert"
                  className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3"
                >
                  {actionError}
                </p>
              )}

              {!isAvailable && (
                <Button variant="outline" size="lg" disabled className="w-full">
                  This book is no longer available
                </Button>
              )}
              {!isSell && !isExchange && isAvailable && (
                <Button variant="outline" size="lg" disabled className="w-full">
                  Not available for BUY or EXCHANGE
                </Button>
              )}

              {(isSell || isExchange) && (
                <p className="text-xs text-charcoal/50 text-center leading-relaxed">
                  WhatsApp opens with a prefilled message. SwapShelf does not handle payment,
                  delivery, or the exchange itself. All arrangements are made directly between you
                  and the owner.
                </p>
              )}

              <Link
                to={`/report?bookId=${encodeURIComponent(book.BookID)}`}
                className="block text-center text-xs text-charcoal/40 hover:text-red-600 transition-colors"
              >
                Report this listing
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default BookDetail
