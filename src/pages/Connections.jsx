import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Flag, MessageCircle, RefreshCw, XCircle } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { blockUser, closeConnection, getMyConnections, reportConversation, respondToConnectionRequest } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import BookCover from '../components/common/BookCover'
import { toList } from '../utils/normalize'

const Toast = useToast

export default function Connections() {
  const { user, userToken } = useAuth()
  const toast = Toast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')

  const refresh = useCallback(async () => {
    try { setItems(toList(await getMyConnections(userToken), ['connections'])) }
    catch (err) { toast.error(err.message || 'Could not load your connections') }
    finally { setLoading(false) }
  }, [userToken])

  useEffect(() => { refresh() }, [refresh])

  const answer = async (item, decision) => {
    setBusy(item.ConnectionID)
    try {
      await respondToConnectionRequest({ token: userToken, connectionId: item.ConnectionID, decision: decision.toUpperCase() })
      toast.success(decision === 'Accept' ? 'Request accepted' : 'Request rejected')
      requestNotificationRefresh()
      await refresh()
    } catch (err) { toast.error(err.message || 'Could not update request') }
    finally { setBusy('') }
  }

  const manage = async (item, action) => {
    if (action === 'report') {
      const reason = window.prompt('Why are you reporting this conversation?')
      if (!reason || !reason.trim()) return
      const details = window.prompt('Add details (optional)') || ''
      setBusy(item.ConnectionID)
      try {
        await reportConversation({ token: userToken, connectionId: item.ConnectionID, reason: reason.trim(), details: details.trim() })
        toast.success('Report sent to moderators')
      } catch (err) { toast.error(err.message || 'Could not submit report') }
      finally { setBusy('') }
      return
    }
    const label = action === 'block' ? 'Block this person? They will not be able to message you in any connection.' : 'Close this conversation?'
    if (!window.confirm(label)) return
    setBusy(item.ConnectionID)
    try {
      if (action === 'block') await blockUser({ token: userToken, connectionId: item.ConnectionID })
      else await closeConnection({ token: userToken, connectionId: item.ConnectionID })
      toast.success(action === 'block' ? 'User blocked' : 'Conversation closed')
      await refresh()
    } catch (err) { toast.error(err.message || 'Could not update conversation') }
    finally { setBusy('') }
  }

  const incoming = items.filter((c) => c.OwnerID === user?.UserID)
  const outgoing = items.filter((c) => c.RequesterID === user?.UserID)
  const card = (c, received) => <Card key={c.ConnectionID} className="p-4 sm:p-5">
    <div className="flex gap-4">
      <BookCover imageURL={c.WantedBookImage} alt={c.WantedBookTitle} className="w-20 h-28 rounded-xl object-cover bg-sage shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 mb-1">
          <span className="text-xs uppercase tracking-wide text-forest font-semibold">{String(c.ConnectionType || '').replace('_', ' ')} request</span>
          <span className="rounded-lg bg-sage px-2 py-0.5 text-xs">{c.Status}</span>
        </div>
        <h3 className="font-serif font-semibold text-charcoal">{c.WantedBookTitle}</h3>
        <p className="text-sm text-charcoal/55">{received ? `From ${c.RequesterName}` : `To ${c.OwnerName}`}</p>
        {c.OfferedBookTitle && <p className="text-sm text-charcoal/60 mt-1">Offering: {c.OfferedBookTitle}</p>}
        {c.Message && <p className="text-sm text-charcoal/60 mt-2">“{c.Message}”</p>}
        <div className="flex flex-wrap gap-2 mt-3">
          {c.Status === 'ACCEPTED' && <Link to={`/connections/${c.ConnectionID}`} className="inline-flex items-center rounded-xl bg-forest px-4 py-2 text-sm font-medium text-white"><MessageCircle className="w-4 h-4 mr-2" />Open chat</Link>}
          {received && c.Status === 'PENDING' && <>
            <Button size="sm" loading={busy === c.ConnectionID} disabled={!!busy} onClick={() => answer(c, 'Accept')}>Accept &amp; Chat</Button>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => answer(c, 'Reject')}>Reject Request</Button>
          </>}
          <div className="flex flex-wrap gap-3 mt-3">
            {c.Status !== 'CLOSED' && c.Status !== 'BLOCKED' && <button type="button" disabled={!!busy} onClick={() => manage(c, 'close')} className="inline-flex items-center text-xs text-charcoal/50 hover:text-charcoal disabled:opacity-50"><XCircle className="w-3.5 h-3.5 mr-1" />Close</button>}
            {c.Status !== 'BLOCKED' && <button type="button" disabled={!!busy} onClick={() => manage(c, 'block')} className="inline-flex items-center text-xs text-red-600/70 hover:text-red-700 disabled:opacity-50"><Ban className="w-3.5 h-3.5 mr-1" />Block user</button>}
            <button type="button" disabled={!!busy} onClick={() => manage(c, 'report')} className="inline-flex items-center text-xs text-charcoal/50 hover:text-red-600 disabled:opacity-50"><Flag className="w-3.5 h-3.5 mr-1" />Report</button>
          </div>
        </div>
      </div>
    </div>
  </Card>

  return <div className="container-page py-8 max-w-4xl">
    <div className="flex items-center justify-between gap-3 mb-6">
      <div><h1 className="font-serif font-bold text-2xl text-charcoal">Connections</h1><p className="text-sm text-charcoal/55">Requests and private chats with other readers.</p></div>
      <Button variant="outline" size="sm" onClick={refresh}><RefreshCw className="w-4 h-4 mr-2" />Refresh</Button>
    </div>
    {loading ? <p className="text-sm text-charcoal/55">Loading requests…</p> : <div className="space-y-8">
      <section><h2 className="font-serif font-semibold text-lg mb-3">Received requests</h2>{incoming.length ? <div className="space-y-3">{incoming.map((c) => card(c, true))}</div> : <Card className="p-5 text-sm text-charcoal/50">No requests received yet.</Card>}</section>
      <section><h2 className="font-serif font-semibold text-lg mb-3">Sent requests</h2>{outgoing.length ? <div className="space-y-3">{outgoing.map((c) => card(c, false))}</div> : <Card className="p-5 text-sm text-charcoal/50">Requests you send will appear here.</Card>}</section>
    </div>}
  </div>
}
