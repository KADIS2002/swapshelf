import { getStatusMeta } from '../../constants/exchange'

// Shared badge used by books, orders and the exchange workflow. Exchange
// statuses get their label and colours from constants/exchange.js.
const StatusBadge = ({ status, className = '' }) => {
  const colorMap = {
    PENDING: 'bg-orange/20 text-orange/90 border border-orange/30',
    ACCEPTED: 'bg-forest/20 text-forest/90 border border-forest/30',
    OWNER_CONFIRMED: 'bg-forest/20 text-forest/90 border border-forest/30',
    UNAVAILABLE: 'bg-charcoal/10 text-charcoal/65 border border-charcoal/20',
    DECLINED: 'bg-charcoal/10 text-charcoal/65 border border-charcoal/20',
    WAITING_FOR_OTHER_USER: 'bg-orange/20 text-orange/90 border border-orange/30',
    REJECTED: 'bg-red-50 text-red-700 border border-red-100',
    CLOSED: 'bg-charcoal/10 text-charcoal/65 border border-charcoal/20',
    BLOCKED: 'bg-red-50 text-red-700 border border-red-100',
    Pending: 'bg-orange/20 text-orange/90 border border-orange/30',
    Available: 'bg-forest/20 text-forest/90 border border-forest/30',
    Unavailable: 'bg-charcoal/10 text-charcoal/65 border border-charcoal/20',
    Sold: 'bg-charcoal/20 text-charcoal/80 border border-charcoal/30',
    Exchanged: 'bg-forest/20 text-forest/90 border border-forest/30',
    'Exchange Reserved': 'bg-orange/20 text-orange/90 border border-orange/30',
    ExchangeReserved: 'bg-orange/20 text-orange/90 border border-orange/30',
    EXCHANGE_RESERVED: 'bg-orange/20 text-orange/90 border border-orange/30',
    Reserved: 'bg-orange/20 text-orange/90 border border-orange/30',
    'Waiting for Other User': 'bg-orange/20 text-orange/90 border border-orange/30',
    Rejected: 'bg-red-50 text-red-700 border border-red-100',
    Active: 'bg-forest/20 text-forest/90 border border-forest/30',
    Blocked: 'bg-charcoal/20 text-charcoal/80 border border-charcoal/30',
    Confirmed: 'bg-forest/20 text-forest/90 border border-forest/30',
    AWAITING_BUYER_CONFIRMATION: 'bg-orange/20 text-orange/90 border border-orange/30',
    DISPUTED: 'bg-red-50 text-red-700 border border-red-100',
    Completed: 'bg-forest/20 text-forest/90 border border-forest/30',
    Cancelled: 'bg-charcoal/20 text-charcoal/80 border border-charcoal/30',
    Approved: 'bg-forest/20 text-forest/90 border border-forest/30',
    Reviewed: 'bg-orange/20 text-orange/90 border border-orange/30',
    Resolved: 'bg-forest/20 text-forest/90 border border-forest/30',
    Dismissed: 'bg-charcoal/20 text-charcoal/80 border border-charcoal/30',
  }

  const isExchangeStatus =
    typeof status === 'string' && status === status.toUpperCase() && status.includes('_')
  const meta = isExchangeStatus ? getStatusMeta(status) : null

  const style =
    (meta && meta.badge) ||
    colorMap[status] ||
    'bg-charcoal/10 text-charcoal border border-charcoal/20'
  const labels = {
    OWNER_CONFIRMED: 'Owner Confirmed',
    WAITING_FOR_OTHER_USER: 'Waiting for Other User',
    UNAVAILABLE: 'Unavailable',
    AWAITING_BUYER_CONFIRMATION: 'Awaiting Buyer Confirmation',
    DISPUTED: 'Disputed',
  }
  const label = meta ? meta.label : labels[status] || status

  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium font-sans border ${style} ${className}`}
    >
      {label}
    </span>
  )
}

export default StatusBadge
