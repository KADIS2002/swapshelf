import { useState, useEffect } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getBookById, startBookConversation, deleteBook } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { useToast } from '../components/common/Toast'
import BookCover from '../components/common/BookCover'
import Button from '../components/common/Button'
import Card from '../components/common/Card'
import ConditionBadge from '../components/common/ConditionBadge'
import StatusBadge from '../components/common/StatusBadge'
import { MapPin, ShoppingBag, RefreshCw, Edit, Trash2 } from 'lucide-react'
import { toObject } from '../utils/normalize'

const Toast = useToast

const chatContextKey = (connectionId) => `swapshelf:chat-context:${connectionId}`

const storeChatContext = (connectionId, context) => {
  try {
    window.sessionStorage.setItem(chatContextKey(connectionId), JSON.stringify(context))
  } catch {
    // Session storage can be unavailable in private modes; router state is
    // still passed to the chat page.
  }
}

const conversationErrorMessage = (err) => {
  const raw = String(err?.message || 'Could not open the conversation')
  if (/unknown action/i.test(raw)) {
    return 'Chat is not enabled on the server yet. The Google Apps Script backend needs to be updated and redeployed before Buy or Exchange can open a chat.'
  }
  return raw
}

const BookDetail = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { userToken, user } = useAuth()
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

  const openConversation = async (intent) => {
    setActionError('')

    if (!userToken) {
      toast.info(intent === 'BUY' ? 'Please log in to contact the seller' : 'Please log in to request an exchange')
      navigate('/login', { state: { from: location.pathname } })
      return
    }

    // Never fail silently: explain exactly which context is missing.
    if (!book?.BookID) {
      const message = 'The book is still loading. Please try again in a moment.'
      setActionError(message)
      toast.error(message)
      return
    }
    if (!book.SellerID) {
      const message = 'This listing has no owner on record, so a chat cannot be opened.'
      setActionError(message)
      toast.error(message)
      return
    }
    if (user?.UserID === book.SellerID) {
      const message = 'This is your own listing. You cannot start a chat with yourself.'
      setActionError(message)
      toast.error(message)
      return
    }
    if (action) return

    const currentUserId = user?.UserID || ''
    const ownerId = book.SellerID
    const bookId = book.BookID
    const connectionType = intent === 'BUY' ? 'SALE_ENQUIRY' : 'BOOK_EXCHANGE'

    setAction(intent)
    try {
      console.debug('[BookDetail] Opening book conversation', {
        currentUserId,
        ownerId,
        bookId,
        connectionType,
      })

      // The backend finds an existing conversation for this user + book and
      // reuses it, otherwise it creates one and returns its ConnectionID.
      // ownerId is a confirmation only: the backend reads ownership from the
      // book row, so a tampered value is rejected.
      const result = await startBookConversation({
        token: userToken,
        bookId,
        ownerId,
        connectionType,
      })

      console.debug('[BookDetail] startBookConversation response', result)

      const connectionId =
        result?.ConversationID ||
        result?.ConnectionID ||
        result?.connectionId ||
        result?.connection?.ConnectionID

      if (!connectionId) {
        throw { message: 'The server did not return a conversation ID for this book.' }
      }

      const context = {
        conversationId: connectionId,
        conversationID: connectionId,
        currentUserId: result?.CurrentUserID || currentUserId,
        ownerId: result?.OwnerID || ownerId,
        bookId: result?.BookID || bookId,
        bookTitle: result?.BookTitle || book.Title,
        bookImage: result?.BookImage || book.ImageURL || '',
        bookAuthor: result?.BookAuthor || book.Author || '',
        bookCondition: result?.BookCondition || book.Condition || '',
        bookListingType: result?.BookListingType || book.ListingType || '',
        bookStatus: result?.BookStatus || book.Status || '',
        DealID: result?.DealID || '',
        DealStatus: result?.DealStatus || '',
        OfferedBookID: result?.OfferedBookID || '',
        OfferedBookTitle: result?.OfferedBookTitle || '',
        OfferedBookImage: result?.OfferedBookImage || '',
        OfferedBookAuthor: result?.OfferedBookAuthor || '',
        OfferedBookCondition: result?.OfferedBookCondition || '',
        OfferDescription: result?.OfferDescription || '',
        ownerName: book.SellerName || '',
        connectionType: result?.ConnectionIntent || intent, // BUY | EXCHANGE
        intent: result?.ConnectionIntent || intent,
        isNewConversation: result?.IsNew === true,
      }

      storeChatContext(connectionId, context)

      requestNotificationRefresh()

      // Use the project's existing chat route: /messages/:id.
      navigate(`/messages/${connectionId}`, {
        state: context,
      })
    } catch (err) {
      const message = conversationErrorMessage(err)
      console.error('[BookDetail] Could not open book conversation', {
        currentUserId,
        ownerId,
        bookId,
        connectionType,
        message: err?.message,
        code: err?.code,
      })
      setActionError(message)
      toast.error(message)
    } finally {
      setAction(null)
    }
  }

  const openExchangeOffer = () => {
    if (!userToken) {
      toast.info('Please log in to request an exchange')
      navigate('/login', { state: { from: `${location.pathname}/exchange-offer` } })
      return
    }
    if (user?.UserID === book?.SellerID) {
      toast.error('This is your own listing. You cannot request an exchange with yourself.')
      return
    }
    navigate(`/books/${book.BookID}/exchange-offer`)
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

  return (
    <div className="container-page py-8">
      <Link
        to="/books"
        className="mb-6 inline-flex items-center gap-1 text-charcoal/50 hover:text-forest transition-colors text-sm font-medium"
      >
        ← Back to browse
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="relative h-[380px] sm:h-[500px] rounded-3xl overflow-hidden shadow-soft border border-charcoal/5">
          <BookCover
            imageURL={book.ImageURL}
            alt={book.Title}
            className="w-full h-full object-cover"
          />
          <span className="absolute top-4 left-4 bg-forest text-white text-xs font-medium px-3 py-1.5 rounded-lg shadow-sm">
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
              <span className="px-2 py-1 bg-sage text-charcoal/80 text-xs rounded border border-charcoal/10">
                {book.ListingType}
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
                className="w-full inline-flex items-center justify-center bg-charcoal text-white px-6 py-3 rounded-xl font-medium hover:bg-charcoal/90 transition-colors text-center disabled:opacity-50 disabled:pointer-events-none"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                {action === 'delete' ? 'Deleting…' : 'Delete Listing'}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {isSell && (
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  loading={action === 'BUY'}
                  disabled={!!action}
                  onClick={() => openConversation('BUY')}
                  className="w-full"
                >
                  <ShoppingBag className="w-4 h-4 mr-2" /> Request Purchase
                </Button>
              )}
              {isExchange && (
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  disabled={!!action}
                  onClick={openExchangeOffer}
                  className="w-full"
                >
                  <RefreshCw className="w-4 h-4 mr-2" /> Request Exchange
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
                  Not available for purchase or exchange
                </Button>
              )}

              {(isSell || isExchange) && (
                <p className="text-xs text-charcoal/50 text-center leading-relaxed">
                  This opens a private chat with the owner. SwapShelf connects
                  readers only — payment, delivery, and exchange arrangements
                  are made directly between you.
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
