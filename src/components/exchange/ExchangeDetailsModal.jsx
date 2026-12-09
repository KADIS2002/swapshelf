import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Info,
  MapPin,
  Package,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { requestNotificationRefresh } from '../../contexts/NotificationContext'
import {
  ownerApproveExchange,
  ownerRejectExchange,
  getMyExchangeShipments,
  getMyExchangeAddress,
  confirmExchangeReceipt,
  reportExchangeProblem,
  submitInboundTracking,
} from '../../api/endpoints'
import { useToast } from '../common/Toast'
import Button from '../common/Button'
import Input from '../common/Input'
import StatusBadge from '../common/StatusBadge'
import BookCover from '../common/BookCover'
import ConditionBadge from '../common/ConditionBadge'
import ExchangeProgress from './ExchangeProgress'
import AddressForm from './AddressForm'
import {
  EXCHANGE_STATUS,
  SHIPMENT_LEG_LABELS,
  getStatusMeta,
  isTerminalStatus,
  normalizeExchangeStatus,
} from '../../constants/exchange'

const PROBLEM_TYPES = [
  'Courier delay',
  'Book damaged in transit',
  'Wrong book received',
  'Book not collected',
  'Delivery address issue',
  'Inspection concern',
  'Other problem',
]

const INBOUND_PHASES = [
  EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
  EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
  EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
  EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED,
]
const POST_ADMIN_APPROVAL_PHASES = [
  ...INBOUND_PHASES,
  EXCHANGE_STATUS.BOTH_RECEIVED_AT_CENTRE,
  EXCHANGE_STATUS.UNDER_INSPECTION,
  EXCHANGE_STATUS.INSPECTION_HOLD,
  EXCHANGE_STATUS.INSPECTION_REJECTED,
  EXCHANGE_STATUS.READY_FOR_OUTBOUND_DISPATCH,
  EXCHANGE_STATUS.OUTBOUND_PARTIALLY_DISPATCHED,
  EXCHANGE_STATUS.OUTBOUND_BOTH_DISPATCHED,
  EXCHANGE_STATUS.PARTIALLY_DELIVERED,
  EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION,
  EXCHANGE_STATUS.DISPUTED,
  EXCHANGE_STATUS.UNDER_INVESTIGATION,
  EXCHANGE_STATUS.RETURN_IN_PROGRESS,
  EXCHANGE_STATUS.RESOLVED,
  EXCHANGE_STATUS.COMPLETED,
]
const CENTRE_ADDRESS = [
  'SWAPSHELF EXCHANGE CENTRE',
  'Hilite Business Park',
  'Tower 2',
  'Calicut',
  'PIN: 123456',
].join('\n')

const statusText = (value) =>
  String(value || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .trim()

const formatDate = (value) => {
  if (!value) return '—'
  const d = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString()
}

const Section = ({ icon: Icon, title, children, hint }) => (
  <section className="border-t border-charcoal/5 pt-5 mt-5 first:border-0 first:mt-0 first:pt-0">
    <div className="flex items-start justify-between gap-3 mb-3">
      <h4 className="inline-flex items-center gap-2 font-semibold text-charcoal">
        {Icon && <Icon className="w-4 h-4 text-forest" />} {title}
      </h4>
      {hint && <p className="text-xs text-charcoal/45 text-right">{hint}</p>}
    </div>
    {children}
  </section>
)

const BookDetailsCard = ({ book, prominent = false }) => (
  <article className={`overflow-hidden rounded-2xl border bg-white ${prominent ? 'border-forest/35 shadow-soft' : 'border-charcoal/10'}`}>
    <div className={`px-4 py-2.5 text-xs font-semibold uppercase tracking-wide ${prominent ? 'bg-forest text-white' : 'bg-sage/60 text-forest'}`}>
      {book.label}
    </div>
    <div className="p-4">
      <BookCover
        imageURL={book.image}
        alt={book.title || 'Book cover'}
        className="w-full h-48 sm:h-56 object-contain rounded-xl bg-cream"
      />
      <h4 className="mt-4 font-serif font-bold text-lg text-charcoal">{book.title || 'Book details unavailable'}</h4>
      <p className="text-sm text-charcoal/65">by {book.author || 'Author unavailable'}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {book.condition && <ConditionBadge condition={book.condition} />}
        {book.price > 0 && <span className="rounded-lg bg-cream px-2.5 py-1 text-xs font-semibold text-charcoal">₹{book.price}</span>}
      </div>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
        <dt className="text-charcoal/45">Author</dt><dd className="text-charcoal/80">{book.author || '—'}</dd>
        <dt className="text-charcoal/45">Category</dt><dd className="text-charcoal/80">{book.category || '—'}</dd>
        <dt className="text-charcoal/45">Condition</dt><dd className="text-charcoal/80">{book.condition || '—'}</dd>
        <dt className="text-charcoal/45">Listing</dt><dd className="text-charcoal/80">{book.listingType || '—'}</dd>
        <dt className="text-charcoal/45">Price</dt><dd className="text-charcoal/80">{book.price > 0 ? `₹${book.price}` : 'Not applicable'}</dd>
        <dt className="text-charcoal/45">Book ID</dt><dd className="font-mono text-charcoal/80">{book.id || '—'}</dd>
      </dl>
    </div>
  </article>
)

const ShipmentRow = ({ shipment, title }) => {
  if (!shipment) {
    return (
      <p className="text-sm text-charcoal/45 bg-cream rounded-xl p-3">
        {title}: no courier has been booked yet.
      </p>
    )
  }

  return (
    <div className="rounded-2xl border border-charcoal/10 p-3.5 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-forest">
          {title}
        </p>
        <span className="text-xs px-2 py-0.5 rounded-lg bg-sage text-forest">
          {statusText(shipment.ShipmentStatus) || 'Booked'}
        </span>
      </div>
      <p className="text-sm text-charcoal mt-1.5">
        {shipment.CourierCompany || 'Courier to be confirmed'}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 mt-2 text-xs text-charcoal/60">
        {shipment.BookingReference && (
          <p>Booking ref: {shipment.BookingReference}</p>
        )}
        {shipment.TrackingNumber && (
          <p>
            Tracking no:{' '}
            {shipment.TrackingURL ? (
              <a
                href={shipment.TrackingURL}
                target="_blank"
                rel="noreferrer"
                className="text-forest inline-flex items-center gap-0.5 hover:underline"
              >
                {shipment.TrackingNumber}
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              shipment.TrackingNumber
            )}
          </p>
        )}
        {shipment.PickupDate && <p>Pickup: {formatDate(shipment.PickupDate)}</p>}
        {shipment.DispatchDate && (
          <p>Dispatched: {formatDate(shipment.DispatchDate)}</p>
        )}
        {shipment.ExpectedDeliveryDate && (
          <p>Expected: {formatDate(shipment.ExpectedDeliveryDate)}</p>
        )}
        {shipment.DeliveredAt && (
          <p className="text-forest font-medium">
            Delivered: {formatDate(shipment.DeliveredAt)}
          </p>
        )}
        {shipment.ReceivedAtCentre && (
          <p>At centre: {formatDate(shipment.ReceivedAtCentre)}</p>
        )}
      </div>
    </div>
  )
}

const ExchangeDetailsModal = ({ exchange, onClose, onUpdated }) => {
  const { userToken, user } = useAuth()
  const toast = useToast()
  const [shipments, setShipments] = useState([])
  const [address, setAddress] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [showReject, setShowReject] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [showProblem, setShowProblem] = useState(false)
  const [problem, setProblem] = useState({ reason: '', description: '' })
  const [tracking, setTracking] = useState({ courierCompany: '', trackingNumber: '', trackingUrl: '' })
  const [copyingAddress, setCopyingAddress] = useState(false)

  const status = normalizeExchangeStatus(exchange.Status)
  const meta = getStatusMeta(status)
  const isOwnerPending =
    exchange.MyRole === 'Owner' &&
    exchange.CanRespondAsOwner &&
    status === EXCHANGE_STATUS.PENDING_OWNER_APPROVAL
  const ownerAccepted =
    status === EXCHANGE_STATUS.PENDING_ADMIN_APPROVAL ||
    POST_ADMIN_APPROVAL_PHASES.includes(status)
  const adminApproved = POST_ADMIN_APPROVAL_PHASES.includes(status)
  const inboundOpen = INBOUND_PHASES.includes(status)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      if (!adminApproved) {
        setShipments([])
        setAddress(null)
        return
      }
      const tasks = await Promise.allSettled([
        getMyExchangeShipments(userToken, exchange.ExchangeID),
        getMyExchangeAddress(userToken, exchange.ExchangeID),
      ])
      if (tasks[0].status === 'fulfilled') setShipments(tasks[0].value || [])
      else console.error('[ExchangeDetails] Shipment refresh failed', { exchangeId: exchange.ExchangeID, message: tasks[0].reason?.message })
      if (tasks[1].status === 'fulfilled') setAddress(tasks[1].value || null)
      else console.error('[ExchangeDetails] Private address refresh failed', { exchangeId: exchange.ExchangeID, message: tasks[1].reason?.message })
    } finally {
      setLoading(false)
    }
  }, [userToken, exchange.ExchangeID, adminApproved])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const runAction = async (name, fn, successMessage) => {
    setBusy(name)
    try {
      await fn()
      toast.success(successMessage)
      await reload()
      if (onUpdated) await onUpdated()
      requestNotificationRefresh()
      return true
    } catch (err) {
      console.error('[ExchangeDetails] Exchange action failed', {
        action: name,
        exchangeId: exchange.ExchangeID,
        authenticatedUserId: user?.UserID,
        message: err?.message,
        code: err?.code,
      })
      toast.error(err.message || 'Action failed')
      return false
    } finally {
      setBusy('')
    }
  }

  const handleOwnerApprove = () => {
    if (
      !window.confirm(
        'Accept this exchange request? SwapShelf admin must approve it before either book is sent.',
      )
    )
      return
    runAction(
      'approve',
      () => ownerApproveExchange({ token: userToken, exchangeId: exchange.ExchangeID }),
      'Request accepted. Waiting for admin approval.',
    )
  }

  const handleOwnerReject = async () => {
    if (!window.confirm('Reject this exchange request? The requester will be notified.')) return
    const saved = await runAction(
      'reject',
      () =>
        ownerRejectExchange({
          token: userToken,
          exchangeId: exchange.ExchangeID,
          reason: rejectReason.trim(),
        }),
      'Request declined',
    )
    if (saved) setShowReject(false)
  }

  const handleCopyAddress = async () => {
    setCopyingAddress(true)
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(CENTRE_ADDRESS)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = CENTRE_ADDRESS
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        const copied = document.execCommand('copy')
        textarea.remove()
        if (!copied) throw new Error('Clipboard access is unavailable')
      }
      toast.success('SwapShelf centre address copied')
    } catch (err) {
      console.error('[ExchangeDetails] Copy centre address failed', { exchangeId: exchange.ExchangeID, message: err?.message })
      toast.error('Could not copy the address. Please select and copy it manually.')
    } finally {
      setCopyingAddress(false)
    }
  }

  const handleSubmitTracking = async (event) => {
    event.preventDefault()
    if (!inboundOpen) return
    const saved = await runAction(
      'tracking',
      () => submitInboundTracking({
        token: userToken,
        exchangeId: exchange.ExchangeID,
        courierCompany: tracking.courierCompany.trim(),
        trackingNumber: tracking.trackingNumber.trim(),
        trackingUrl: tracking.trackingUrl.trim(),
      }),
      'Inbound courier tracking saved',
    )
    if (saved) setTracking({ courierCompany: '', trackingNumber: '', trackingUrl: '' })
  }

  const handleConfirm = () => {
    if (
      !window.confirm(
        'Confirm that you received your book? Only do this after the SwapShelf courier has delivered it.',
      )
    )
      return
    runAction(
      'confirm',
      () =>
        confirmExchangeReceipt({
          token: userToken,
          exchangeId: exchange.ExchangeID,
        }),
      'Receipt confirmed',
    )
  }

  const handleReport = async (event) => {
    event.preventDefault()
    if (!problem.reason) {
      toast.error('Choose what went wrong')
      return
    }
    await runAction(
      'report',
      () =>
        reportExchangeProblem({
          token: userToken,
          exchangeId: exchange.ExchangeID,
          reason: problem.reason,
          description: problem.description.trim(),
        }),
      'Problem reported. SwapShelf admin will investigate.',
    )
    setShowProblem(false)
    setProblem({ reason: '', description: '' })
  }

  const outboundLeg =
    exchange.MyRole === 'Requester' ? 'INBOUND_A' : 'INBOUND_B'
  const inboundLeg =
    exchange.MyRole === 'Requester' ? 'OUTBOUND_A' : 'OUTBOUND_B'
  const myOut = shipments.find((s) => s.ShipmentLeg === outboundLeg)
  const myIn = shipments.find((s) => s.ShipmentLeg === inboundLeg)

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/40 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <div className="bg-white rounded-3xl shadow-card w-full max-w-3xl max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-charcoal/5 px-5 sm:px-7 py-4 flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif font-bold text-xl text-charcoal">
                Exchange #{exchange.ExchangeID}
              </h3>
              <StatusBadge status={status} />
            </div>
            <p className="text-xs text-charcoal/50 mt-1">
              {meta.description}
            </p>
          </div>
          <button
            type="button"
            onClick={() => !busy && onClose()}
            className="p-1.5 rounded-lg text-charcoal/50 hover:bg-sage hover:text-charcoal"
            aria-label="Close details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 sm:px-7 py-6">
          {!isOwnerPending && (
            <Section title="Progress" icon={Package}>
              <ExchangeProgress status={status} />
            </Section>
          )}

          <Section title="Books in this request" icon={BookOpen}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <BookDetailsCard
                prominent={exchange.MyRole === 'Owner'}
                book={{
                  label: 'Book offered by the requester',
                  title: exchange.OfferedBookTitle,
                  image: exchange.OfferedBookImage,
                  author: exchange.OfferedBookAuthor,
                  category: exchange.OfferedBookCategory,
                  condition: exchange.OfferedBookCondition,
                  listingType: exchange.OfferedBookListingType,
                  price: Number(exchange.OfferedBookPrice) || 0,
                  id: exchange.OfferedBookID,
                }}
              />
              <BookDetailsCard
                book={{
                  label: 'Book requested from the owner',
                  title: exchange.WantedBookTitle,
                  image: exchange.WantedBookImage,
                  author: exchange.WantedBookAuthor,
                  category: exchange.WantedBookCategory,
                  condition: exchange.WantedBookCondition,
                  listingType: exchange.WantedBookListingType,
                  price: Number(exchange.WantedBookPrice) || 0,
                  id: exchange.WantedBookID,
                }}
              />
            </div>
          </Section>

          <Section title="Request information" icon={Info}>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl bg-cream p-4 text-sm">
              <div><dt className="text-xs text-charcoal/45">Requester</dt><dd className="font-medium text-charcoal">{exchange.OfferedByName || exchange.RequesterName || 'SwapShelf reader'}</dd></div>
              <div><dt className="text-xs text-charcoal/45">Request date</dt><dd className="font-medium text-charcoal">{exchange.Date || '—'}</dd></div>
              <div><dt className="text-xs text-charcoal/45">Exchange ID</dt><dd className="font-mono font-medium text-charcoal">{exchange.ExchangeID}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-charcoal/45">Message from requester</dt><dd className="mt-1 whitespace-pre-wrap text-charcoal">{exchange.Message?.trim() || 'No message added.'}</dd></div>
            </dl>
          </Section>

          {status === EXCHANGE_STATUS.PENDING_ADMIN_APPROVAL && (
            <div className="mt-5 rounded-2xl border border-orange/25 bg-orange/10 p-4">
              <p className="font-semibold text-charcoal">Waiting for SwapShelf administrator approval</p>
              <p className="mt-1 text-sm text-charcoal/70">The centre address is available below, but do not send either book until an administrator approves this exchange.</p>
            </div>
          )}

          {adminApproved && (
            <div className="mt-5 rounded-2xl border border-forest/15 bg-sage/40 p-4">
              <p className="font-semibold text-charcoal">Admin approved: send your book to the centre</p>
              <p className="mt-1 text-sm text-charcoal/70">Each user sends only their own book to the official SwapShelf centre. Add your inbound courier tracking below. SwapShelf admin inspects both books; outbound delivery can only be arranged after both pass inspection.</p>
            </div>
          )}

          {ownerAccepted && (
            <Section title="Official SwapShelf exchange centre" icon={MapPin}>
              <div className="rounded-2xl border border-forest/15 bg-sage/40 p-4">
                <p className="font-serif font-bold text-lg text-forest">SWAPSHELF EXCHANGE CENTRE</p>
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-charcoal">Hilite Business Park<br />Tower 2<br />Calicut<br />PIN: 123456</p>
                <p className="mt-3 text-xs text-charcoal/55">Exchange ID: <span className="font-mono font-semibold">{exchange.ExchangeID}</span></p>
                <Button type="button" className="mt-4" variant="outline" disabled={copyingAddress} onClick={handleCopyAddress}>
                  {copyingAddress ? 'Copying…' : 'Copy Address'}
                </Button>
              </div>
            </Section>
          )}

          {adminApproved && <Section
            title="Courier tracking"
            icon={Truck}
            hint="Inbound tracking from each user; outbound dispatch by admin"
          >
            {loading ? (
              <p className="text-sm text-charcoal/45">Loading courier details…</p>
            ) : (
              <div className="space-y-2">
                <ShipmentRow
                  shipment={myOut}
                  title="Your book → SwapShelf centre"
                />
                <ShipmentRow
                  shipment={myIn}
                  title="SwapShelf centre → you"
                />
                <p className="text-[11px] text-charcoal/40">
                  Only courier tracking details are shared. Private addresses are visible only to SwapShelf administrators.
                </p>
              </div>
            )}
            {inboundOpen && (
              <form className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl bg-cream p-4" onSubmit={handleSubmitTracking}>
                <p className="sm:col-span-2 text-sm font-semibold text-charcoal">Submit your book’s inbound tracking</p>
                <Input label="Courier company" value={tracking.courierCompany} onChange={(event) => setTracking({ ...tracking, courierCompany: event.target.value })} required maxLength={80} />
                <Input label="Tracking number" value={tracking.trackingNumber} onChange={(event) => setTracking({ ...tracking, trackingNumber: event.target.value })} required maxLength={100} />
                <div className="sm:col-span-2"><Input label="Tracking URL (optional)" value={tracking.trackingUrl} onChange={(event) => setTracking({ ...tracking, trackingUrl: event.target.value })} type="url" maxLength={500} /></div>
                <Button type="submit" loading={busy === 'tracking'} disabled={!!busy} className="sm:col-span-2">Save inbound tracking</Button>
              </form>
            )}
          </Section>}

          {inboundOpen && <Section
            title="Your private address"
            icon={MapPin}
            hint="Visible only to SwapShelf admins"
          >
            {loading ? (
              <p className="text-sm text-charcoal/45">Loading address…</p>
            ) : (
              <AddressForm
                token={userToken}
                exchangeId={exchange.ExchangeID}
                initial={address}
                locked={!!exchange.AddressLocked}
                onSaved={() => {
                  reload()
                  if (onUpdated) onUpdated()
                }}
              />
            )}
          </Section>}

          {(isOwnerPending ||
            exchange.CanConfirmReceipt ||
            exchange.CanReportProblem ||
            status === EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION) && (
            <Section title="Actions" icon={ShieldCheck}>
              <div className="space-y-3">
                {isOwnerPending && (
                  <div className="rounded-2xl bg-sage/40 p-3">
                    <p className="text-sm text-charcoal mb-2">Review the requester’s offered book above. Accepting sends this request to SwapShelf admin for a second approval.</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        loading={busy === 'approve'}
                        disabled={!!busy}
                        onClick={handleOwnerApprove}
                      >
                        Accept Exchange
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!!busy}
                        onClick={() => setShowReject((v) => !v)}
                      >
                        Reject Request
                      </Button>
                    </div>
                    {showReject && (
                      <div className="mt-3">
                        <Input
                          label="Reason for declining (optional)"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="e.g. I no longer want to exchange this book"
                          maxLength={300}
                        />
                        <Button
                          size="sm"
                          variant="danger"
                          loading={busy === 'reject'}
                          disabled={!!busy}
                          onClick={handleOwnerReject}
                        >
                          Confirm Reject Request
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {exchange.CanConfirmReceipt && (
                  <div className="rounded-2xl bg-forest/10 p-3">
                    <p className="inline-flex items-center gap-1.5 text-sm font-medium text-charcoal">
                      <CheckCircle2 className="w-4 h-4 text-forest" /> Your book
                      has been delivered
                    </p>
                    <p className="text-xs text-charcoal/55 mt-1">
                      Confirm receipt. The exchange completes only after both
                      readers confirm and no problem is reported.
                    </p>
                    <Button
                      size="sm"
                      className="mt-3"
                      loading={busy === 'confirm'}
                      disabled={!!busy}
                      onClick={handleConfirm}
                    >
                      I received my book
                    </Button>
                  </div>
                )}

                {status === EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION &&
                  !exchange.CanConfirmReceipt && (
                    <p className="text-sm text-charcoal/55">
                      {exchange.MyConfirmedFlag
                        ? 'You confirmed receipt. Waiting for the other reader.'
                        : 'Waiting for the SwapShelf courier to mark the delivery.'}
                    </p>
                  )}

                {exchange.CanReportProblem && (
                  <div className="rounded-2xl border border-orange/30 p-3">
                    <p className="inline-flex items-center gap-1.5 text-sm font-medium text-charcoal">
                      <AlertTriangle className="w-4 h-4 text-orange" /> Something
                      wrong?
                    </p>
                    <p className="text-xs text-charcoal/55 mt-1">
                      Reporting a problem pauses completion until SwapShelf admin
                      investigates.
                    </p>
                    {!showProblem ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-3"
                        disabled={!!busy}
                        onClick={() => setShowProblem(true)}
                      >
                        Report a problem
                      </Button>
                    ) : (
                      <form onSubmit={handleReport} className="mt-3 space-y-2">
                        <select
                          value={problem.reason}
                          onChange={(e) =>
                            setProblem({ ...problem, reason: e.target.value })
                          }
                          className="w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-2.5 text-sm"
                          required
                        >
                          <option value="">Choose a problem type</option>
                          {PROBLEM_TYPES.map((type) => (
                            <option key={type} value={type}>
                              {type}
                            </option>
                          ))}
                        </select>
                        <textarea
                          value={problem.description}
                          onChange={(e) =>
                            setProblem({
                              ...problem,
                              description: e.target.value,
                            })
                          }
                          rows={3}
                          maxLength={1000}
                          placeholder="Describe what happened…"
                          className="w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-2.5 text-sm"
                        />
                        <div className="flex gap-2">
                          <Button
                            type="submit"
                            size="sm"
                            loading={busy === 'report'}
                            disabled={!!busy}
                          >
                            Submit report
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setShowProblem(false)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {isTerminalStatus(status) && (
                  <p className="inline-flex items-center gap-1.5 text-sm text-charcoal/55">
                    <Info className="w-4 h-4" /> This exchange is closed. No
                    further user actions are available.
                  </p>
                )}
              </div>
            </Section>
          )}

          <Section title="Confirmation status" icon={CheckCircle2}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
              <div className="rounded-xl bg-cream p-3">
                <p className="text-xs text-charcoal/45">You</p>
                <p className="font-medium text-charcoal">
                  {exchange.MyConfirmedFlag ? 'Confirmed' : 'Not confirmed'}
                </p>
              </div>
              <div className="rounded-xl bg-cream p-3">
                <p className="text-xs text-charcoal/45">Other reader</p>
                <p className="font-medium text-charcoal">
                  {(exchange.MyRole === 'Requester'
                    ? exchange.OwnerConfirmedFlag
                    : exchange.RequesterConfirmedFlag)
                    ? 'Confirmed'
                    : 'Not confirmed'}
                </p>
              </div>
              <div className="rounded-xl bg-cream p-3">
                <p className="text-xs text-charcoal/45">Completed</p>
                <p className="font-medium text-charcoal">
                  {exchange.CompletedAt ? formatDate(exchange.CompletedAt) : '—'}
                </p>
              </div>
            </div>
          </Section>

          {centre && (
            <Section title="SwapShelf exchange centre" icon={MapPin}>
              <div className="rounded-2xl bg-sage/40 p-3 text-sm text-charcoal/70 space-y-1">
                <p className="font-semibold text-charcoal">
                  {centre.name}
                </p>
                {centre.address && <p>{centre.address}</p>}
                {(centre.phone || centre.hours) && (
                  <p>
                    {[centre.phone, centre.hours].filter(Boolean).join(' • ')}
                  </p>
                )}
                {centre.contact && <p>Contact: {centre.contact}</p>}
                {!centre.configured && (
                  <p className="text-xs text-orange">
                    Centre address and phone are not configured yet.
                  </p>
                )}
              </div>
            </Section>
          )}
        </div>
      </div>
    </div>
  )
}

export default ExchangeDetailsModal
