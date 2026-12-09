import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  MapPin,
  Package,
  RefreshCw,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import {
  getAllExchanges,
  getAdminExchangeDetails,
  approveExchange,
  rejectExchange,
  adminRecordInboundReceipt,
  adminRecordInspection,
  adminCreateShipment,
  adminUpdateShipment,
  adminUpdateShipmentStatus,
  adminRecordOutboundDispatch,
  adminResolveExchangeDispute,
  adminCancelExchange,
} from '../../api/endpoints'
import { useToast } from '../../components/common/Toast'
import Card from '../../components/common/Card'
import Skeleton from '../../components/common/Skeleton'
import EmptyState from '../../components/common/EmptyState'
import Button from '../../components/common/Button'
import Input from '../../components/common/Input'
import StatusBadge from '../../components/common/StatusBadge'
import { toList } from '../../utils/normalize'
import {
  DISPUTE_RESOLUTIONS,
  EXCHANGE_STATUS,
  INSPECTION_RESULTS,
  SHIPMENT_LEG_LABELS,
  SHIPMENT_STATUSES,
  getStatusMeta,
  isTerminalStatus,
  normalizeExchangeStatus,
} from '../../constants/exchange'

const STATUSES = [
  'All',
  EXCHANGE_STATUS.PENDING_OWNER_APPROVAL,
  EXCHANGE_STATUS.PENDING_ADMIN_APPROVAL,
  EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
  EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
  EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
  EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED,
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
  EXCHANGE_STATUS.REJECTED_BY_OWNER,
  EXCHANGE_STATUS.REJECTED_BY_ADMIN,
  EXCHANGE_STATUS.CANCELLED,
]

const statusText = (s) =>
  String(s || '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')

const TextArea = ({ label, className = '', ...props }) => (
  <label className="block">
    {label && (
      <span className="block text-sm font-medium text-charcoal mb-1.5">
        {label}
      </span>
    )}
    <textarea
      className={`block w-full rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-3 text-sm font-sans focus:outline-none focus:ring-2 focus:ring-forest ${className}`}
      {...props}
    />
  </label>
)

const DetailCard = ({ title, icon: Icon, children }) => (
  <div className="rounded-2xl border border-charcoal/10 bg-white p-4">
    <p className="inline-flex items-center gap-2 font-semibold text-charcoal mb-3">
      {Icon && <Icon className="w-4 h-4 text-forest" />} {title}
    </p>
    {children}
  </div>
)

const ShipmentForm = ({ onSubmit, initial, busy, canDispatch }) => {
  const [form, setForm] = useState({
    shipmentLeg: initial?.ShipmentLeg || 'INBOUND_A',
    courierCompany: initial?.CourierCompany || '',
    bookingReference: initial?.BookingReference || '',
    trackingNumber: initial?.TrackingNumber || '',
    trackingURL: initial?.TrackingURL || '',
    expectedDeliveryDate: initial?.ExpectedDeliveryDate || '',
    adminNotes: initial?.AdminNotes || '',
  })

  useEffect(() => {
    if (initial) {
      setForm((f) => ({
        ...f,
        shipmentLeg: initial.ShipmentLeg || f.shipmentLeg,
        courierCompany: initial.CourierCompany || '',
        bookingReference: initial.BookingReference || '',
        trackingNumber: initial.TrackingNumber || '',
        trackingURL: initial.TrackingURL || '',
        expectedDeliveryDate: initial.ExpectedDeliveryDate || '',
        adminNotes: initial.AdminNotes || '',
      }))
    }
  }, [initial])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit(form)
      }}
      className="space-y-3"
    >
      {!initial && (
        <label className="block">
          <span className="block text-sm font-medium text-charcoal mb-1.5">
            Shipment leg
          </span>
          <select
            value={form.shipmentLeg}
            onChange={set('shipmentLeg')}
            className="w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-2.5 text-sm"
          >
            {Object.entries(SHIPMENT_LEG_LABELS).map(([value, label]) => (
              <option key={value} value={value} disabled={!canDispatch && value.startsWith('OUTBOUND')}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input label="Courier company" value={form.courierCompany} onChange={set('courierCompany')} />
        <Input label="Booking reference" value={form.bookingReference} onChange={set('bookingReference')} />
        <Input label="Tracking number" value={form.trackingNumber} onChange={set('trackingNumber')} />
        <Input label="Tracking URL" value={form.trackingURL} onChange={set('trackingURL')} placeholder="https://..." />
        <Input label="Expected delivery" value={form.expectedDeliveryDate} onChange={set('expectedDeliveryDate')} placeholder="YYYY-MM-DD" />
      </div>
      <TextArea label="Admin notes" value={form.adminNotes} onChange={set('adminNotes')} rows={2} />
      <Button type="submit" size="sm" loading={busy} disabled={busy}>
        {initial ? 'Update shipment' : 'Create shipment'}
      </Button>
    </form>
  )
}

const AdminExchanges = () => {
  const { adminToken } = useAuth()
  const toast = useToast()
  const [exchanges, setExchanges] = useState([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedId, setSelectedId] = useState('')
  const [details, setDetails] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [busy, setBusy] = useState('')
  const [rejectReason, setRejectReason] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [inspection, setInspection] = useState({
    bookId: '',
    result: 'INSPECTION_PASSED',
    conditionReceived: '',
    notes: '',
    imageUrl: '',
  })
  const [disputeAction, setDisputeAction] = useState({
    disputeId: '',
    resolution: 'UNDER_INVESTIGATION',
    adminNotes: '',
  })
  const [editShipment, setEditShipment] = useState(null)

  const loadExchanges = useCallback(async () => {
    setLoading(true)
    try {
      const res = await getAllExchanges(adminToken)
      setExchanges(toList(res, ['exchanges']))
    } catch (err) {
      toast.error(err.message || 'Failed to load exchanges')
    } finally {
      setLoading(false)
    }
  }, [adminToken])

  const loadDetails = useCallback(
    async (id) => {
      if (!id) {
        setDetails(null)
        return
      }
      setDetailsLoading(true)
      try {
        const res = await getAdminExchangeDetails(adminToken, id)
        setDetails(res)
        const ex = res?.exchange
        if (ex) {
          setInspection((c) => ({
            ...c,
            bookId: c.bookId || ex.OfferedBookID || c.bookId,
          }))
          const openDispute = (res.disputes || []).find(
            (d) => d.Status === 'OPEN' || d.Status === 'UNDER_INVESTIGATION',
          )
          if (openDispute) {
            setDisputeAction((c) => ({ ...c, disputeId: openDispute.DisputeID }))
          }
        }
      } catch (err) {
        toast.error(err.message || 'Failed to load exchange details')
      } finally {
        setDetailsLoading(false)
      }
    },
    [adminToken],
  )

  useEffect(() => {
    loadExchanges()
  }, [loadExchanges])

  useEffect(() => {
    if (selectedId) loadDetails(selectedId)
  }, [selectedId, loadDetails])

  const filtered = useMemo(() => {
    if (statusFilter === 'All') return exchanges
    return exchanges.filter((e) => normalizeExchangeStatus(e.Status) === statusFilter)
  }, [exchanges, statusFilter])

  const run = async (name, fn, success, refreshId = selectedId) => {
    setBusy(name)
    try {
      await fn()
      toast.success(success)
      await loadExchanges()
      if (refreshId) await loadDetails(refreshId)
    } catch (err) {
      toast.error(err.message || 'Action failed')
    } finally {
      setBusy('')
    }
  }

  const exchange = details?.exchange
  const exchangeStatus = exchange ? normalizeExchangeStatus(exchange.Status) : ''
  const shipments = details?.shipments || []
  const inspections = details?.inspections || []
  const addresses = details?.addresses || []
  const disputes = details?.disputes || []
  const audit = details?.audit || []
  const bothInspectedPassed = (() => {
    if (!exchange) return false
    const byBook = {}
    inspections.forEach((i) => {
      byBook[i.BookID] = i.InspectionResult
    })
    return (
      byBook[exchange.OfferedBookID] === 'INSPECTION_PASSED' &&
      byBook[exchange.WantedBookID] === 'INSPECTION_PASSED'
    )
  })()

  const handleApprove = () => {
    if (!exchange) return
    if (!window.confirm('Approve this exchange? Books stay reserved and courier coordination begins.')) return
    run('approve', () => approveExchange({ token: adminToken, exchangeId: exchange.ExchangeID }), 'Exchange approved')
  }

  const handleReject = () => {
    if (!exchange) return
    if (!rejectReason.trim()) return toast.error('Add a rejection reason')
    if (!window.confirm('Reject this exchange and release both reserved books?')) return
    run(
      'reject',
      () => rejectExchange({ token: adminToken, exchangeId: exchange.ExchangeID, reason: rejectReason.trim() }),
      'Exchange rejected and books released',
    )
  }

  const handleInboundReceipt = (bookId) => {
    if (!exchange) return
    run(
      `receipt-${bookId}`,
      () => adminRecordInboundReceipt({ token: adminToken, exchangeId: exchange.ExchangeID, bookId }),
      'Book marked as received at centre',
    )
  }

  const handleInspection = (e) => {
    e.preventDefault()
    if (!exchange) return
    if (!inspection.bookId) return toast.error('Choose a book')
    run(
      'inspection',
      () =>
        adminRecordInspection({
          token: adminToken,
          exchangeId: exchange.ExchangeID,
          ...inspection,
        }),
      'Inspection saved',
    )
  }

  const handleCreateShipment = (form) => {
    if (!exchange) return
    run(
      'shipment-create',
      () =>
        adminCreateShipment({
          token: adminToken,
          exchangeId: exchange.ExchangeID,
          ...form,
        }),
      'Shipment created',
    )
  }

  const handleUpdateShipment = (form) => {
    if (!editShipment) return
    run(
      'shipment-update',
      () =>
        adminUpdateShipment({
          token: adminToken,
          shipmentId: editShipment.ShipmentID,
          ...form,
        }),
      'Shipment updated',
    ).then(() => setEditShipment(null))
  }

  const handleShipmentStatus = (shipmentId, status) => {
    run(
      `ship-status-${shipmentId}`,
      () => adminUpdateShipmentStatus({ token: adminToken, shipmentId, status }),
      'Shipment status updated',
    )
  }

  const handleOutboundDispatch = (shipmentLeg) => {
    if (!exchange) return
    const existing = shipments.find((s) => s.ShipmentLeg === shipmentLeg)
    run(
      `dispatch-${shipmentLeg}`,
      () =>
        adminRecordOutboundDispatch({
          token: adminToken,
          exchangeId: exchange.ExchangeID,
          shipmentLeg,
          trackingNumber: existing?.TrackingNumber || '',
        }),
      'Outbound dispatch recorded',
    )
  }

  const handleDispute = (e) => {
    e.preventDefault()
    if (!disputeAction.disputeId) return toast.error('Select a dispute')
    if (!disputeAction.adminNotes.trim()) return toast.error('Add admin notes')
    run(
      'dispute',
      () => adminResolveExchangeDispute({ token: adminToken, ...disputeAction }),
      'Dispute updated',
    )
  }

  const handleCancel = () => {
    if (!exchange) return
    if (!cancelReason.trim()) return toast.error('Add a cancellation reason')
    if (!window.confirm('Cancel this exchange and release reserved books?')) return
    run(
      'cancel',
      () => adminCancelExchange({ token: adminToken, exchangeId: exchange.ExchangeID, reason: cancelReason.trim() }),
      'Exchange cancelled',
    )
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h2 className="font-serif font-bold text-2xl text-charcoal">
            Exchange Management
          </h2>
          <p className="text-charcoal/50 text-sm">
            Owner approvals, admin approval, courier legs, inspections, disputes.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { loadExchanges(); if (selectedId) loadDetails(selectedId) }}>
            <RefreshCw className="w-4 h-4 mr-1.5" /> Refresh
          </Button>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-forest"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All statuses' : getStatusMeta(s).label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.1fr_1.4fr] gap-6">
        <div>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="w-full h-24" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState type="books" title="No exchanges found" message="No exchanges match this filter." />
          ) : (
            <div className="space-y-3 max-h-[78vh] overflow-y-auto pr-1">
              {filtered.map((item) => (
                <button
                  key={item.ExchangeID}
                  type="button"
                  onClick={() => setSelectedId(item.ExchangeID)}
                  className={`w-full text-left rounded-2xl border p-4 transition-colors ${
                    selectedId === item.ExchangeID
                      ? 'border-forest bg-sage/30'
                      : 'border-charcoal/10 bg-white hover:border-forest/25'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-charcoal/45">
                        #{item.ExchangeID}
                      </p>
                      <p className="font-semibold text-charcoal line-clamp-1 mt-0.5">
                        {item.OfferedBookTitle || 'Book'} ↔ {item.WantedBookTitle || 'Book'}
                      </p>
                      <p className="text-xs text-charcoal/55 mt-1 line-clamp-1">
                        {item.OfferedByName} → {item.WantedFromName}
                      </p>
                    </div>
                    <StatusBadge status={normalizeExchangeStatus(item.Status)} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          {!selectedId ? (
            <Card className="p-10 text-center">
              <Eye className="w-10 h-10 text-forest/30 mx-auto mb-3" />
              <p className="font-serif font-semibold text-charcoal">Select an exchange</p>
              <p className="text-sm text-charcoal/50">Open a request to manage approval, couriers, inspections and disputes.</p>
            </Card>
          ) : detailsLoading && !details ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="w-full h-28" />
              ))}
            </div>
          ) : !exchange ? (
            <Card className="p-6 text-sm text-charcoal/60">Exchange details could not be loaded.</Card>
          ) : (
            <div className="space-y-4 max-h-[78vh] overflow-y-auto pr-1">
              <DetailCard title={`Exchange #${exchange.ExchangeID}`} icon={Package}>
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <StatusBadge status={exchangeStatus} />
                  <span className="text-xs text-charcoal/45">{getStatusMeta(exchangeStatus).description}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-cream p-3">
                    <p className="text-xs text-charcoal/45">Requester (offers book)</p>
                    <p className="font-medium">{details.requester?.Name || exchange.OfferedByName}</p>
                    <p className="text-xs text-charcoal/55">{details.requester?.Email} {details.requester?.Phone ? `• ${details.requester.Phone}` : ''}</p>
                    <p className="text-xs text-charcoal/55 mt-1">{exchange.OfferedBookTitle} ({exchange.OfferedBookID})</p>
                  </div>
                  <div className="rounded-xl bg-cream p-3">
                    <p className="text-xs text-charcoal/45">Owner (requested book)</p>
                    <p className="font-medium">{details.owner?.Name || exchange.WantedFromName}</p>
                    <p className="text-xs text-charcoal/55">{details.owner?.Email} {details.owner?.Phone ? `• ${details.owner.Phone}` : ''}</p>
                    <p className="text-xs text-charcoal/55 mt-1">{exchange.WantedBookTitle} ({exchange.WantedBookID})</p>
                  </div>
                </div>
                {exchange.Message && <p className="text-sm text-charcoal/60 mt-3 italic">“{exchange.Message}”</p>}
              </DetailCard>

              <DetailCard title="Admin approval" icon={ClipboardCheck}>
                {exchangeStatus === EXCHANGE_STATUS.PENDING_ADMIN_APPROVAL ? (
                  <div className="space-y-3">
                    <p className="text-sm text-charcoal/60">Owner has accepted. Approving reserves both books for this exchange (no books are marked exchanged yet).</p>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" loading={busy === 'approve'} disabled={!!busy} onClick={handleApprove}>
                        Approve exchange
                      </Button>
                    </div>
                    <div>
                      <TextArea label="Rejection reason (required to reject)" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={2} />
                      <div className="mt-2">
                        <Button size="sm" variant="outline" loading={busy === 'reject'} disabled={!!busy} onClick={handleReject} className="text-red-700 border-red-200">
                          Reject exchange
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-charcoal/55">
                    Admin response: {exchange.AdminResponse || '—'}
                    {exchange.AdminReason ? ` • ${exchange.AdminReason}` : ''}
                  </p>
                )}
              </DetailCard>

              <DetailCard title="Private addresses (admin only)" icon={MapPin}>
                {addresses.length === 0 ? (
                  <p className="text-sm text-charcoal/50">No addresses submitted yet.</p>
                ) : (
                  <div className="space-y-3">
                    {addresses.map((a) => (
                      <div key={a.AddressID || a.UserID} className="rounded-xl bg-cream p-3 text-sm">
                        <p className="font-medium text-charcoal">{a.FullName} <span className="text-charcoal/45 font-normal">({a.UserID})</span></p>
                        <p className="text-charcoal/60">{a.Phone}</p>
                        <p className="text-charcoal/60 mt-1"><span className="font-medium">Pickup:</span> {[a.PickupAddressLine1,a.PickupAddressLine2,a.PickupCity,a.PickupDistrict,a.PickupState,a.PickupPincode].filter(Boolean).join(', ')}</p>
                        <p className="text-charcoal/60"><span className="font-medium">Delivery:</span> {[a.DeliveryAddressLine1,a.DeliveryAddressLine2,a.DeliveryCity,a.DeliveryDistrict,a.DeliveryState,a.DeliveryPincode].filter(Boolean).join(', ')}</p>
                      </div>
                    ))}
                  </div>
                )}
              </DetailCard>

              <DetailCard title="Shipments" icon={Truck}>
                <div className="space-y-3">
                  {shipments.length === 0 ? (
                    <p className="text-sm text-charcoal/50">No shipments yet.</p>
                  ) : (
                    shipments.map((s) => (
                      <div key={s.ShipmentID} className="rounded-xl border border-charcoal/10 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-charcoal">{SHIPMENT_LEG_LABELS[s.ShipmentLeg] || s.ShipmentLeg}</p>
                            <p className="text-xs text-charcoal/50">{s.CourierCompany || 'Courier not set'} {s.TrackingNumber ? `• ${s.TrackingNumber}` : ''}</p>
                          </div>
                          <span className="text-xs px-2 py-1 rounded-lg bg-sage text-forest">{statusText(s.ShipmentStatus)}</span>
                        </div>
                        <div className="flex flex-wrap gap-2 mt-2">
                          <select
                            defaultValue={s.ShipmentStatus || 'Booked'}
                            onChange={(e) => handleShipmentStatus(s.ShipmentID, e.target.value)}
                            className="rounded-lg border border-charcoal/10 bg-cream px-2 py-1.5 text-xs"
                            disabled={!!busy}
                          >
                            {SHIPMENT_STATUSES.map((st) => (
                              <option key={st} value={st}>{st}</option>
                            ))}
                          </select>
                          <Button size="sm" variant="ghost" onClick={() => setEditShipment(s)}>Edit</Button>
                          {String(s.ShipmentLeg).startsWith('OUTBOUND') && (
                            <Button size="sm" variant="outline" disabled={!!busy || !bothInspectedPassed} onClick={() => handleOutboundDispatch(s.ShipmentLeg)}>
                              Mark dispatched
                            </Button>
                          )}
                        </div>
                        {s.AdminNotes && <p className="text-xs text-charcoal/45 mt-2">Notes: {s.AdminNotes}</p>}
                      </div>
                    ))
                  )}

                  <div className="pt-2 border-t border-charcoal/5">
                    <p className="text-sm font-medium text-charcoal mb-2">{editShipment ? `Edit ${editShipment.ShipmentID}` : 'Create shipment'}</p>
                    {editShipment && (
                      <button type="button" className="text-xs text-forest mb-2 hover:underline" onClick={() => setEditShipment(null)}>Cancel edit</button>
                    )}
                    <ShipmentForm
                      initial={editShipment}
                      busy={busy === 'shipment-create' || busy === 'shipment-update'}
                      canDispatch={bothInspectedPassed}
                      onSubmit={editShipment ? handleUpdateShipment : handleCreateShipment}
                    />
                  </div>

                  {!bothInspectedPassed && (
                    <p className="text-xs text-orange">Outbound dispatch is blocked until both books pass inspection.</p>
                  )}
                </div>
              </DetailCard>

              <DetailCard title="Inbound receipt & inspection" icon={CheckCircle2}>
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[{ id: exchange.OfferedBookID, title: exchange.OfferedBookTitle, label: 'Offered book' }, { id: exchange.WantedBookID, title: exchange.WantedBookTitle, label: 'Wanted book' }].map((b) => {
                      const insp = inspections.find((i) => i.BookID === b.id)
                      return (
                        <div key={b.id} className="rounded-xl bg-cream p-3">
                          <p className="text-xs text-charcoal/45">{b.label}</p>
                          <p className="text-sm font-medium text-charcoal">{b.title}</p>
                          <p className="text-xs text-charcoal/50">{b.id}</p>
                          <p className="text-xs mt-1">Inspection: <span className="font-medium">{statusText(insp?.InspectionResult) || 'Not recorded'}</span></p>
                          <Button size="sm" variant="outline" className="mt-2" loading={busy === `receipt-${b.id}`} disabled={!!busy} onClick={() => handleInboundReceipt(b.id)}>
                            Mark received at centre
                          </Button>
                        </div>
                      )
                    })}
                  </div>

                  <form onSubmit={handleInspection} className="space-y-3 border-t border-charcoal/5 pt-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block">
                        <span className="block text-sm font-medium text-charcoal mb-1.5">Book</span>
                        <select value={inspection.bookId} onChange={(e) => setInspection({ ...inspection, bookId: e.target.value })} className="w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-2.5 text-sm">
                          <option value={exchange.OfferedBookID}>{exchange.OfferedBookTitle} ({exchange.OfferedBookID})</option>
                          <option value={exchange.WantedBookID}>{exchange.WantedBookTitle} ({exchange.WantedBookID})</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="block text-sm font-medium text-charcoal mb-1.5">Inspection result</span>
                        <select value={inspection.result} onChange={(e) => setInspection({ ...inspection, result: e.target.value })} className="w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-2.5 text-sm">
                          {INSPECTION_RESULTS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </select>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input label="Condition received (optional)" value={inspection.conditionReceived} onChange={(e) => setInspection({ ...inspection, conditionReceived: e.target.value })} placeholder="e.g. Good" />
                      <Input label="Inspection image URL (optional)" value={inspection.imageUrl} onChange={(e) => setInspection({ ...inspection, imageUrl: e.target.value })} placeholder="https://..." />
                    </div>
                    <TextArea label="Inspection notes" value={inspection.notes} onChange={(e) => setInspection({ ...inspection, notes: e.target.value })} rows={2} placeholder="Required for hold/fail" />
                    <Button type="submit" size="sm" loading={busy === 'inspection'} disabled={!!busy}>Save inspection</Button>
                  </form>
                </div>
              </DetailCard>

              <DetailCard title="Disputes" icon={ShieldAlert}>
                {disputes.length === 0 ? (
                  <p className="text-sm text-charcoal/50">No disputes reported.</p>
                ) : (
                  <div className="space-y-3">
                    {disputes.map((d) => (
                      <div key={d.DisputeID} className="rounded-xl bg-cream p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-medium text-charcoal">{d.Reason}</p>
                          <span className="text-xs px-2 py-0.5 rounded-lg bg-white border border-charcoal/10">{statusText(d.Status)}</span>
                        </div>
                        <p className="text-charcoal/60 mt-1">{d.Description || 'No description.'}</p>
                        <p className="text-xs text-charcoal/40 mt-1">{d.DisputeID} • {d.ReportedByUserID}</p>
                      </div>
                    ))}
                    <form onSubmit={handleDispute} className="space-y-3 border-t border-charcoal/5 pt-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block">
                          <span className="block text-sm font-medium text-charcoal mb-1.5">Dispute</span>
                          <select value={disputeAction.disputeId} onChange={(e) => setDisputeAction({ ...disputeAction, disputeId: e.target.value })} className="w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-2.5 text-sm">
                            <option value="">Select dispute</option>
                            {disputes.map((d) => <option key={d.DisputeID} value={d.DisputeID}>{d.DisputeID} — {d.Reason}</option>)}
                          </select>
                        </label>
                        <label className="block">
                          <span className="block text-sm font-medium text-charcoal mb-1.5">Resolution</span>
                          <select value={disputeAction.resolution} onChange={(e) => setDisputeAction({ ...disputeAction, resolution: e.target.value })} className="w-full rounded-xl border border-charcoal/10 bg-cream px-4 py-2.5 text-sm">
                            {DISPUTE_RESOLUTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                          </select>
                        </label>
                      </div>
                      <TextArea label="Admin notes (required)" value={disputeAction.adminNotes} onChange={(e) => setDisputeAction({ ...disputeAction, adminNotes: e.target.value })} rows={3} />
                      <Button type="submit" size="sm" loading={busy === 'dispute'} disabled={!!busy}>Update dispute</Button>
                    </form>
                  </div>
                )}
              </DetailCard>

              {!isTerminalStatus(exchangeStatus) && (
                <DetailCard title="Cancel exchange" icon={AlertTriangle}>
                  <p className="text-sm text-charcoal/55 mb-2">Cancelling releases reserved books. Use when the exchange cannot continue safely.</p>
                  <TextArea label="Cancellation reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={2} />
                  <div className="mt-2">
                    <Button size="sm" variant="outline" className="text-red-700 border-red-200" loading={busy === 'cancel'} disabled={!!busy} onClick={handleCancel}>
                      Cancel exchange
                    </Button>
                  </div>
                </DetailCard>
              )}

              <DetailCard title="Audit log" icon={ClipboardCheck}>
                {audit.length === 0 ? (
                  <p className="text-sm text-charcoal/50">No audit entries yet.</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {audit.map((log) => (
                      <div key={log.LogID} className="text-xs border-b border-charcoal/5 pb-2 last:border-0">
                        <p className="font-medium text-charcoal">{statusText(log.Action)} <span className="font-normal text-charcoal/45">• {log.ActorRole} {log.ActorID}</span></p>
                        <p className="text-charcoal/55">{log.PreviousStatus || '—'} → {log.NewStatus || '—'}</p>
                        {log.Details && <p className="text-charcoal/45">{log.Details}</p>}
                        <p className="text-charcoal/35">{log.Timestamp}</p>
                      </div>
                    ))}
                  </div>
                )}
              </DetailCard>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default AdminExchanges
