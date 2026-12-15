import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import {
  getMyBooks,
  updateBook,
  updateReservedDealStatus,
  deleteBook,
  getOwnerContactFollowUps,
  confirmWhatsAppDeal,
} from '../api/endpoints'
import { useToast } from '../components/common/Toast'
import BookCover from '../components/common/BookCover'
import Skeleton from '../components/common/Skeleton'
import EmptyState from '../components/common/EmptyState'
import StatusBadge from '../components/common/StatusBadge'
import Button from '../components/common/Button'
import { Bell, CheckCircle2, MessageCircle, Repeat2, XCircle } from 'lucide-react'
import { toList } from '../utils/normalize'
import { useNotifications } from '../contexts/NotificationContext'

const Toast = useToast

const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

const reservedAgeDays = (value) => {
  if (!value) return null
  const date = new Date(String(value).replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return null
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000))
}

const supportsListingType = (listingType, action) =>
  String(listingType || '').toLowerCase().includes(action === 'SOLD' ? 'sell' : 'exchange')

const MyBooks = () => {
  const navigate = useNavigate()
  const { userToken } = useAuth()
  const { notifications, markRead } = useNotifications()
  const [books, setBooks] = useState([])
  const [followUps, setFollowUps] = useState([])
  const [loading, setLoading] = useState(true)
  const [deletingId, setDeletingId] = useState(null)
  const [statusUpdatingId, setStatusUpdatingId] = useState(null)
  const toast = Toast()
  const exchangeUpdates = notifications.filter((item) => String(item.ReminderType || '').startsWith('EXCHANGE_'))

  useEffect(() => {
    let active = true
    const run = async () => {
      setLoading(true)
      try {
        const [res, followUpRes] = await Promise.all([
          getMyBooks(userToken),
          getOwnerContactFollowUps(userToken).catch(() => null),
        ])
        if (!active) return
        setBooks(toList(res, ['books']))
        setFollowUps(followUpRes ? toList(followUpRes, ['followUps']) : [])
      } catch (err) {
        if (active) toast.error(err.message || 'Failed to load your books')
      } finally {
        if (active) setLoading(false)
      }
    }
    run()
    return () => { active = false }
  }, [userToken])

  const loadMyBooks = async () => {
    setLoading(true)
    try {
      const [res, followUpRes] = await Promise.all([
        getMyBooks(userToken),
        getOwnerContactFollowUps(userToken).catch(() => null),
      ])
      setBooks(toList(res, ['books']))
      setFollowUps(followUpRes ? toList(followUpRes, ['followUps']) : [])
    } catch (err) {
      toast.error(err.message || 'Failed to load your books')
    } finally {
      setLoading(false)
    }
  }

  const handleContactDecision = async (contact, decision) => {
    const label = decision === 'SOLD' ? 'sold' : decision === 'EXCHANGED' ? 'exchanged' : 'not completed'
    if (['SOLD', 'EXCHANGED'].includes(decision)) {
      const confirmed = window.confirm(
        `Mark “${contact.BookTitle}” as ${label}? It will be removed from Browse and kept in My Listings.`,
      )
      if (!confirmed) return
    }
    setStatusUpdatingId(contact.ConnectionID)
    try {
      await confirmWhatsAppDeal({
        token: userToken,
        connectionId: contact.ConnectionID,
        decision,
      })
      toast.success(
        decision === 'NOT_COMPLETED'
          ? 'Marked as not completed. The book remains available in Browse.'
          : `Book marked as ${label}.`,
      )
      await loadMyBooks()
    } catch (err) {
      toast.error(err.message || 'Could not update the book status')
    } finally {
      setStatusUpdatingId(null)
    }
  }

  const handleDelete = async (bookId) => {
    if (!window.confirm('Are you sure you want to delete this listing?')) return

    setDeletingId(bookId)
    try {
      await deleteBook({ token: userToken, bookId })
      toast.success('Book deleted')
      setBooks((current) => current.filter((b) => b.BookID !== bookId))
    } catch (err) {
      toast.error(err.message || 'Delete failed')
    } finally {
      setDeletingId(null)
    }
  }

  const handleReservationUpdate = async (book, decision) => {
    const actionLabel = decision === 'SOLD' ? 'sold' : decision === 'EXCHANGED' ? 'exchanged' : decision === 'NEGOTIATING' ? 'still negotiating' : 'available again'
    if (['SOLD', 'EXCHANGED'].includes(decision) && !window.confirm(`Mark “${book.Title}” as ${actionLabel}? This removes it from the active marketplace and records the completion date.`)) return
    setStatusUpdatingId(book.BookID)
    try {
      const result = await updateReservedDealStatus({ token: userToken, bookId: book.BookID, decision })
      await loadMyBooks()
      const data = result?.data || result
      if (book.DealType === 'EXCHANGE' && decision === 'RELEASE' && data?.BothBooksReleased) toast.success('Both books are available again and the exchange is closed.')
      else if (book.DealType === 'EXCHANGE' && decision === 'RELEASE') toast.success('Your book is available. It will return to Browse when the other owner marks their book available.')
      else toast.success(decision === 'NEGOTIATING' ? 'Follow-up date recorded' : `Listing updated: ${actionLabel}`)
    } catch (err) {
      toast.error(err.message || 'Could not update availability')
    } finally {
      setStatusUpdatingId(null)
    }
  }

  const handleToggleStatus = async (book) => {
    const nextStatus = book.Status === 'Available' ? 'Unavailable' : 'Available'
    setStatusUpdatingId(book.BookID)
    try {
      await updateBook({ token: userToken, bookId: book.BookID, status: nextStatus })
      setBooks((current) => current.map((item) => item.BookID === book.BookID ? { ...item, Status: nextStatus } : item))
      toast.success(nextStatus === 'Unavailable' ? 'Book marked unavailable' : 'Book marked available')
    } catch (err) {
      toast.error(err.message || 'Could not update availability')
    } finally {
      setStatusUpdatingId(null)
    }
  }

  if (loading) {
    return (
      <div className="container-page py-12">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 lg:gap-6">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="w-full h-[420px]" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="container-page py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h2 className="font-serif font-medium tracking-tight text-forest text-3xl">My Listings</h2>
          <p className="text-charcoal/50 text-sm">Manage every book you have uploaded and update reserved deals.</p>
        </div>
        <Link to="/add-book" className="bg-forest text-cream px-6 py-3 rounded-xl font-medium flex items-center gap-2 hover:bg-forest/90 transition-colors">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Add Book
        </Link>
      </div>

      {exchangeUpdates.length > 0 && (
        <section className="mb-8" aria-label="Exchange notifications">
          <div className="mb-3 flex items-center gap-2">
            <Bell className="h-5 w-5 text-forest" />
            <h3 className="font-serif text-lg font-semibold text-charcoal">Exchange updates</h3>
            {exchangeUpdates.some((item) => !item.IsRead) && <span className="rounded-full bg-forest/10 px-2 py-0.5 text-xs font-medium text-forest">New</span>}
          </div>
          <div className="space-y-3">
            {exchangeUpdates.map((item) => (
              <div key={item.NotificationID} className={`rounded-2xl border border-line bg-white p-4 ${item.IsRead ? 'opacity-80' : ''}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-semibold text-charcoal">{item.Title}</p>
                    <p className="mt-1 text-sm leading-6 text-charcoal/65">{item.Message}</p>
                    <p className="mt-2 text-xs text-charcoal/45">{formatDate(item.CreatedAt)}</p>
                  </div>
                  {!item.IsRead && <Button size="sm" variant="outline" onClick={() => markRead(item.NotificationID)}>Mark as read</Button>}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {followUps.length > 0 && (
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <MessageCircle className="w-5 h-5 text-forest" />
            <h3 className="font-serif font-semibold text-lg text-charcoal">WhatsApp deal follow-ups</h3>
          </div>
          <p className="text-sm text-charcoal/55 mb-4">
            Someone contacted you about these books through WhatsApp. Confirm whether the deal completed so Browse stays accurate.
          </p>
          <div className="space-y-3">
            {followUps.map((contact) => (
              <div key={contact.ConnectionID} className="bg-white rounded-2xl border border-line p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                <BookCover imageURL={contact.BookImage} className="w-16 h-20 rounded-xl object-cover shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-charcoal">{contact.BookTitle}</p>
                  <p className="text-sm text-charcoal/60">
                    {contact.InterestedUserName} is interested in a {String(contact.ConnectionType || '').toLowerCase()}.
                  </p>
                  <p className="text-xs text-charcoal/45 mt-1">
                    Contacted {formatDate(contact.CreatedAt) || 'recently'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button
                    size="sm"
                    loading={statusUpdatingId === contact.ConnectionID}
                    disabled={!!statusUpdatingId}
                    onClick={() => handleContactDecision(contact, 'SOLD')}
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5" /> Sold
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!statusUpdatingId}
                    onClick={() => handleContactDecision(contact, 'EXCHANGED')}
                  >
                    <Repeat2 className="w-4 h-4 mr-1.5" /> Exchanged
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!!statusUpdatingId}
                    onClick={() => handleContactDecision(contact, 'NOT_COMPLETED')}
                  >
                    <XCircle className="w-4 h-4 mr-1.5" /> Not completed
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {books.length === 0 ? (
        <EmptyState
          type="books"
          title="You haven't listed any books yet"
          message="Add your first book to start selling or exchanging."
          action={() => navigate('/add-book')}
          actionLabel="Add Your First Book"
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 lg:gap-6">
          {books.map((book) => {
            const listingBusy = deletingId === book.BookID || statusUpdatingId === book.BookID
            return (
            <div key={book.BookID} className="overflow-hidden rounded-[18px] border border-line bg-white shadow-soft transition duration-300 hover:-translate-y-0.5 hover:shadow-card">
              <BookCover imageURL={book.ImageURL} className="aspect-[3/4] max-h-[380px] w-full object-cover" />
              <div className="p-4">
                <div className="flex justify-between items-start mb-2">
                  <h3 className="font-semibold text-charcoal text-lg leading-tight">{book.Title}</h3>
                  <StatusBadge status={book.ReservationDisplayStatus || book.Status} />
                </div>
                <p className="text-charcoal/60 text-sm mb-3">by {book.Author}</p>
                {book.ReservationDisplayStatus === 'Waiting for Other User' && <div className="mb-3 rounded-xl border border-orange/30 bg-orange/10 p-3 text-xs text-charcoal/75">You marked your book Available. It stays out of Browse until the other owner also marks their book Available.</div>}
                {book.Status === 'Reserved' && book.DealType === 'EXCHANGE' && book.OtherBookReleased && !book.ThisBookReleased && <div className="mb-3 rounded-xl border border-orange/30 bg-orange/10 p-3 text-xs text-charcoal/75">The other owner marked their book Available. This book remains Reserved until you mark yours Available.</div>}
                {book.Status === 'Reserved' && (() => {
                  const ageDays = reservedAgeDays(book.ReservationDate)
                  return <div className="mb-3 space-y-2">
                    <p className="text-xs text-charcoal/60">Reserved {book.ReservationDate ? `since ${new Date(String(book.ReservationDate).replace(' ', 'T')).toLocaleString()}` : 'date unavailable'}{ageDays !== null ? ` · ${ageDays} day${ageDays === 1 ? '' : 's'}` : ''}</p>
                    {ageDays !== null && ageDays >= 7 ? <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-semibold text-red-800">Urgent: this book has been reserved for {ageDays} days. Update the deal status now.</div>
                      : ageDays !== null && ageDays >= 5 ? <div role="status" className="rounded-xl border border-orange/40 bg-orange/15 p-3 text-sm font-medium text-charcoal">Status update needed: this book has been reserved for {ageDays} days.</div> : null}
                  </div>
                })()}
                {book.CompletedDate && <p className="mb-3 text-xs text-charcoal/55">Completed: {new Date(String(book.CompletedDate).replace(' ', 'T')).toLocaleString()}</p>}
                {book.Status === 'Reserved' && <div className="mb-3 rounded-xl bg-cream p-3">
                  <p className="text-xs font-medium text-charcoal mb-2">Reserved deal</p>
                  {book.DealType === 'EXCHANGE' && <p className="text-xs text-charcoal/60 mb-2">This exchange stays active until both owners make their own books available again.</p>}
                  {book.DealType === 'EXCHANGE' ? <Button size="sm" variant="outline" disabled={statusUpdatingId === book.BookID} onClick={() => handleReservationUpdate(book, 'RELEASE')}>Mark My Book as Available</Button> : book.DealType === 'BUY' ? <Button size="sm" variant="outline" disabled={statusUpdatingId === book.BookID} onClick={() => handleReservationUpdate(book, 'RELEASE')}>Mark as Available</Button> : <div className="flex flex-wrap gap-2">
                    {supportsListingType(book.ListingType, 'SOLD') && <Button size="sm" disabled={statusUpdatingId === book.BookID} onClick={() => handleReservationUpdate(book, 'SOLD')}>Mark as Sold</Button>}
                    {supportsListingType(book.ListingType, 'EXCHANGED') && <Button size="sm" variant="outline" disabled={statusUpdatingId === book.BookID} onClick={() => handleReservationUpdate(book, 'EXCHANGED')}>Mark as Exchanged</Button>}
                    <Button size="sm" variant="outline" disabled={statusUpdatingId === book.BookID} onClick={() => handleReservationUpdate(book, 'NEGOTIATING')}>Still Negotiating</Button>
                    <Button size="sm" variant="outline" disabled={statusUpdatingId === book.BookID} onClick={() => handleReservationUpdate(book, 'RELEASE')}>Make Available Again</Button>
                  </div>}
                  {book.FollowUpDate && <p className="text-[11px] text-charcoal/45 mt-2">Last follow-up update: {new Date(String(book.FollowUpDate).replace(' ', 'T')).toLocaleString()}</p>}
                </div>}
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-forest font-semibold">
                    {String(book.ListingType || '')
                      .toLowerCase()
                      .includes('sell')
                      ? `₹${Number(book.Price) || 0}`
                      : 'For exchange'}
                  </span>
                  <span className="text-xs text-charcoal/50">
                    {String(book.ListingType || '').replace(/sell/gi, 'BUY').replace(/exchange/gi, 'EXCHANGE')}
                  </span>
                </div>
                <div className={`grid ${book.Status === 'Reserved' || book.WaitingForOtherUser ? 'grid-cols-1' : ['Sold', 'Exchanged'].includes(book.Status) ? 'grid-cols-2' : 'grid-cols-3'} gap-2`}>
                  <Link
                    to={`/books/${book.BookID}`}
                    className="bg-white border border-charcoal/20 text-charcoal text-xs py-2 rounded-xl font-medium hover:bg-charcoal/5 transition-colors text-center"
                  >
                    View
                  </Link>
                  {book.Status !== 'Reserved' && !book.WaitingForOtherUser && <Link
                    to={`/edit-book/${book.BookID}`}
                    className="bg-white border border-charcoal/20 text-charcoal text-xs py-2 rounded-xl font-medium hover:bg-charcoal/5 transition-colors text-center"
                  >
                    Edit
                  </Link>}
                  {!['Sold', 'Exchanged', 'Reserved'].includes(book.Status) && !book.WaitingForOtherUser && <button
                    onClick={() => handleDelete(book.BookID)}
                    disabled={deletingId === book.BookID}
                    className="bg-charcoal text-cream text-xs py-2 rounded-xl font-medium hover:bg-charcoal/90 transition-colors text-center disabled:opacity-50 disabled:pointer-events-none"
                  >
                    {deletingId === book.BookID ? 'Deleting…' : 'Delete'}
                  </button>}
                </div>
                {['Available', 'Unavailable'].includes(book.Status) && !book.WaitingForOtherUser && <button
                  onClick={() => handleToggleStatus(book)}
                  disabled={statusUpdatingId === book.BookID}
                  className="mt-2 w-full bg-sage/60 text-charcoal text-xs py-2 rounded-xl font-medium hover:bg-sage transition-colors text-center disabled:opacity-50 disabled:pointer-events-none"
                >
                  {statusUpdatingId === book.BookID ? 'Updating…' : book.Status === 'Available' ? 'Mark as Unavailable' : 'Mark as Available'}
                </button>}
              </div>
            </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default MyBooks

