import { ArrowLeftRight, CalendarDays, ChevronRight, UserRound } from 'lucide-react'
import Card from '../common/Card'
import BookCover from '../common/BookCover'
import StatusBadge from '../common/StatusBadge'
import ExchangeProgress from './ExchangeProgress'
import { normalizeExchangeStatus, EXCHANGE_STATUS, getStatusMeta } from '../../constants/exchange'

const needsMyAction = (exchange) => {
  const status = normalizeExchangeStatus(exchange.Status)
  return (
    (status === EXCHANGE_STATUS.PENDING_OWNER_APPROVAL &&
      exchange.MyRole === 'Owner') ||
    exchange.CanConfirmReceipt ||
    (exchange.CanSaveAddress && !exchange.AddressSubmitted) ||
    (status === EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION &&
      !exchange.MyConfirmedFlag &&
      exchange.CanConfirmReceipt)
  )
}

const ExchangeCard = ({ exchange, onOpen }) => {
  const status = normalizeExchangeStatus(exchange.Status)
  const meta = getStatusMeta(status)
  const actionNeeded = needsMyAction(exchange)

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2 text-xs text-charcoal/45">
          <span className="font-mono font-medium text-charcoal/70">
            #{exchange.ExchangeID}
          </span>
          {exchange.Date && (
            <span className="inline-flex items-center gap-1">
              <CalendarDays className="w-3.5 h-3.5" /> {exchange.Date}
            </span>
          )}
        </div>
        <StatusBadge status={status} />
      </div>

      <div className="flex items-center gap-3 sm:gap-5">
        <div className="flex-1 min-w-0">
          <div className="flex gap-3">
            <BookCover
              imageURL={exchange.OfferedBookImage}
              alt={exchange.OfferedBookTitle}
              className="w-14 h-20 sm:w-16 sm:h-24 object-cover rounded-lg bg-sage shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-charcoal/40">
                {exchange.MyRole === 'Requester' ? 'You offer' : 'They offer'}
              </p>
              <p className="font-semibold text-sm text-charcoal line-clamp-2">
                {exchange.OfferedBookTitle || 'Book'}
              </p>
              <p className="text-xs text-charcoal/50 line-clamp-1">
                {exchange.OfferedBookAuthor}
              </p>
            </div>
          </div>
        </div>

        <ArrowLeftRight className="w-5 h-5 text-forest/50 shrink-0" />

        <div className="flex-1 min-w-0">
          <div className="flex gap-3">
            <BookCover
              imageURL={exchange.WantedBookImage}
              alt={exchange.WantedBookTitle}
              className="w-14 h-20 sm:w-16 sm:h-24 object-cover rounded-lg bg-sage shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-charcoal/40">
                {exchange.MyRole === 'Requester' ? 'You want' : 'They want'}
              </p>
              <p className="font-semibold text-sm text-charcoal line-clamp-2">
                {exchange.WantedBookTitle || 'Book'}
              </p>
              <p className="text-xs text-charcoal/50 line-clamp-1">
                {exchange.WantedBookAuthor}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-charcoal/5">
        <p className="text-xs text-charcoal/55 inline-flex items-center gap-1.5">
          <UserRound className="w-3.5 h-3.5" />
          With {exchange.CounterpartName || 'another reader'}
          {exchange.MyRole ? ` (${exchange.MyRole === 'Owner' ? 'you own the requested book' : 'you sent the request'})` : ''}
        </p>
        <p className="text-xs text-charcoal/45 line-clamp-1 max-w-full sm:max-w-xs">
          {meta.description}
        </p>
      </div>

      <div className="mt-4">
        <ExchangeProgress status={status} compact />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        {actionNeeded ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange">
            <span className="w-2 h-2 rounded-full bg-orange animate-pulse" />
            Your action is needed
          </span>
        ) : (
          <span className="text-xs text-charcoal/40">
            {exchange.BothConfirmedFlag
              ? 'Both readers confirmed receipt'
              : 'SwapShelf manages every courier leg'}
          </span>
        )}
        <button
          type="button"
          onClick={() => onOpen(exchange)}
          className="inline-flex items-center gap-1 text-sm font-medium text-forest hover:underline"
        >
          View details <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </Card>
  )
}

export default ExchangeCard
