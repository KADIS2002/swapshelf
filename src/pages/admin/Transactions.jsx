import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { adminRestoreListing, adminReviewTransaction, getAdminTransactions } from '../../api/endpoints'
import { useToast } from '../../components/common/Toast'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import StatusBadge from '../../components/common/StatusBadge'
import Skeleton from '../../components/common/Skeleton'
import { toList } from '../../utils/normalize'

const Toast = useToast
const formatDate = (value) => {
  if (!value) return '—'
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

export default function AdminTransactions() {
  const { adminToken } = useAuth()
  const toast = Toast()
  const [transactions, setTransactions] = useState([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [typeFilter, setTypeFilter] = useState('ALL')
  const [quickFilter, setQuickFilter] = useState('ALL')
  const [overdueOnly, setOverdueOnly] = useState(false)
  const [selected, setSelected] = useState(null)
  const [reviewNotes, setReviewNotes] = useState('')
  const [busy, setBusy] = useState(false)

  const loadTransactions = useCallback(async () => {
    setLoading(true)
    try {
      setTransactions(toList(await getAdminTransactions(adminToken), ['transactions']))
    } catch (err) {
      toast.error(err.message || 'Could not load transactions')
    } finally {
      setLoading(false)
    }
  }, [adminToken, toast])

  useEffect(() => { loadTransactions() }, [loadTransactions])

  const statuses = useMemo(() => [...new Set(transactions.map((item) => item.DealStatus).filter(Boolean))].sort(), [transactions])
  const visible = useMemo(() => transactions.filter((item) =>
    (statusFilter === 'ALL' || item.DealStatus === statusFilter) &&
    (typeFilter === 'ALL' || item.TransactionType === typeFilter) &&
    (!overdueOnly || item.Overdue) &&
    (quickFilter === 'ALL' ||
      (quickFilter === 'COMPLETED_SALES' && (item.DealOutcome === 'SOLD' || item.DealStatus === 'COMPLETED_SOLD')) ||
      (quickFilter === 'COMPLETED_EXCHANGES' && (item.DealOutcome === 'EXCHANGED' || item.DealStatus === 'COMPLETED_EXCHANGED')) ||
      (quickFilter === 'AWAITING' && item.DealStatus === 'AWAITING_BUYER_CONFIRMATION') ||
      (quickFilter === 'ISSUES' && item.DealStatus === 'DISPUTED')),
  ), [transactions, statusFilter, typeFilter, overdueOnly, quickFilter])

  const restoreListing = async (transaction) => {
    if (!window.confirm(`Restore “${transaction.BookTitle}” to Available? The transaction record will be kept.`)) return
    setBusy(true)
    try {
      await adminRestoreListing({ token: adminToken, bookId: transaction.BookID })
      toast.success('Listing restored to Available')
      await loadTransactions()
    } catch (err) {
      toast.error(err.message || 'Could not restore this listing')
    } finally { setBusy(false) }
  }

  const saveReview = async (reviewStatus) => {
    if (!selected || busy) return
    setBusy(true)
    try {
      await adminReviewTransaction({ token: adminToken, connectionId: selected.ConnectionID, reviewStatus, notes: reviewNotes.trim() })
      toast.success(reviewStatus === 'RESOLVED' ? 'Dispute review marked resolved' : 'Dispute marked in review')
      setSelected((current) => current ? { ...current, AdminReviewStatus: reviewStatus, AdminReviewNotes: reviewNotes.trim() } : current)
      await loadTransactions()
    } catch (err) {
      toast.error(err.message || 'Could not save dispute review')
    } finally { setBusy(false) }
  }

  return <div>
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
      <div><h1 className="font-serif font-bold text-2xl text-charcoal">Transactions & Listings</h1><p className="text-sm text-charcoal/55 mt-1">Review deals, reservations, buyer confirmations, and reported issues.</p></div>
      <Button variant="outline" size="sm" onClick={loadTransactions} loading={loading} disabled={loading}>Refresh</Button>
    </div>

    <Card className="mb-5 p-4 flex flex-col sm:flex-row gap-3 sm:items-center">
      <label className="text-sm text-charcoal/65">Deal status
        <select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setQuickFilter('ALL') }} className="ml-2 rounded-lg border border-charcoal/15 bg-white px-3 py-2 text-sm text-charcoal">
          <option value="ALL">All statuses</option>
          {statuses.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}
        </select>
      </label>
      <label className="text-sm text-charcoal/65">Type
        <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className="ml-2 rounded-lg border border-charcoal/15 bg-white px-3 py-2 text-sm text-charcoal">
          <option value="ALL">Sales & exchanges</option><option value="Sale">Sales</option><option value="Exchange">Exchanges</option>
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm text-charcoal/65">
        <input type="checkbox" checked={overdueOnly} onChange={(event) => setOverdueOnly(event.target.checked)} className="accent-forest" />
        Overdue reservations only
      </label>
      <div className="sm:ml-auto flex flex-wrap gap-2">
        <button type="button" onClick={() => { setStatusFilter('ALL'); setTypeFilter('ALL'); setOverdueOnly(false); setQuickFilter('ALL') }} className="text-xs font-medium text-forest hover:underline">All</button>
        <button type="button" onClick={() => { setStatusFilter('ALL'); setTypeFilter('ALL'); setOverdueOnly(true); setQuickFilter('ALL') }} className="text-xs font-medium text-red-700 hover:underline">Overdue</button>
        <button type="button" onClick={() => { setStatusFilter('ALL'); setTypeFilter('Sale'); setOverdueOnly(false); setQuickFilter('COMPLETED_SALES') }} className="text-xs font-medium text-forest hover:underline">Completed sales</button>
        <button type="button" onClick={() => { setStatusFilter('ALL'); setTypeFilter('Exchange'); setOverdueOnly(false); setQuickFilter('COMPLETED_EXCHANGES') }} className="text-xs font-medium text-forest hover:underline">Completed exchanges</button>
        <button type="button" onClick={() => { setStatusFilter('ALL'); setTypeFilter('ALL'); setOverdueOnly(false); setQuickFilter('AWAITING') }} className="text-xs font-medium text-orange-800 hover:underline">Awaiting buyer</button>
        <button type="button" onClick={() => { setStatusFilter('ALL'); setTypeFilter('ALL'); setOverdueOnly(false); setQuickFilter('ISSUES') }} className="text-xs font-medium text-red-700 hover:underline">Reported issues</button>
      </div>
    </Card>

    {loading && !transactions.length ? <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
      : <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-[1100px] w-full text-left text-sm">
            <thead className="bg-sage/40 text-[11px] uppercase tracking-wide text-charcoal/55">
              <tr>{['Deal ID', 'Book ID', 'Book Title', 'Owner Name', 'Interested User Name', 'Transaction Type', 'Reservation Date', 'Completion Date', 'Deal Status', 'Actions'].map((heading) => <th key={heading} className="px-3 py-3 font-semibold">{heading}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-charcoal/5">
              {visible.map((item) => <tr key={item.DealID} className={item.Overdue ? 'bg-red-50/40' : ''}>
                <td className="px-3 py-3 font-medium text-charcoal whitespace-nowrap">{item.DealID}</td>
                <td className="px-3 py-3 text-charcoal/70 whitespace-nowrap">{item.BookID}</td>
                <td className="px-3 py-3 text-charcoal max-w-48 truncate" title={item.BookTitle}>{item.BookTitle}</td>
                <td className="px-3 py-3 text-charcoal/70">{item.OwnerName}</td>
                <td className="px-3 py-3 text-charcoal/70">{item.InterestedUserName}</td>
                <td className="px-3 py-3 text-charcoal/70">{item.TransactionType}</td>
                <td className="px-3 py-3 text-charcoal/60 whitespace-nowrap">{formatDate(item.ReservationDate)}{item.Overdue && <span className="block text-[10px] font-semibold text-red-700">OVERDUE · 7+ days</span>}</td>
                <td className="px-3 py-3 text-charcoal/60 whitespace-nowrap">{formatDate(item.CompletionDate)}</td>
                <td className="px-3 py-3"><StatusBadge status={item.DealStatus} /></td>
                <td className="px-3 py-3"><div className="flex gap-2">
                  {(item.DealStatus === 'DISPUTED' || item.BuyerIssueDetails) && <Button size="sm" variant="outline" onClick={() => { setSelected(item); setReviewNotes(item.AdminReviewNotes || '') }}>Investigate</Button>}
                  {['Reserved', 'Sold', 'Exchanged'].includes(item.BookStatus) && <Button size="sm" variant="outline" disabled={busy || (item.DealStatus === 'DISPUTED' && item.AdminReviewStatus !== 'RESOLVED')} onClick={() => restoreListing(item)}>Restore</Button>}
                </div></td>
              </tr>)}
              {!visible.length && <tr><td colSpan={10} className="px-4 py-12 text-center text-sm text-charcoal/50">No transactions match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>}

    {selected && <Card className="mt-5 p-5 border border-red-200">
      <div className="flex flex-wrap justify-between gap-3"><div><h2 className="font-serif font-semibold text-lg text-charcoal">Dispute review · {selected.DealID}</h2><p className="text-sm text-charcoal/55">{selected.BookTitle} · {selected.OwnerName} and {selected.InterestedUserName}</p></div><button type="button" onClick={() => setSelected(null)} className="text-sm text-charcoal/50 hover:text-charcoal">Close</button></div>
      <div className="mt-4 rounded-xl bg-red-50 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-red-800">Buyer report</p><p className="mt-1 text-sm text-charcoal/80 whitespace-pre-wrap">{selected.BuyerIssueDetails || 'No written details were provided.'}</p><p className="mt-2 text-xs text-charcoal/50">Reported {formatDate(selected.BuyerIssueReportedAt)}</p></div>
      <label className="mt-4 block text-xs font-medium text-charcoal/60">Admin review notes<textarea value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} maxLength={1000} rows={3} className="mt-1 w-full rounded-xl border border-charcoal/15 bg-white px-3 py-2 text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-forest" /></label>
      {selected.AdminReviewStatus && <p className="mt-2 text-xs text-charcoal/50">Review state: {selected.AdminReviewStatus.replaceAll('_', ' ')}{selected.AdminReviewedAt ? ` · ${formatDate(selected.AdminReviewedAt)}` : ''}</p>}
      <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => saveReview('IN_REVIEW')}>Save as In Review</Button><Button size="sm" disabled={busy} onClick={() => saveReview('RESOLVED')}>Mark Review Resolved</Button></div>
    </Card>}
  </div>
}
