import { useState, useEffect } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { getBookById, createConnectionRequest, deleteBook, getMyBooks } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { useToast } from '../components/common/Toast'
import BookCover from '../components/common/BookCover'
import Button from '../components/common/Button'
import Card from '../components/common/Card'
import ConditionBadge from '../components/common/ConditionBadge'
import StatusBadge from '../components/common/StatusBadge'
import { MapPin, ShoppingBag, RefreshCw, Edit, Trash2, X } from 'lucide-react'
import { toList, toObject } from '../utils/normalize'

const Toast = useToast

const BookDetail = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { userToken, user } = useAuth()
  const [book, setBook] = useState(null)
  const [loading, setLoading] = useState(true)
  const [action, setAction] = useState(null)
  const [error, setError] = useState('')
  const [exchangeOpen, setExchangeOpen] = useState(false)
  const [offeredBooks, setOfferedBooks] = useState([])
  const [offeredBookId, setOfferedBookId] = useState('')
  const [exchangeMessage, setExchangeMessage] = useState('')
  const [loadingMyBooks, setLoadingMyBooks] = useState(false)
  const toast = Toast()

  useEffect(() => {
    loadBook()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, userToken])

  useEffect(() => {
    if (!exchangeOpen || !userToken) return undefined
    let active = true
    setLoadingMyBooks(true)
    getMyBooks(userToken).then((result) => {
      if (!active) return
      const eligible = toList(result, ['books']).filter((item) =>
        item.Status === 'Available' && !item.ReservedExchangeID && /exchange/i.test(String(item.ListingType || '')) && item.BookID !== id,
      )
      setOfferedBooks(eligible)
    }).catch((err) => {
      if (active) toast.error(err.message || 'Could not load your eligible books')
    }).finally(() => { if (active) setLoadingMyBooks(false) })
    return () => { active = false }
  }, [exchangeOpen, userToken, id])

  const loadBook = async () => {
    setLoading(true)
    setError('')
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

  const handleSaleEnquiry = async () => {
    if (!userToken) {
      toast.info('Please log in to contact the seller')
      navigate('/login', { state: { from: location.pathname } })
      return
    }

    setAction('sale')
    try {
      await createConnectionRequest({ token: userToken, connectionType: 'SALE_ENQUIRY', bookId: id })
      requestNotificationRefresh()
      toast.success('Enquiry sent. The seller can accept it to start a chat.')
      navigate('/connections?tab=sent')
    } catch (err) {
      toast.error(err.message || 'Could not contact the seller')
    } finally {
      setAction(null)
    }
  }

  const handleExchange = () => {
    if (!userToken) {
      toast.info('Please log in to request an exchange')
      navigate('/login', { state: { from: location.pathname } })
      return
    }
    setExchangeOpen(true)
  }

  const submitExchangeRequest = async (event) => {
    event.preventDefault()
    if (!offeredBookId || action === 'exchange') return
    setAction('exchange')
    try {
      await createConnectionRequest({
        token: userToken,
        bookId: id,
        connectionType: 'BOOK_EXCHANGE',
        offeredBookId,
        message: exchangeMessage.trim(),
      })
      requestNotificationRefresh()
      toast.success('Exchange request sent. Its status will appear in My Connections.')
      setExchangeOpen(false)
      navigate('/connections?tab=sent')
    } catch (err) {
      toast.error(err.message || 'Could not send exchange request')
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
                  variant="primary"
                  size="lg"
                  loading={action === 'sale'}
                  disabled={action === 'sale'}
                  onClick={handleSaleEnquiry}
                  className="w-full"
                >
                  <ShoppingBag className="w-4 h-4 mr-2" /> CONTACT SELLER
                </Button>
              )}
              {isExchange && (
                <>
                  <Button
                    variant="secondary"
                    size="lg"
                    onClick={handleExchange}
                    className="w-full"
                  >
                    <RefreshCw className="w-4 h-4 mr-2" /> REQUEST EXCHANGE
                  </Button>
                  <p className="text-xs text-charcoal/50 text-center leading-relaxed">
                    If the owner accepts, you can arrange the exchange in private chat.
                  </p>
                </>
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

      {exchangeOpen && (
        <div className="fixed inset-0 z-[80] bg-charcoal/55 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setExchangeOpen(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="exchange-modal-title" className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl bg-white shadow-card">
            <div className="sticky top-0 z-10 flex items-center justify-between bg-white/95 border-b border-charcoal/10 p-5">
              <div><h2 id="exchange-modal-title" className="font-serif font-bold text-xl text-charcoal">Request exchange</h2><p className="text-sm text-charcoal/55">Choose a book you own to offer.</p></div>
              <button type="button" onClick={() => setExchangeOpen(false)} aria-label="Close exchange request" className="p-2 rounded-xl hover:bg-cream"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-5 sm:p-6 space-y-5">
              <div className="flex gap-4 rounded-2xl bg-cream p-4">
                <BookCover imageURL={book.ImageURL} alt={book.Title} className="w-20 h-28 rounded-xl object-cover bg-sage shrink-0" />
                <div><p className="text-xs uppercase tracking-wide text-forest font-semibold">Requested book</p><h3 className="font-serif font-semibold text-charcoal mt-1">{book.Title}</h3><p className="text-sm text-charcoal/60">by {book.Author}</p><p className="text-xs text-charcoal/50 mt-1">{book.Condition} · {book.Category}</p></div>
              </div>
              {loadingMyBooks ? <div className="space-y-3"><Skeleton className="h-20 w-full" /><Skeleton className="h-20 w-full" /></div> : offeredBooks.length === 0 ? (
                <div className="rounded-2xl border border-charcoal/10 p-5 text-center"><p className="font-medium text-charcoal">No eligible books to offer</p><p className="text-sm text-charcoal/55 mt-1">Add an available book listed for Exchange or Sell &amp; Exchange first.</p><Link to="/add-book" onClick={() => setExchangeOpen(false)} className="inline-block mt-3 text-sm font-medium text-forest hover:underline">Add a book</Link></div>
              ) : (
                <form onSubmit={submitExchangeRequest} className="space-y-4">
                  <fieldset className="space-y-2"><legend className="text-sm font-semibold text-charcoal mb-2">Select your offer</legend>
                    {offeredBooks.map((item) => <label key={item.BookID} className={`flex items-center gap-3 p-3 rounded-2xl border cursor-pointer transition-colors ${offeredBookId === item.BookID ? 'border-forest bg-sage/35' : 'border-charcoal/10 hover:border-forest/40'}`}><input type="radio" name="offeredBook" value={item.BookID} checked={offeredBookId === item.BookID} onChange={(event) => setOfferedBookId(event.target.value)} className="accent-forest" /><BookCover imageURL={item.ImageURL} alt={item.Title} className="w-12 h-16 rounded-lg object-cover bg-sage" /><span className="min-w-0"><span className="block font-medium text-sm text-charcoal truncate">{item.Title}</span><span className="block text-xs text-charcoal/55">{item.Author} · {item.Condition}</span></span></label>)}
                  </fieldset>
                  <label className="block text-sm font-medium text-charcoal">Optional message<textarea value={exchangeMessage} onChange={(event) => setExchangeMessage(event.target.value)} maxLength={3000} rows={3} placeholder="Add a note for the book owner" className="mt-1.5 w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-forest" /></label>
                  <Button type="submit" loading={action === 'exchange'} disabled={!offeredBookId || action === 'exchange'} className="w-full">Send exchange request</Button>
                </form>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default BookDetail
