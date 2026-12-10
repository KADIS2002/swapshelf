import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Ban, Flag, MessageCircle, RefreshCw, XCircle } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { blockUser, closeConnection, getMyConnections, reportConversation, respondToConnectionRequest } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { useToast } from '../components/common/Toast'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import BookCover from '../components/common/BookCover'
import StatusBadge from '../components/common/StatusBadge'

const Toast = useToast
const TABS = [
  { id: 'received', label: 'Received Requests' },
  { id: 'sent', label: 'Sent Requests' },
  { id: 'active', label: 'Active Chats' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'closed', label: 'Closed' },
]

const formatDate = (value) => {
  if (!value) return 'Date unavailable'
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

export default function Connections() {
  const { user, userToken } = useAuth()
  const toast = Toast()
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const activeTab = TABS.some((tab) => tab.id === searchParams.get('tab')) ? searchParams.get('tab') : 'received'

  const refresh = useCallback(async () => {
    try {
      setError('')
      const result = await getMyConnections(userToken)
      setItems(Array.isArray(result) ? result : Array.isArray(result?.connections) ? result.connections : [])
    } catch (err) {
      setError(err.message || 'Could not load your connections')
    } finally { setLoading(false) }
  }, [userToken])

  useEffect(() => { refresh() }, [refresh])

  const lists = useMemo(() => ({
    received: items.filter((c) => c.OwnerID === user?.UserID && c.Status === 'PENDING'),
    sent: items.filter((c) => c.RequesterID === user?.UserID && c.Status === 'PENDING'),
    active: items.filter((c) => c.Status === 'ACCEPTED'),
    rejected: items.filter((c) => c.Status === 'REJECTED'),
    closed: items.filter((c) => c.Status === 'CLOSED' || c.Status === 'BLOCKED'),
  }), [items, user?.UserID])

  const answer = async (item, decision) => {
    setBusy(item.ConnectionID)
    try {
      await respondToConnectionRequest({ token: userToken, connectionId: item.ConnectionID, decision })
      toast.success(decision === 'ACCEPT' ? 'Request accepted. Chat is now available.' : 'Request rejected.')
      requestNotificationRefresh()
      await refresh()
    } catch (err) { toast.error(err.message || 'Could not update the request') }
    finally { setBusy('') }
  }

  const manage = async (item, action) => {
    if (action === 'report') {
      const reason = window.prompt('Why are you reporting this conversation?')
      if (!reason?.trim()) return
      const details = window.prompt('Add details (optional)') || ''
      setBusy(item.ConnectionID)
      try {
        await reportConversation({ token: userToken, connectionId: item.ConnectionID, reason: reason.trim(), details: details.trim() })
        toast.success('Report sent to moderators')
        requestNotificationRefresh()
      } catch (err) { toast.error(err.message || 'Could not submit the report') }
      finally { setBusy('') }
      return
    }
    const prompt = action === 'block'
      ? 'Block this person? You will no longer be able to message each other in any conversation.'
      : 'Close this connection? Chat will no longer be available.'
    if (!window.confirm(prompt)) return
    setBusy(item.ConnectionID)
    try {
      if (action === 'block') await blockUser({ token: userToken, connectionId: item.ConnectionID })
      else await closeConnection({ token: userToken, connectionId: item.ConnectionID })
      toast.success(action === 'block' ? 'User blocked' : 'Connection closed')
      requestNotificationRefresh()
      await refresh()
    } catch (err) { toast.error(err.message || 'Could not update this connection') }
    finally { setBusy('') }
  }

  const renderCard = (connection, received) => {
    const otherName = received
      ? connection.RequesterName
      : connection.OwnerID === user?.UserID ? connection.RequesterName : connection.OwnerName
    return <Card key={connection.ConnectionID} className="p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="flex gap-3 shrink-0">
          <BookCover imageURL={connection.BookImage || connection.WantedBookImage} alt={connection.BookTitle || connection.WantedBookTitle} className="w-20 h-28 rounded-xl object-cover bg-sage" />
          {connection.ConnectionType === 'BOOK_EXCHANGE' && <BookCover imageURL={connection.OfferedBookImage} alt={connection.OfferedBookTitle || 'Offered book'} className="w-20 h-28 rounded-xl object-cover bg-sage" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-xs uppercase tracking-wide text-forest font-semibold">{connection.ConnectionType === 'BOOK_EXCHANGE' ? 'Book exchange' : 'Sale enquiry'}</span>
            <StatusBadge status={connection.Status} />
          </div>
          <h3 className="font-serif font-semibold text-charcoal">{connection.BookTitle || connection.WantedBookTitle || 'Book'}</h3>
          <p className="text-sm text-charcoal/55">by {connection.BookAuthor || 'Unknown author'} · {connection.BookCondition || 'Condition not listed'}</p>
          {connection.OfferedBookTitle && <p className="text-sm text-charcoal/65 mt-2"><span className="font-medium">Offered:</span> {connection.OfferedBookTitle} by {connection.OfferedBookAuthor || 'Unknown author'} · {connection.OfferedBookCondition || 'Condition not listed'}</p>}
          <p className="text-sm text-charcoal/60 mt-2">{received ? 'From' : 'With'} <span className="font-medium text-charcoal">{otherName || 'SwapShelf reader'}</span></p>
          {connection.InitialMessage && <p className="text-sm text-charcoal/65 mt-2 whitespace-pre-wrap">“{connection.InitialMessage}”</p>}
          <p className="text-xs text-charcoal/45 mt-2">Requested {formatDate(connection.CreatedAt)}</p>
          <div className="flex flex-wrap items-center gap-2 mt-4">
            {received && connection.Status === 'PENDING' && <>
              <Button size="sm" loading={busy === connection.ConnectionID} disabled={!!busy} onClick={() => answer(connection, 'ACCEPT')}>ACCEPT &amp; CHAT</Button>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => answer(connection, 'REJECT')}>REJECT REQUEST</Button>
            </>}
            {connection.Status === 'ACCEPTED' && <Link to={`/messages/${connection.ConnectionID}`} className="inline-flex items-center rounded-xl bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-forest/90"><MessageCircle className="w-4 h-4 mr-2" />Open Chat</Link>}
            {(connection.Status === 'PENDING' || connection.Status === 'ACCEPTED') && <button type="button" disabled={!!busy} onClick={() => manage(connection, 'close')} className="inline-flex items-center text-xs text-charcoal/55 hover:text-charcoal disabled:opacity-50"><XCircle className="w-3.5 h-3.5 mr-1" />Close</button>}
            {connection.Status !== 'BLOCKED' && <button type="button" disabled={!!busy} onClick={() => manage(connection, 'block')} className="inline-flex items-center text-xs text-red-600/75 hover:text-red-700 disabled:opacity-50"><Ban className="w-3.5 h-3.5 mr-1" />Block user</button>}
            <button type="button" disabled={!!busy} onClick={() => manage(connection, 'report')} className="inline-flex items-center text-xs text-charcoal/50 hover:text-red-600 disabled:opacity-50"><Flag className="w-3.5 h-3.5 mr-1" />Report</button>
          </div>
        </div>
      </div>
    </Card>
  }

  const current = lists[activeTab]
  return <div className="container-page py-8 max-w-5xl">
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-6">
      <div><h1 className="font-serif font-bold text-2xl text-charcoal">My Connections</h1><p className="text-sm text-charcoal/55">Continue private chats and manage any older requests.</p></div>
      <Button variant="outline" size="sm" onClick={refresh} loading={loading}><RefreshCw className="w-4 h-4 mr-2" />Refresh</Button>
    </div>
    <div className="flex gap-2 overflow-x-auto pb-2 mb-5" role="tablist" aria-label="Connection categories">
      {TABS.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} onClick={() => setSearchParams({ tab: tab.id })} className={`whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium ${activeTab === tab.id ? 'bg-forest text-white' : 'bg-white border border-charcoal/10 text-charcoal/65 hover:text-forest'}`}>{tab.label}<span className={`ml-2 rounded-full px-1.5 py-0.5 text-xs ${activeTab === tab.id ? 'bg-white/20' : 'bg-sage'}`}>{lists[tab.id].length}</span></button>)}
    </div>
    {loading ? <div className="space-y-3"><div className="h-28 rounded-2xl bg-sage/60 animate-pulse" /><div className="h-28 rounded-2xl bg-sage/60 animate-pulse" /></div>
      : error ? <Card className="p-6 text-center"><p className="text-sm text-charcoal/65">{error}</p><Button variant="outline" size="sm" className="mt-3" onClick={refresh}>Try again</Button></Card>
        : current.length ? <div className="space-y-3">{current.map((connection) => renderCard(connection, activeTab === 'received'))}</div>
          : <Card className="p-10 text-center"><MessageCircle className="w-9 h-9 text-forest/35 mx-auto mb-3" /><h2 className="font-serif font-semibold text-charcoal">Nothing here yet</h2><p className="text-sm text-charcoal/55 mt-1">{activeTab === 'received' ? 'New Buy and Request Exchange actions open a private chat immediately, so they appear under Active Chats.' : activeTab === 'sent' ? 'Older sent requests appear here with their pending status.' : activeTab === 'active' ? 'Open a book and choose Buy This Book or Request Exchange to start a private chat.' : 'Requests and conversations in this category will appear here.'}</p></Card>}
  </div>
}
