import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Clock3 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { getMyBuyerConfirmations, respondToBuyerConfirmation } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import BookCover from '../components/common/BookCover'
import Skeleton from '../components/common/Skeleton'
import EmptyState from '../components/common/EmptyState'
import StatusBadge from '../components/common/StatusBadge'
import { toList } from '../utils/normalize'

const Toast = useToast

const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

export default function MyDeals() {
  const { userToken } = useAuth()
  const toast = Toast()
  const [deals, setDeals] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')

  const loadDeals = useCallback(async () => {
    setLoading(true)
    try {
      setDeals(toList(await getMyBuyerConfirmations(userToken), ['deals']))
    } catch (err) {
      toast.error(err.message || 'Could not load buyer confirmations')
    } finally {
      setLoading(false)
    }
  }, [userToken, toast])

  useEffect(() => { loadDeals() }, [loadDeals])

  const respond = async (deal, decision) => {
    let issueDetails = ''
    if (decision === 'DISPUTE') {
      const entered = window.prompt('Briefly describe the issue (optional):')
      if (entered === null) return
      issueDetails = entered.trim()
    }
    setBusyId(deal.ConnectionID)
    try {
      await respondToBuyerConfirmation({
        token: userToken,
        connectionId: deal.ConnectionID,
        decision,
        issueDetails,
      })
      toast.success(decision === 'CONFIRM' ? 'Completion confirmed' : 'Issue reported to SwapShelf admins')
      requestNotificationRefresh()
      await loadDeals()
    } catch (err) {
      toast.error(err.message || 'Could not update this deal')
    } finally {
      setBusyId('')
    }
  }

  return <div className="container-page py-8 max-w-4xl">
    <div className="mb-6">
      <h1 className="font-serif font-bold text-2xl text-charcoal">My Deals</h1>
      <p className="text-sm text-charcoal/55 mt-1">Confirm completed sales and exchanges, or report an issue to SwapShelf admins.</p>
    </div>

    {loading && !deals.length ? <div className="space-y-4">{Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="w-full h-36" />)}</div>
      : deals.length === 0 ? <EmptyState type="orders" title="No buyer confirmations" message="When an owner marks a sale or exchange complete, the confirmation request will appear here." />
        : <div className="space-y-4">{deals.map((deal) => {
          const waiting = deal.DealStatus === 'AWAITING_BUYER_CONFIRMATION'
          const disputed = deal.DealStatus === 'DISPUTED'
          return <Card key={deal.ConnectionID} className={`p-4 sm:p-5 border-l-4 ${disputed ? 'border-l-red-500' : waiting ? 'border-l-orange' : 'border-l-forest'}`}>
            <div className="flex flex-col sm:flex-row gap-4">
              <BookCover imageURL={deal.BookImage} alt={deal.BookTitle} className="w-16 h-24 rounded-xl object-cover bg-sage shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><h2 className="font-serif font-semibold text-lg text-charcoal">{deal.BookTitle}</h2><p className="text-sm text-charcoal/55">Owner: {deal.OwnerName || 'Book owner'}</p></div>
                  <StatusBadge status={deal.DealStatus} />
                </div>
                {waiting ? <>
                  <p className="mt-3 text-sm font-medium text-charcoal">{deal.BuyerPrompt}</p>
                  <p className="mt-1 text-xs text-charcoal/50">Owner marked this {deal.DealOutcome === 'EXCHANGED' ? 'exchange' : 'sale'} complete on {formatDate(deal.DealCompletedAt)}. SwapShelf does not process payments or delivery.</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button size="sm" loading={busyId === deal.ConnectionID} disabled={!!busyId} onClick={() => respond(deal, 'CONFIRM')}><CheckCircle2 className="w-4 h-4 mr-1.5" />Yes, Completed</Button>
                    <Button size="sm" variant="outline" disabled={!!busyId} onClick={() => respond(deal, 'DISPUTE')}><AlertCircle className="w-4 h-4 mr-1.5" />No, Report an Issue</Button>
                  </div>
                </> : <div className="mt-3 flex items-center gap-2 text-sm text-charcoal/60">
                  {disputed ? <AlertCircle className="w-4 h-4 text-red-600" /> : <CheckCircle2 className="w-4 h-4 text-forest" />}
                  <span>{disputed ? `Issue reported${deal.BuyerIssueReportedAt ? ` on ${formatDate(deal.BuyerIssueReportedAt)}` : ''}. SwapShelf admins have been notified.` : `You confirmed completion${deal.BuyerConfirmedAt ? ` on ${formatDate(deal.BuyerConfirmedAt)}` : ''}.`}</span>
                </div>}
                {waiting && deal.BuyerConfirmationRequestedAt && <p className="mt-2 text-[11px] text-charcoal/45 flex items-center gap-1"><Clock3 className="w-3 h-3" />Confirmation requested {formatDate(deal.BuyerConfirmationRequestedAt)}</p>}
                <Link to={`/messages/${deal.ConnectionID}`} className="inline-block mt-3 text-xs font-medium text-forest hover:underline">Open conversation</Link>
              </div>
            </div>
          </Card>
        })}</div>}
  </div>
}
