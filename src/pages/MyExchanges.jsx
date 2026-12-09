import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeftRight, Plus, RefreshCw, ShieldCheck, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import {
  getMyExchanges,
  getMyBooks,
  getBooks,
  createExchange,
} from '../api/endpoints'
import { useToast } from '../components/common/Toast'
import Button from '../components/common/Button'
import Input from '../components/common/Input'
import Card from '../components/common/Card'
import Skeleton from '../components/common/Skeleton'
import EmptyState from '../components/common/EmptyState'
import ExchangeCard from '../components/exchange/ExchangeCard'
import ExchangeDetailsModal from '../components/exchange/ExchangeDetailsModal'
import { toList } from '../utils/normalize'
import { EXCHANGE_TABS, matchesTab } from '../constants/exchange'

const isExchangeableListing = (listingType) =>
  /exchange/i.test(String(listingType || ''))

const MyExchanges = () => {
  const { userToken, user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [exchanges, setExchanges] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('received')
  const [detailId, setDetailId] = useState(searchParams.get('exchange') || '')
  const [createOpen, setCreateOpen] = useState(false)
  const [myBooks, setMyBooks] = useState([])
  const [wantedBooks, setWantedBooks] = useState([])
  const [loadingBooks, setLoadingBooks] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [form, setForm] = useState({
    offeredBookId: '',
    wantedBookId: '',
    message: '',
  })
  const toast = useToast()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getMyExchanges(userToken)
      const list = toList(res, ['exchanges'])
      setExchanges(list)
      console.debug('[MyExchanges] Current backend records', {
        authenticatedUserId: user?.UserID,
        count: list.length,
        exchanges: list.map((exchange) => ({
          exchangeId: exchange.ExchangeID,
          offeredBookId: exchange.OfferedBookID,
          wantedBookId: exchange.WantedBookID,
          direction: exchange.Direction,
          status: exchange.Status || exchange.ExchangeStatus,
        })),
      })
      return list
    } catch (err) {
      console.error('[MyExchanges] getMyExchanges failed', {
        action: 'getMyExchanges',
        authenticatedUserId: user?.UserID,
        message: err?.message,
        code: err?.code,
      })
      toast.error(err.message || 'Failed to load exchanges')
      return []
    } finally {
      setLoading(false)
    }
  }, [userToken, user?.UserID])

  useEffect(() => {
    load()
  }, [load])

  // Deep links: /my-exchanges?exchange=E001&tab=sent
  useEffect(() => {
    const id = searchParams.get('exchange')
    const tabParam = searchParams.get('tab')
    if (id) setDetailId(id)
    if (tabParam && EXCHANGE_TABS.some((t) => t.id === tabParam)) {
      setTab(tabParam)
    }
  }, [searchParams])

  const detail = exchanges.find((x) => x.ExchangeID === detailId) || null

  const counts = useMemo(() => {
    const result = {}
    EXCHANGE_TABS.forEach((t) => {
      result[t.id] = exchanges.filter((x) => matchesTab(x, t.id)).length
    })
    return result
  }, [exchanges])

  const shown = useMemo(
    () => exchanges.filter((x) => matchesTab(x, tab)),
    [exchanges, tab],
  )

  const openCreate = async () => {
    if (!userToken) {
      toast.error('Please log in again to request an exchange.')
      return
    }
    setCreateOpen(true)
    setLoadingBooks(true)
    const [mine, available] = await Promise.allSettled([
      getMyBooks(userToken),
      getBooks({ listingType: 'Exchange', limit: 100 }),
    ])
    if (mine.status === 'fulfilled') {
      const list = toList(mine.value, ['books'])
      setMyBooks(
        list.filter(
          (b) =>
            b.Status === 'Available' && isExchangeableListing(b.ListingType),
        ),
      )
    } else {
      console.error('[MyExchanges] getMyBooks failed', {
        message: mine.reason?.message,
        code: mine.reason?.code,
      })
      toast.error(mine.reason?.message || 'Could not load your books')
    }
    if (available.status === 'fulfilled') {
      const list = toList(available.value, ['books'])
      setWantedBooks(
        list.filter(
          (b) =>
            b.Status === 'Available' &&
            b.SellerID !== user?.UserID &&
            isExchangeableListing(b.ListingType),
        ),
      )
    } else {
      console.error('[MyExchanges] getBooks failed', {
        message: available.reason?.message,
        code: available.reason?.code,
      })
      toast.error(available.reason?.message || 'Could not load available books')
    }
    setLoadingBooks(false)
  }

  const closeCreate = () => {
    if (submitting) return
    setCreateOpen(false)
    setForm({ offeredBookId: '', wantedBookId: '', message: '' })
  }

  const handleCreate = async (event) => {
    event.preventDefault()
    if (submitting) return

    const offeredBookId = String(form.offeredBookId || '').trim()
    const wantedBookId = String(form.wantedBookId || '').trim()

    console.debug('[MyExchanges] Submit clicked', {
      action: 'createExchange',
      authenticatedUserId: user?.UserID,
      offeredBookId,
      wantedBookId,
      hasToken: !!userToken,
    })

    if (!userToken) {
      toast.error('Please log in again to request an exchange.')
      return
    }
    if (!offeredBookId || !wantedBookId) {
      toast.error('Choose both books')
      return
    }
    if (offeredBookId === wantedBookId) {
      toast.error('Choose two different books')
      return
    }

    setSubmitting(true)
    try {
      const result = await createExchange({
        token: userToken,
        offeredBookId,
        wantedBookId,
        message: form.message.trim() || 'Would you like to exchange?',
      })
      console.debug('[MyExchanges] createExchange response', {
        success: true,
        message: result?.message,
        exchangeId: result?.ExchangeID,
        offeredBookId: result?.OfferedBookID || offeredBookId,
        wantedBookId: result?.WantedBookID || wantedBookId,
        status: result?.Status || result?.ExchangeStatus,
      })
      toast.success('Exchange request sent to the book owner')
      setCreateOpen(false)
      setForm({ offeredBookId: '', wantedBookId: '', message: '' })
      setTab('sent')
      await load()
    } catch (err) {
      console.error('[MyExchanges] createExchange failed', {
        success: false,
        offeredBookId,
        wantedBookId,
        message: err?.message,
        code: err?.code,
      })
      toast.error(err.message || 'Could not send the request')
    } finally {
      setSubmitting(false)
    }
  }

  const closeDetails = () => {
    setDetailId('')
    if (searchParams.get('exchange')) {
      const next = new URLSearchParams(searchParams)
      next.delete('exchange')
      setSearchParams(next, { replace: true })
    }
  }

  const handleDetailsUpdated = async () => {
    await load()
  }

  if (loading && exchanges.length === 0) {
    return (
      <div className="container-page py-10">
        <Skeleton className="w-64 h-9 mb-6" />
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="w-full h-40" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="container-page py-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="font-serif font-bold text-2xl text-charcoal">
            My Exchanges
          </h2>
          <p className="text-charcoal/50 text-sm">
            Requests, approvals and courier tracking in one place.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="w-4 h-4 mr-1.5" /> New Exchange
        </Button>
      </div>

      <div className="flex items-start gap-3 rounded-2xl bg-forest/5 border border-forest/10 p-4 mb-6">
        <ShieldCheck className="w-5 h-5 text-forest shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm text-charcoal/65">
          SwapShelf is the exchange centre. You never meet the other reader or
          arrange a courier. Admins book all four courier legs and neither
          reader can see the other's address. Books only become “Exchanged”
          after both readers confirm receipt.
        </p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2 mb-5 -mx-1 px-1">
        {EXCHANGE_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id)
              load()
            }}
            className={`shrink-0 px-4 py-2 rounded-xl text-sm font-medium transition-colors border ${
              tab === item.id
                ? 'bg-forest text-white border-forest'
                : 'bg-white text-charcoal/60 border-charcoal/10 hover:text-forest hover:border-forest/30'
            }`}
          >
            {item.label}
            <span
              className={`ml-2 inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[11px] ${
                tab === item.id
                  ? 'bg-white/20 text-white'
                  : counts[item.id]
                    ? 'bg-orange/25 text-charcoal'
                    : 'bg-charcoal/5 text-charcoal/40'
              }`}
            >
              {counts[item.id] || 0}
            </span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <Card className="p-2">
          <EmptyState
            type="books"
            title={`No exchanges in ${EXCHANGE_TABS.find((t) => t.id === tab)?.label || 'this list'}`}
            message={
              tab === 'received'
                ? 'When someone requests one of your books, it will appear here for approval.'
                : tab === 'sent'
                  ? 'Send an exchange request from a book page or with New Exchange.'
                  : 'Nothing to show here yet.'
            }
            action={tab === 'sent' ? openCreate : undefined}
            actionLabel="New Exchange"
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {shown.map((exchange) => (
            <ExchangeCard
              key={exchange.ExchangeID}
              exchange={exchange}
              onOpen={() => setDetailId(exchange.ExchangeID)}
            />
          ))}
        </div>
      )}

      {detailId && detail && (
        <ExchangeDetailsModal
          exchange={detail}
          onClose={closeDetails}
          onUpdated={handleDetailsUpdated}
        />
      )}

      {detailId && !detail && !loading && (
        <div className="fixed inset-0 z-[90] bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <Card className="w-full max-w-sm p-6 text-center">
            <ArrowLeftRight className="w-8 h-8 text-forest/40 mx-auto mb-3" />
            <p className="font-serif font-semibold text-charcoal">
              Exchange not found
            </p>
            <p className="text-sm text-charcoal/50 mt-1">
              It may have been removed or you are not a participant.
            </p>
            <Button className="mt-4" variant="outline" onClick={closeDetails}>
              Close
            </Button>
          </Card>
        </div>
      )}

      {createOpen && (
        <>
          <div
            className="fixed inset-0 z-[90] bg-black/40 backdrop-blur-sm"
            onClick={closeCreate}
          />
          <div className="fixed top-1/2 left-1/2 z-[100] -translate-x-1/2 -translate-y-1/2 bg-white rounded-3xl shadow-card p-5 sm:p-7 w-[calc(100%-1.5rem)] max-w-lg max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h3 className="font-serif font-bold text-xl text-charcoal">
                  New Exchange Request
                </h3>
                <p className="text-xs text-charcoal/50 mt-1">
                  The owner approves first, then SwapShelf admin. No addresses
                  are shared between readers.
                </p>
              </div>
              <button
                type="button"
                onClick={closeCreate}
                className="p-1.5 rounded-lg text-charcoal/50 hover:bg-sage"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingBooks ? (
              <div className="space-y-3">
                <Skeleton className="w-full h-14" />
                <Skeleton className="w-full h-14" />
                <Skeleton className="w-full h-24" />
              </div>
            ) : myBooks.length === 0 ? (
              <div className="text-center py-6">
                <p className="text-sm text-charcoal/60 mb-4">
                  You need an available book listing to offer.
                </p>
                <Link
                  to="/add-book"
                  onClick={closeCreate}
                  className="inline-flex items-center justify-center bg-forest text-white px-5 py-2.5 rounded-xl font-medium"
                >
                  Add a Book
                </Link>
              </div>
            ) : (
              <form onSubmit={handleCreate} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-charcoal mb-1.5">
                    Your book to offer
                  </label>
                  <select
                    value={form.offeredBookId}
                    onChange={(e) =>
                      setForm({ ...form, offeredBookId: e.target.value })
                    }
                    className="w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                    required
                  >
                    <option value="">Choose one of your books</option>
                    {myBooks.map((book) => (
                      <option key={book.BookID} value={book.BookID}>
                        {book.Title} — {book.BookID}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-charcoal mb-1.5">
                    Book you want
                  </label>
                  {wantedBooks.length === 0 ? (
                    <p className="text-sm text-charcoal/50 rounded-xl bg-cream p-3">
                      No other exchangeable books are available right now.
                    </p>
                  ) : (
                    <select
                      value={form.wantedBookId}
                      onChange={(e) =>
                        setForm({ ...form, wantedBookId: e.target.value })
                      }
                      className="w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                      required
                    >
                      <option value="">Choose a book to request</option>
                      {wantedBooks.map((book) => (
                        <option key={book.BookID} value={book.BookID}>
                          {book.Title} — {book.Author} ({book.BookID})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <Input
                  label="Message (optional)"
                  placeholder="Tell the owner why you'd like to swap…"
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  maxLength={300}
                />

                <div className="flex items-center gap-2 text-xs text-charcoal/45">
                  <RefreshCw className="w-3.5 h-3.5" />
                  Couriers and tracking are arranged only by SwapShelf admins.
                </div>

                <div className="flex gap-2">
                  <Button
                    type="submit"
                    loading={submitting}
                    disabled={
                      submitting ||
                      !form.offeredBookId ||
                      !form.wantedBookId
                    }
                    className="flex-1"
                  >
                    Send Request
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={closeCreate}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export default MyExchanges
