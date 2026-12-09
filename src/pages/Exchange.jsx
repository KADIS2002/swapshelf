import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { createConnectionRequest, getBookById, getMyBooks } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Input from '../components/common/Input'
import Button from '../components/common/Button'
import BookCover from '../components/common/BookCover'
import Skeleton from '../components/common/Skeleton'
import { RefreshCw, ArrowLeft } from 'lucide-react'
import { toList, toObject } from '../utils/normalize'

const Toast = useToast

const isExchangeableListing = (listingType) =>
  /exchange/i.test(String(listingType || ''))

const isAvailableBook = (book) =>
  String(book?.Status || 'Available').trim().toLowerCase() === 'available'

const Exchange = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, userToken } = useAuth()
  const [myBooks, setMyBooks] = useState([])
  const [wantedBook, setWantedBook] = useState(null)
  const [form, setForm] = useState({
    offeredBookId: '',
    message: '',
  })
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const toast = Toast()

  useEffect(() => {
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, userToken])

  const loadData = async () => {
    setLoading(true)

    const tasks = [
      getMyBooks(userToken)
        .then((res) => {
          const books = toList(res, ['books'])
          const eligible = books.filter(
            (book) =>
              isAvailableBook(book) &&
              isExchangeableListing(book.ListingType) &&
              String(book.BookID) !== String(id),
          )
          setMyBooks(eligible)
          console.debug('[Exchange] Eligible offered books loaded', {
            userId: user?.UserID,
            count: eligible.length,
          })
        })
        .catch((err) => {
          console.error('[Exchange] Failed to load my books', {
            message: err?.message,
            code: err?.code,
          })
          toast.error(err.message || 'Failed to load your books')
        }),
      getBookById(id, userToken)
        .then((res) => {
          const book = toObject(res)
          setWantedBook(book)
          console.debug('[Exchange] Wanted book loaded', {
            wantedBookId: book?.BookID,
            wantedSellerId: book?.SellerID,
            wantedStatus: book?.Status,
            wantedListingType: book?.ListingType,
          })
        })
        .catch((err) => {
          console.error('[Exchange] Failed to load wanted book', {
            wantedBookId: id,
            message: err?.message,
            code: err?.code,
          })
          toast.error(err.message || 'Requested book not found')
        }),
    ]

    await Promise.allSettled(tasks)
    setLoading(false)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (submitting) return

    const offeredBookId = String(form.offeredBookId || '').trim()
    const wantedBookId = String(id || '').trim()

    console.debug('[Exchange] Submit clicked', {
      action: 'createConnectionRequest',
      authenticatedUserId: user?.UserID,
      offeredBookId,
      wantedBookId,
      hasToken: !!userToken,
    })

    if (!userToken) {
      toast.error('Please log in again to request an exchange.')
      navigate('/login', { state: { from: `/exchange/${wantedBookId}` } })
      return
    }

    if (!offeredBookId) {
      toast.error('Choose one of your books to offer')
      return
    }

    if (!wantedBookId) {
      toast.error('The requested book is missing. Please go back and try again.')
      return
    }

    if (offeredBookId === wantedBookId) {
      toast.error('You cannot exchange a book with itself')
      return
    }

    if (!wantedBook?.BookID) {
      toast.error('The requested book could not be loaded.')
      return
    }

    if (!isAvailableBook(wantedBook)) {
      toast.error('This book is no longer available for exchange.')
      return
    }

    if (!isExchangeableListing(wantedBook.ListingType)) {
      toast.error('This book is not listed for exchange.')
      return
    }

    if (user?.UserID && String(wantedBook.SellerID) === String(user.UserID)) {
      toast.error('You cannot request your own book.')
      return
    }

    setSubmitting(true)
    try {
      const result = await createConnectionRequest({
        token: userToken,
        connectionType: 'BOOK_EXCHANGE',
        bookId: wantedBookId,
        offeredBookId,
        message: form.message.trim(),
      })
      console.debug('[Exchange] createExchange response', {
        success: true,
        exchangeId: result?.ExchangeID,
        status: result?.Status || result?.ExchangeStatus,
      })
      requestNotificationRefresh()
      toast.success('Exchange request sent. The owner can accept it to start a chat.')
      navigate('/connections')
    } catch (err) {
      console.error('[Exchange] createExchange failed', {
        success: false,
        offeredBookId,
        wantedBookId,
        message: err?.message,
        code: err?.code,
      })
      toast.error(err.message || 'Exchange request failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="container-page py-8">
      <div className="mb-8">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1 text-charcoal/50 hover:text-forest transition-colors text-sm font-medium"
        >
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        <h2 className="font-serif font-bold text-2xl text-charcoal mt-4">
          Request Exchange
        </h2>
        <p className="text-charcoal/50 text-sm">
          Offer one of your books to the owner. If they accept, you can arrange
          the exchange privately through chat.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-4xl mx-auto">
        <Card className="p-5">
          <h3 className="font-serif font-semibold text-lg text-charcoal mb-4">
            You want
          </h3>
          {loading ? (
            <Skeleton className="w-full h-52" />
          ) : wantedBook?.BookID ? (
            <div className="flex gap-4">
              <BookCover
                imageURL={wantedBook.ImageURL}
                alt={wantedBook.Title}
                className="w-24 h-32 object-cover rounded-xl bg-sage shrink-0"
              />
              <div>
                <h4 className="font-semibold text-charcoal">
                  {wantedBook.Title}
                </h4>
                <p className="text-sm text-charcoal/60">
                  by {wantedBook.Author}
                </p>
                <p className="text-xs text-charcoal/45 mt-2">
                  {wantedBook.Category} • {wantedBook.Condition}
                </p>
                <p className="text-xs text-charcoal/45">
                  From {wantedBook.SellerName || 'another reader'}
                </p>
                <p className="text-xs text-charcoal/45">
                  Book ID: {wantedBook.BookID}
                </p>
                {user?.UserID && wantedBook.SellerID === user.UserID && (
                  <p className="text-xs text-red-600 mt-2">
                    This is your own listing, so it cannot be requested.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-charcoal/60">
              This book could not be loaded. It may no longer be available.
            </p>
          )}
        </Card>

        <Card className="p-5">
          <h3 className="font-serif font-semibold text-lg text-charcoal mb-4">
            You offer
          </h3>

          {loading ? (
            <Skeleton className="w-full h-40" />
          ) : myBooks.length === 0 ? (
            <div>
              <p className="text-sm text-charcoal/60 mb-4">
                You need an available listing to offer in an exchange.
              </p>
              <Link
                to="/add-book"
                className="inline-flex items-center justify-center bg-forest text-white px-5 py-2.5 rounded-xl font-medium hover:bg-forest/90 transition-colors"
              >
                Add a Book
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-charcoal mb-1.5">
                  Select your book
                </label>
                <select
                  value={form.offeredBookId}
                  onChange={(event) =>
                    setForm({ ...form, offeredBookId: event.target.value })
                  }
                  className="w-full rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                  required
                >
                  <option value="">Choose a book</option>
                  {myBooks.map((book) => (
                    <option key={book.BookID} value={book.BookID}>
                      {book.Title} ({book.BookID})
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label="Message"
                placeholder="I would like to exchange books..."
                value={form.message}
                onChange={(event) =>
                  setForm({ ...form, message: event.target.value })
                }
              />

              <Button
                variant="secondary"
                type="submit"
                loading={submitting}
                disabled={
                  submitting ||
                  !wantedBook?.BookID ||
                  !isAvailableBook(wantedBook) ||
                  !isExchangeableListing(wantedBook.ListingType) ||
                  (user?.UserID && String(wantedBook.SellerID) === String(user.UserID)) ||
                  !form.offeredBookId
                }
                className="w-full"
              >
                <RefreshCw className="w-4 h-4 mr-2" /> Send Exchange Request
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  )
}

export default Exchange
