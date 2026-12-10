import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import {
  getAllBooks,
  approveBook,
  rejectBook,
  adminDeleteBook,
} from '../../api/endpoints'
import { useToast } from '../../components/common/Toast'
import Card from '../../components/common/Card'
import Skeleton from '../../components/common/Skeleton'
import EmptyState from '../../components/common/EmptyState'
import Button from '../../components/common/Button'
import StatusBadge from '../../components/common/StatusBadge'
import BookCover from '../../components/common/BookCover'
import { Search } from 'lucide-react'
import { toList } from '../../utils/normalize'

const Toast = useToast

const STATUSES = ['All', 'Pending', 'Available', 'Unavailable', 'Rejected', 'Sold', 'Exchanged']

const AdminBooks = () => {
  const { adminToken } = useAuth()
  const [books, setBooks] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [busyId, setBusyId] = useState(null)
  const toast = Toast()

  useEffect(() => {
    loadBooks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken])

  const loadBooks = async () => {
    setLoading(true)
    try {
      const res = await getAllBooks(adminToken)
      setBooks(toList(res, ['books']))
    } catch (err) {
      toast.error(err.message || 'Failed to load books')
    } finally {
      setLoading(false)
    }
  }

  const handleAction = async (bookId, action) => {
    let reason = ''

    if (action === 'reject') {
      reason = window.prompt('Reason for rejection:') || ''
      if (!reason.trim()) return
    }

    if (action === 'delete') {
      if (
        !window.confirm(
          'Delete this book permanently? This cannot be undone.',
        )
      ) {
        return
      }
    }

    setBusyId(bookId)
    try {
      if (action === 'approve') {
        await approveBook({ token: adminToken, bookId })
        toast.success('Book approved')
        setBooks((current) =>
          current.map((book) =>
            book.BookID === bookId ? { ...book, Status: 'Available' } : book,
          ),
        )
      } else if (action === 'reject') {
        await rejectBook({ token: adminToken, bookId, reason: reason.trim() })
        toast.success('Book rejected')
        setBooks((current) =>
          current.map((book) =>
            book.BookID === bookId ? { ...book, Status: 'Rejected' } : book,
          ),
        )
      } else if (action === 'delete') {
        await adminDeleteBook({ token: adminToken, bookId })
        toast.success('Book deleted')
        setBooks((current) => current.filter((book) => book.BookID !== bookId))
      }
    } catch (err) {
      toast.error(err.message || 'Action failed')
    } finally {
      setBusyId(null)
    }
  }

  const term = search.trim().toLowerCase()
  const filtered = books.filter((book) => {
    if (statusFilter !== 'All' && book.Status !== statusFilter) return false
    if (!term) return true
    return (
      String(book.Title || '')
        .toLowerCase()
        .includes(term) ||
      String(book.Author || '')
        .toLowerCase()
        .includes(term) ||
      String(book.BookID || '')
        .toLowerCase()
        .includes(term) ||
      String(book.SellerName || '')
        .toLowerCase()
        .includes(term)
    )
  })

  if (loading) {
    return (
      <div>
        <h2 className="font-serif font-bold text-2xl text-charcoal mb-8">
          All Books
        </h2>
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="w-full h-24" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
        <div>
          <h2 className="font-serif font-bold text-2xl text-charcoal">
            All Books
          </h2>
          <p className="text-charcoal/50 text-sm">
            Review and manage every listing
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-forest"
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status === 'All' ? 'All Status' : status}
              </option>
            ))}
          </select>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-charcoal/40" />
            <input
              placeholder="Search books or sellers..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full sm:w-72 rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-2.5 pl-10 text-base focus:outline-none focus:ring-2 focus:ring-forest"
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          type="books"
          title="No books found"
          message="No listings match your search or status filter."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((book) => {
            const busy = busyId === book.BookID

            return (
              <Card key={book.BookID} className="p-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <BookCover
                      imageURL={book.ImageURL}
                      alt={book.Title}
                      className="w-14 h-20 object-cover rounded-xl bg-sage shrink-0"
                    />
                    <div>
                      <h3 className="font-semibold text-charcoal">
                        {book.Title}
                      </h3>
                      <p className="text-sm text-charcoal/60">
                        by {book.Author}
                        {book.SellerName ? ` • ${book.SellerName}` : ''}
                      </p>
                      <p className="text-xs text-charcoal/45 mt-0.5">
                        {book.BookID}
                        {book.Category ? ` • ${book.Category}` : ''}
                        {book.District ? ` • ${book.District}` : ''}
                      </p>
                      {book.Status === 'Rejected' && book.RejectionReason && (
                        <p className="text-xs text-red-700 mt-1">
                          Rejection reason: {book.RejectionReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center items-end gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-charcoal">
                        ₹{Number(book.Price) || 0}
                      </span>
                      <StatusBadge status={book.Status} />
                    </div>
                    <div className="flex gap-2">
                      {book.Status === 'Pending' && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            loading={busy}
                            disabled={busy}
                            onClick={() => handleAction(book.BookID, 'approve')}
                            className="text-forest border-forest hover:bg-forest hover:text-white"
                          >
                            Approve
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleAction(book.BookID, 'reject')}
                            className="text-charcoal border-charcoal/20 hover:bg-charcoal hover:text-white"
                          >
                            Reject
                          </Button>
                        </>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleAction(book.BookID, 'delete')}
                        className="text-charcoal border-charcoal/20 hover:bg-red-50 hover:text-red-600"
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default AdminBooks
