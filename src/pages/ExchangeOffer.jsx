import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { getBookById, getMyBooks, startBookConversation } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { toList, toObject } from '../utils/normalize'
import { useToast } from '../components/common/Toast'
import BookCover from '../components/common/BookCover'
import Button from '../components/common/Button'
import Card from '../components/common/Card'

const Toast = useToast

export default function ExchangeOffer() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, userToken } = useAuth()
  const toast = Toast()
  const [requestedBook, setRequestedBook] = useState(null)
  const [offeredBooks, setOfferedBooks] = useState([])
  const [offeredBookId, setOfferedBookId] = useState('')
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    Promise.all([getBookById(id, userToken), getMyBooks(userToken)])
      .then(([bookResult, myBooksResult]) => {
        if (cancelled) return
        const book = toObject(bookResult)
        if (book.SellerID === user?.UserID) throw new Error('You cannot exchange a book with yourself.')
        if (book.Status !== 'Available' || !String(book.ListingType || '').toLowerCase().includes('exchange')) {
          throw new Error('This book is not currently available for exchange.')
        }
        setRequestedBook(book)
        const available = toList(myBooksResult, ['books']).filter((item) =>
          item.Status === 'Available' && item.BookID !== book.BookID &&
          String(item.ListingType || '').toLowerCase().includes('exchange') && !item.ReservedExchangeID,
        )
        setOfferedBooks(available)
        setOfferedBookId(available[0]?.BookID || '')
      })
      .catch((err) => { if (!cancelled) setError(err.message || 'Could not prepare your exchange offer') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [id, userToken, user?.UserID])

  const selectedBook = offeredBooks.find((book) => book.BookID === offeredBookId)

  const submitOffer = async (event) => {
    event.preventDefault()
    if (!requestedBook || !selectedBook || !description.trim() || submitting) return
    setSubmitting(true)
    setError('')
    try {
      const result = await startBookConversation({
        token: userToken,
        bookId: requestedBook.BookID,
        ownerId: requestedBook.SellerID,
        connectionType: 'BOOK_EXCHANGE',
        offeredBookId: selectedBook.BookID,
        offerDescription: description.trim(),
      })
      const conversationId = result?.ConversationID || result?.ConnectionID
      if (!conversationId) throw new Error('The server did not return a conversation ID.')
      const context = {
        connectionId: conversationId,
        conversationId,
        currentUserId: user?.UserID || '',
        ownerId: requestedBook.SellerID,
        bookId: requestedBook.BookID,
        bookTitle: requestedBook.Title,
        bookImage: requestedBook.ImageURL || '',
        bookAuthor: requestedBook.Author || '',
        bookCondition: requestedBook.Condition || '',
        bookListingType: requestedBook.ListingType || '',
        bookStatus: requestedBook.Status || '',
        DealID: result?.DealID || '',
        DealStatus: result?.DealStatus || '',
        OfferedBookID: result?.OfferedBookID || selectedBook.BookID,
        OfferedBookTitle: result?.OfferedBookTitle || selectedBook.Title,
        OfferedBookImage: result?.OfferedBookImage || selectedBook.ImageURL || '',
        OfferedBookAuthor: result?.OfferedBookAuthor || selectedBook.Author || '',
        OfferedBookCondition: result?.OfferedBookCondition || selectedBook.Condition || '',
        OfferDescription: result?.OfferDescription || description.trim(),
        connectionType: 'EXCHANGE',
        intent: 'EXCHANGE',
      }
      try { window.sessionStorage.setItem(`swapshelf:chat-context:${conversationId}`, JSON.stringify(context)) } catch { /* Router state still carries chat context. */ }
      requestNotificationRefresh()
      navigate(`/messages/${conversationId}`, { state: context })
    } catch (err) {
      setError(err.message || 'Could not submit your exchange offer')
      toast.error(err.message || 'Could not submit your exchange offer')
    } finally { setSubmitting(false) }
  }

  return <div className="container-page py-8 max-w-3xl">
    <Link to={`/books/${id}`} className="inline-flex items-center gap-2 text-sm text-charcoal/55 hover:text-forest mb-5"><ArrowLeft className="w-4 h-4" /> Back to listing</Link>
    <Card className="p-5 sm:p-8">
      <div className="flex items-center gap-3 mb-6"><span className="rounded-xl bg-orange/15 p-3 text-forest"><RefreshCw className="w-5 h-5" /></span><div><h1 className="font-serif font-bold text-2xl text-charcoal">Make an exchange offer</h1><p className="text-sm text-charcoal/55">Choose an available book from your listings to offer.</p></div></div>
      {loading ? <div className="h-32 rounded-2xl bg-sage/50 animate-pulse" /> : error && !requestedBook ? <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}<Link to={`/books/${id}`} className="block mt-3 text-forest hover:underline">Return to the listing</Link></div> : <>
        {requestedBook && <div className="flex gap-3 rounded-2xl border border-charcoal/10 p-3 mb-5"><BookCover imageURL={requestedBook.ImageURL} alt={requestedBook.Title} className="w-16 h-22 rounded-lg object-cover bg-sage" /><div className="min-w-0"><p className="text-[10px] uppercase tracking-wide text-charcoal/45">Requesting</p><p className="font-medium text-charcoal truncate">{requestedBook.Title}</p><p className="text-xs text-charcoal/55">by {requestedBook.Author} · {requestedBook.Condition}</p></div></div>}
        <form onSubmit={submitOffer} className="space-y-5">
          <label className="block text-sm font-medium text-charcoal">Your book to offer
            <select value={offeredBookId} onChange={(event) => setOfferedBookId(event.target.value)} required className="mt-1 w-full rounded-xl border border-charcoal/15 bg-white px-3 py-3 text-sm">
              <option value="" disabled>Select an available exchange listing</option>
              {offeredBooks.map((book) => <option key={book.BookID} value={book.BookID}>{book.Title} — {book.Author} ({book.Condition})</option>)}
            </select>
          </label>
          {selectedBook && <div className="flex gap-3 rounded-2xl border border-forest/20 bg-forest/5 p-3"><BookCover imageURL={selectedBook.ImageURL} alt={selectedBook.Title} className="w-16 h-22 rounded-lg object-cover bg-sage" /><div className="min-w-0"><p className="text-[10px] uppercase tracking-wide text-forest">Offering</p><p className="font-medium text-charcoal truncate">{selectedBook.Title}</p><p className="text-xs text-charcoal/55">by {selectedBook.Author} · {selectedBook.Condition}</p><p className="text-[11px] text-charcoal/45 mt-1">This book will be reserved if the owner accepts.</p></div></div>}
          <label className="block text-sm font-medium text-charcoal">Additional description
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} required maxLength={1000} rows={4} placeholder="Add details about your offer or the exchange." className="mt-1 w-full resize-y rounded-xl border border-charcoal/15 bg-white px-3 py-3 text-sm font-normal focus:outline-none focus:ring-2 focus:ring-forest" />
          </label>
          {offeredBooks.length === 0 && <p className="rounded-xl bg-orange/10 border border-orange/25 p-3 text-sm text-charcoal/70">You need an approved, available listing marked for exchange before you can make an offer.</p>}
          {error && requestedBook && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <Button type="submit" size="lg" disabled={!selectedBook || !description.trim() || submitting} loading={submitting} className="w-full">Submit Offer and Open Chat</Button>
        </form>
      </>}
    </Card>
  </div>
}
