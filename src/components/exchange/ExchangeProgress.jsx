import { PROGRESS_STAGES, progressIndex, isTerminalStatus, normalizeExchangeStatus, EXCHANGE_STATUS } from '../../constants/exchange'
import { Check } from 'lucide-react'

// Horizontal progress tracker used on exchange cards and in the detail view.
// Purely visual: the backend decides the real status.
const ExchangeProgress = ({ status, compact = false }) => {
  const current = progressIndex(status)
  const normalized = normalizeExchangeStatus(status)
  const failed = [
    EXCHANGE_STATUS.REJECTED_BY_OWNER,
    EXCHANGE_STATUS.REJECTED_BY_ADMIN,
    EXCHANGE_STATUS.CANCELLED,
    EXCHANGE_STATUS.INSPECTION_REJECTED,
  ].includes(normalized)

  return (
    <div className="w-full overflow-x-auto">
      <div className={`flex items-start ${compact ? 'gap-0 min-w-[520px]' : 'gap-0 min-w-[640px]'}`}>
        {PROGRESS_STAGES.map((stage, index) => {
          const done = index < current
          const active = index === current
          const isLast = index === PROGRESS_STAGES.length - 1
          const tone = failed && active
            ? 'bg-red-500 text-white border-red-500'
            : done
              ? 'bg-forest text-white border-forest'
              : active
                ? 'bg-orange text-charcoal border-orange'
                : 'bg-white text-charcoal/30 border-charcoal/15'

          return (
            <div key={stage.key} className="flex-1 flex flex-col items-center relative">
              {!isLast && (
                <span
                  className={`absolute top-3 left-1/2 w-full h-0.5 ${
                    index < current ? 'bg-forest' : 'bg-charcoal/10'
                  }`}
                />
              )}
              <span
                className={`relative z-10 w-6 h-6 rounded-full border-2 flex items-center justify-center text-[10px] font-bold ${tone}`}
              >
                {done ? <Check className="w-3 h-3" /> : index + 1}
              </span>
              <span
                className={`mt-1.5 text-center leading-tight ${
                  compact ? 'text-[10px]' : 'text-[11px]'
                } ${
                  active
                    ? failed
                      ? 'text-red-600 font-semibold'
                      : 'text-charcoal font-semibold'
                    : done
                      ? 'text-forest/70'
                      : 'text-charcoal/35'
                }`}
              >
                {stage.label}
              </span>
            </div>
          )
        })}
      </div>
      {isTerminalStatus(normalized) &&
        [EXCHANGE_STATUS.REJECTED_BY_OWNER, EXCHANGE_STATUS.REJECTED_BY_ADMIN, EXCHANGE_STATUS.CANCELLED].includes(normalized) && (
          <p className="mt-2 text-xs text-red-600/80">
            This exchange stopped before completion.
          </p>
        )}
    </div>
  )
}

export default ExchangeProgress
