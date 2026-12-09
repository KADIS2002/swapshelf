// Single source of truth for the centralized SwapShelf exchange workflow.
// Every status here is enforced by the Apps Script backend; the frontend only
// uses this file for labels, colours, tabs and the progress tracker.

export const EXCHANGE_STATUS = {
  PENDING_OWNER_APPROVAL: 'PENDING_OWNER_APPROVAL',
  REJECTED_BY_OWNER: 'REJECTED_BY_OWNER',
  PENDING_ADMIN_APPROVAL: 'PENDING_ADMIN_APPROVAL',
  REJECTED_BY_ADMIN: 'REJECTED_BY_ADMIN',
  APPROVED_AWAITING_INBOUND_PICKUP: 'APPROVED_AWAITING_INBOUND_PICKUP',
  INBOUND_PARTIALLY_COLLECTED: 'INBOUND_PARTIALLY_COLLECTED',
  INBOUND_IN_TRANSIT: 'INBOUND_IN_TRANSIT',
  INBOUND_PARTIALLY_RECEIVED: 'INBOUND_PARTIALLY_RECEIVED',
  BOTH_RECEIVED_AT_CENTRE: 'BOTH_RECEIVED_AT_CENTRE',
  UNDER_INSPECTION: 'UNDER_INSPECTION',
  INSPECTION_HOLD: 'INSPECTION_HOLD',
  INSPECTION_REJECTED: 'INSPECTION_REJECTED',
  READY_FOR_OUTBOUND_DISPATCH: 'READY_FOR_OUTBOUND_DISPATCH',
  OUTBOUND_PARTIALLY_DISPATCHED: 'OUTBOUND_PARTIALLY_DISPATCHED',
  OUTBOUND_BOTH_DISPATCHED: 'OUTBOUND_BOTH_DISPATCHED',
  PARTIALLY_DELIVERED: 'PARTIALLY_DELIVERED',
  AWAITING_USER_CONFIRMATION: 'AWAITING_USER_CONFIRMATION',
  DISPUTED: 'DISPUTED',
  UNDER_INVESTIGATION: 'UNDER_INVESTIGATION',
  RETURN_IN_PROGRESS: 'RETURN_IN_PROGRESS',
  RESOLVED: 'RESOLVED',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED',
}

const STATUS_META = {
  PENDING_OWNER_APPROVAL: {
    label: 'Awaiting owner approval',
    description: 'The book owner is reviewing your request.',
    badge: 'bg-orange/20 text-orange border-orange/30',
    dot: 'bg-orange',
  },
  REJECTED_BY_OWNER: {
    label: 'Declined by owner',
    description: 'The owner declined this exchange request.',
    badge: 'bg-red-50 text-red-700 border-red-200',
    dot: 'bg-red-500',
  },
  PENDING_ADMIN_APPROVAL: {
    label: 'Awaiting admin approval',
    description: 'The owner accepted. SwapShelf admin is reviewing it.',
    badge: 'bg-orange/20 text-orange border-orange/30',
    dot: 'bg-orange',
  },
  REJECTED_BY_ADMIN: {
    label: 'Rejected by admin',
    description: 'SwapShelf admin rejected this exchange.',
    badge: 'bg-red-50 text-red-700 border-red-200',
    dot: 'bg-red-500',
  },
  APPROVED_AWAITING_INBOUND_PICKUP: {
    label: 'Approved - pickup pending',
    description: 'Both books are reserved. Couriers to the centre are being arranged.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  INBOUND_PARTIALLY_COLLECTED: {
    label: 'Inbound partially collected',
    description: 'A courier has collected one book for the SwapShelf centre.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  INBOUND_IN_TRANSIT: {
    label: 'In transit to centre',
    description: 'Books are travelling to the SwapShelf exchange centre.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  INBOUND_PARTIALLY_RECEIVED: {
    label: 'Partially received at centre',
    description: 'One book has arrived. Waiting for the second book.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  BOTH_RECEIVED_AT_CENTRE: {
    label: 'Both books at centre',
    description: 'Both books arrived at the SwapShelf exchange centre.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  UNDER_INSPECTION: {
    label: 'Under inspection',
    description: 'SwapShelf is inspecting both books.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  INSPECTION_HOLD: {
    label: 'Inspection on hold',
    description: 'Inspection is paused while admin reviews the condition.',
    badge: 'bg-orange/20 text-orange border-orange/30',
    dot: 'bg-orange',
  },
  INSPECTION_REJECTED: {
    label: 'Inspection problem',
    description: 'A book did not pass inspection. Dispatch is blocked.',
    badge: 'bg-red-50 text-red-700 border-red-200',
    dot: 'bg-red-500',
  },
  READY_FOR_OUTBOUND_DISPATCH: {
    label: 'Ready for dispatch',
    description: 'Both books passed inspection. Outbound couriers are being booked.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  OUTBOUND_PARTIALLY_DISPATCHED: {
    label: 'Outbound partially dispatched',
    description: 'One book is on its way to its new reader.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  OUTBOUND_BOTH_DISPATCHED: {
    label: 'Both books dispatched',
    description: 'Both books are on their way to the readers.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  PARTIALLY_DELIVERED: {
    label: 'Partially delivered',
    description: 'One reader received their book. Waiting for the second delivery.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  AWAITING_USER_CONFIRMATION: {
    label: 'Awaiting receipt confirmation',
    description: 'Both books delivered. Both readers must confirm receipt.',
    badge: 'bg-orange/20 text-orange border-orange/30',
    dot: 'bg-orange',
  },
  DISPUTED: {
    label: 'Disputed',
    description: 'A problem was reported. Completion is paused while admin investigates.',
    badge: 'bg-red-50 text-red-700 border-red-200',
    dot: 'bg-red-500',
  },
  UNDER_INVESTIGATION: {
    label: 'Under investigation',
    description: 'SwapShelf admin is investigating a reported problem.',
    badge: 'bg-red-50 text-red-700 border-red-200',
    dot: 'bg-red-500',
  },
  RETURN_IN_PROGRESS: {
    label: 'Return in progress',
    description: 'SwapShelf is arranging a return courier.',
    badge: 'bg-orange/20 text-orange border-orange/30',
    dot: 'bg-orange',
  },
  RESOLVED: {
    label: 'Resolved',
    description: 'The dispute was resolved by SwapShelf admin.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
  CANCELLED: {
    label: 'Cancelled',
    description: 'This exchange was cancelled. Books were released.',
    badge: 'bg-charcoal/10 text-charcoal/70 border-charcoal/20',
    dot: 'bg-charcoal/50',
  },
  COMPLETED: {
    label: 'Completed',
    description: 'Both readers confirmed receipt. The books are now exchanged.',
    badge: 'bg-forest/15 text-forest border-forest/30',
    dot: 'bg-forest',
  },
}

const LEGACY_STATUS = {
  PENDING: EXCHANGE_STATUS.PENDING_OWNER_APPROVAL,
  APPROVED: EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
  REJECTED: EXCHANGE_STATUS.REJECTED_BY_ADMIN,
  CANCELLED: EXCHANGE_STATUS.CANCELLED,
  COMPLETED: EXCHANGE_STATUS.COMPLETED,
}

export function normalizeExchangeStatus(status) {
  if (!status) return EXCHANGE_STATUS.PENDING_OWNER_APPROVAL
  const raw = String(status).trim()
  const upper = raw.toUpperCase().replace(/[\s-]+/g, '_')
  if (EXCHANGE_STATUS[upper]) return upper
  if (LEGACY_STATUS[upper]) return LEGACY_STATUS[upper]
  return raw
}

export function getStatusMeta(status) {
  const key = normalizeExchangeStatus(status)
  return (
    STATUS_META[key] || {
      label: key.replace(/_/g, ' '),
      description: '',
      badge: 'bg-charcoal/10 text-charcoal border-charcoal/20',
      dot: 'bg-charcoal/50',
    }
  )
}

export function statusLabel(status) {
  return getStatusMeta(status).label
}

// Exchange-level progress shown on every card. Steps are deliberately short so
// they fit on a phone; the backend remains the source of truth.
export const PROGRESS_STAGES = [
  { key: 'requested', label: 'Requested' },
  { key: 'owner', label: 'Owner' },
  { key: 'admin', label: 'Admin' },
  { key: 'inbound', label: 'Inbound' },
  { key: 'centre', label: 'Centre' },
  { key: 'inspection', label: 'Inspection' },
  { key: 'outbound', label: 'Outbound' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'completed', label: 'Completed' },
]

const PROGRESS_INDEX = {
  PENDING_OWNER_APPROVAL: 0,
  PENDING_ADMIN_APPROVAL: 2,
  APPROVED_AWAITING_INBOUND_PICKUP: 3,
  INBOUND_PARTIALLY_COLLECTED: 3,
  INBOUND_IN_TRANSIT: 3,
  INBOUND_PARTIALLY_RECEIVED: 4,
  BOTH_RECEIVED_AT_CENTRE: 4,
  UNDER_INSPECTION: 5,
  INSPECTION_HOLD: 5,
  INSPECTION_REJECTED: 5,
  READY_FOR_OUTBOUND_DISPATCH: 6,
  OUTBOUND_PARTIALLY_DISPATCHED: 6,
  OUTBOUND_BOTH_DISPATCHED: 6,
  PARTIALLY_DELIVERED: 7,
  AWAITING_USER_CONFIRMATION: 7,
  DISPUTED: 6,
  UNDER_INVESTIGATION: 6,
  RETURN_IN_PROGRESS: 6,
  RESOLVED: 8,
  COMPLETED: 8,
}

export function progressIndex(status) {
  const key = normalizeExchangeStatus(status)
  return PROGRESS_INDEX[key] === undefined ? 0 : PROGRESS_INDEX[key]
}

export function isTerminalStatus(status) {
  return [
    EXCHANGE_STATUS.COMPLETED,
    EXCHANGE_STATUS.CANCELLED,
    EXCHANGE_STATUS.REJECTED_BY_OWNER,
    EXCHANGE_STATUS.REJECTED_BY_ADMIN,
  ].includes(normalizeExchangeStatus(status))
}

export function isRejectedStatus(status) {
  return [
    EXCHANGE_STATUS.REJECTED_BY_OWNER,
    EXCHANGE_STATUS.REJECTED_BY_ADMIN,
    EXCHANGE_STATUS.CANCELLED,
  ].includes(normalizeExchangeStatus(status))
}

export function isDisputedStatus(status) {
  return [
    EXCHANGE_STATUS.DISPUTED,
    EXCHANGE_STATUS.UNDER_INVESTIGATION,
    EXCHANGE_STATUS.RETURN_IN_PROGRESS,
    EXCHANGE_STATUS.INSPECTION_HOLD,
    EXCHANGE_STATUS.INSPECTION_REJECTED,
  ].includes(normalizeExchangeStatus(status))
}

export function isShippingStatus(status) {
  return [
    EXCHANGE_STATUS.BOTH_RECEIVED_AT_CENTRE,
    EXCHANGE_STATUS.UNDER_INSPECTION,
    EXCHANGE_STATUS.READY_FOR_OUTBOUND_DISPATCH,
    EXCHANGE_STATUS.OUTBOUND_PARTIALLY_DISPATCHED,
    EXCHANGE_STATUS.OUTBOUND_BOTH_DISPATCHED,
    EXCHANGE_STATUS.PARTIALLY_DELIVERED,
    EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION,
  ].includes(normalizeExchangeStatus(status))
}

export function isApprovedStatus(status) {
  return [
    EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
    EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED,
  ].includes(normalizeExchangeStatus(status))
}

// My Exchanges tabs. `match` receives an enriched exchange from getMyExchanges.
export const EXCHANGE_TABS = [
  {
    id: 'received',
    label: 'Received Requests',
    match: (x) => (x.Direction ? x.Direction === 'Received' : x.MyRole === 'Owner'),
  },
  {
    id: 'sent',
    label: 'Sent Requests',
    match: (x) => (x.Direction ? x.Direction === 'Sent' : x.MyRole === 'Requester'),
  },
  {
    id: 'admin',
    label: 'Pending Admin Approval',
    match: (x) => normalizeExchangeStatus(x.Status) === EXCHANGE_STATUS.PENDING_ADMIN_APPROVAL,
  },
  {
    id: 'approved',
    label: 'Approved Exchanges',
    match: (x) => isApprovedStatus(x.Status),
  },
  {
    id: 'shipping',
    label: 'Courier Shipments',
    match: (x) => isShippingStatus(x.Status),
  },
  {
    id: 'completed',
    label: 'Completed',
    match: (x) =>
      [EXCHANGE_STATUS.COMPLETED, EXCHANGE_STATUS.RESOLVED].includes(
        normalizeExchangeStatus(x.Status),
      ),
  },
  {
    id: 'rejected',
    label: 'Rejected',
    match: (x) => isRejectedStatus(x.Status),
  },
  {
    id: 'disputed',
    label: 'Disputed',
    match: (x) => isDisputedStatus(x.Status),
  },
]

export function matchesTab(exchange, tabId) {
  const tab = EXCHANGE_TABS.find((t) => t.id === tabId)
  if (!tab) return true
  return tab.match(exchange)
}

export const SHIPMENT_LEG_LABELS = {
  INBOUND_A: 'Requester to centre',
  INBOUND_B: 'Owner to centre',
  OUTBOUND_A: 'Centre to requester',
  OUTBOUND_B: 'Centre to owner',
}

export const INSPECTION_RESULTS = [
  { value: 'RECEIVED', label: 'Received at centre' },
  { value: 'INSPECTION_PENDING', label: 'Inspection pending' },
  { value: 'INSPECTION_PASSED', label: 'Passed inspection' },
  { value: 'INSPECTION_FAILED', label: 'Failed inspection' },
  { value: 'HOLD', label: 'On hold' },
]

export const SHIPMENT_STATUSES = [
  'Booked',
  'PickedUp',
  'InTransit',
  'Delivered',
  'Failed',
  'Returned',
  'Cancelled',
]

export const DISPUTE_RESOLUTIONS = [
  { value: 'UNDER_INVESTIGATION', label: 'Keep under investigation' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'RETURN_IN_PROGRESS', label: 'Start return' },
  { value: 'REFUND_OR_RETURN_REQUIRED', label: 'Refund or return required' },
  { value: 'CANCELLED', label: 'Cancel exchange' },
]
