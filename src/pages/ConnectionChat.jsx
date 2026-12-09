import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Ban, Flag, MessageCircle, Send, ShieldCheck, XCircle } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { blockUser, closeConnection, getMessages, getMyConversations, markMessagesRead, reportConversation, sendMessage } from '../api/endpoints'
import { requestNotificationRefresh } from '../contexts/NotificationContext'
import { toList } from '../utils/normalize'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import BookCover from '../components/common/BookCover'
import { useToast } from '../components/common/Toast'

const Toast = useToast
const PAGE_SIZE = 100

const formatDate = (value) => {
  if (!value) return ''
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

export default function ConnectionChat() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user, userToken } = useAuth()
  const toast = Toast()
  const [conversations, setConversations] = useState([])
  const [conversationLoading, setConversationLoading] = useState(true)
  const [conversationError, setConversationError] = useState('')
  const [messages, setMessages] = useState([])
  const [olderMessages, setOlderMessages] = useState([])
  const [hasOlder, setHasOlder] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [chatLoading, setChatLoading] = useState(true)
  const [chatError, setChatError] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const bottom = useRef(null)
  const pollBusy = useRef(false)
  const oldestPage = useRef(1)

  const active = conversations.find((conversation) => conversation.ConnectionID === id) || null
  const unreadTotal = useMemo(() => conversations.reduce((sum, c) => sum + (Number(c.UnreadCount) || 0), 0), [conversations])
  const shownMessages = useMemo(() => [...olderMessages, ...messages], [olderMessages, messages])

  const refreshConversations = useCallback(async () => {
    try {
      const result = await getMyConversations(userToken)
      setConversations(toList(result, ['conversations']))
      setConversationError('')
    } catch (err) { setConversationError(err.message || 'Could not load conversations') }
    finally { setConversationLoading(false) }
  }, [userToken])

  const refreshMessages = useCallback(async () => {
    if (!id) { setChatLoading(false); setMessages([]); setOlderMessages([]); return }
    try {
      const result = await getMessages(userToken, id, 1, PAGE_SIZE)
      const latest = toList(result, ['messages'])
      setMessages(latest)
      setHasOlder(Number(result?.totalPages) > oldestPage.current)
      setChatError('')
      if (latest.some((message) => message.ReceiverID === user?.UserID && !message.IsRead)) {
        await markMessagesRead({ token: userToken, connectionId: id })
        refreshConversations()
      }
    } catch (err) { setChatError(err.message || 'This chat is unavailable') }
    finally { setChatLoading(false) }
  }, [id, userToken, user?.UserID, refreshConversations])

  useEffect(() => {
    setConversationLoading(true)
    refreshConversations()
  }, [refreshConversations])

  useEffect(() => {
    setChatLoading(true)
    setChatError('')
    setMessages([])
    setOlderMessages([])
    oldestPage.current = 1
    setHasOlder(false)
    refreshMessages()
  }, [id, refreshMessages])

  useEffect(() => {
    if (!id) return undefined
    const poll = async () => {
      if (pollBusy.current) return
      pollBusy.current = true
      await Promise.all([refreshConversations(), refreshMessages()])
      pollBusy.current = false
    }
    const timer = window.setInterval(poll, 10000)
    return () => { window.clearInterval(timer); pollBusy.current = false }
  }, [id, refreshConversations, refreshMessages])

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }) }, [shownMessages.length])

  const loadOlder = async () => {
    if (loadingOlder || !hasOlder || !id) return
    const page = oldestPage.current + 1
    setLoadingOlder(true)
    try {
      const result = await getMessages(userToken, id, page, PAGE_SIZE)
      const previous = toList(result, ['messages'])
      setOlderMessages((current) => [...previous, ...current])
      oldestPage.current = page
      setHasOlder(page < Number(result?.totalPages))
    } catch (err) { toast.error(err.message || 'Could not load earlier messages') }
    finally { setLoadingOlder(false) }
  }

  const submit = async (event) => {
    event.preventDefault()
    const messageText = text.trim()
    if (!messageText || sending || !active || active.Status !== 'ACCEPTED') return
    setSending(true)
    try {
      await sendMessage({ token: userToken, connectionId: id, messageText })
      setText('')
      await Promise.all([refreshMessages(), refreshConversations()])
      requestNotificationRefresh()
    } catch (err) { toast.error(err.message || 'Message could not be sent') }
    finally { setSending(false) }
  }

  const moderate = async (action) => {
    if (!active || actionBusy) return
    if (action === 'report') {
      const reason = window.prompt('Why are you reporting this conversation?')
      if (!reason?.trim()) return
      const details = window.prompt('Add details (optional)') || ''
      setActionBusy(true)
      try {
        await reportConversation({ token: userToken, connectionId: id, reason: reason.trim(), details: details.trim() })
        toast.success('Report sent to moderators')
        requestNotificationRefresh()
      } catch (err) { toast.error(err.message || 'Could not submit report') }
      finally { setActionBusy(false) }
      return
    }
    const confirmText = action === 'block'
      ? 'Block this person? Neither of you will be able to send messages in any connection.'
      : 'Close this conversation? Messaging will be disabled.'
    if (!window.confirm(confirmText)) return
    setActionBusy(true)
    try {
      if (action === 'block') await blockUser({ token: userToken, connectionId: id })
      else await closeConnection({ token: userToken, connectionId: id })
      toast.success(action === 'block' ? 'User blocked' : 'Conversation closed')
      requestNotificationRefresh()
      navigate('/messages')
      await refreshConversations()
    } catch (err) { toast.error(err.message || 'Could not update conversation') }
    finally { setActionBusy(false) }
  }

  const conversationList = <div className="h-full min-h-0 flex flex-col">
    <div className="p-4 border-b border-charcoal/10"><div className="flex items-center justify-between"><h1 className="font-serif font-bold text-xl text-charcoal">Messages</h1>{unreadTotal > 0 && <span className="rounded-full bg-forest text-white text-xs px-2 py-1">{unreadTotal} unread</span>}</div><p className="text-xs text-charcoal/50 mt-1">Private chats for accepted connections</p></div>
    <div className="flex-1 overflow-y-auto p-2">
      {conversationLoading ? <div className="space-y-2 p-2"><div className="h-20 rounded-xl bg-sage/60 animate-pulse" /><div className="h-20 rounded-xl bg-sage/60 animate-pulse" /></div>
        : conversationError ? <div className="p-4"><p className="text-sm text-red-700">{conversationError}</p><Button size="sm" variant="outline" className="mt-3" onClick={refreshConversations}>Retry</Button></div>
          : conversations.length ? conversations.map((conversation) => <Link key={conversation.ConnectionID} to={`/messages/${conversation.ConnectionID}`} className={`flex gap-3 p-3 rounded-2xl mb-1 hover:bg-cream ${id === conversation.ConnectionID ? 'bg-sage/50' : ''}`}>
            <BookCover imageURL={conversation.BookImage} alt={conversation.BookTitle} className="w-12 h-16 rounded-lg object-cover bg-sage shrink-0" />
            <span className="min-w-0 flex-1"><span className="flex justify-between gap-2"><span className="font-medium text-sm truncate text-charcoal">{conversation.OtherParticipantName}</span>{Number(conversation.UnreadCount) > 0 && <span className="min-w-5 h-5 rounded-full bg-forest text-white text-[10px] flex items-center justify-center px-1">{conversation.UnreadCount}</span>}</span><span className="block text-xs text-forest truncate mt-0.5">{conversation.BookTitle}</span><span className="block text-xs text-charcoal/50 truncate mt-1">{conversation.LastMessage || 'Connection accepted'}</span><span className="block text-[10px] text-charcoal/40 mt-1">{formatDate(conversation.LastMessageTimestamp)}</span></span>
          </Link>) : <div className="text-center p-8"><MessageCircle className="w-8 h-8 text-forest/35 mx-auto mb-2" /><p className="text-sm font-medium text-charcoal">No active chats yet</p><p className="text-xs text-charcoal/50 mt-1">An owner must accept a request before chat opens.</p></div>}
    </div>
  </div>

  const chatPane = <div className="h-full min-h-0 flex flex-col">
    {!id ? <div className="hidden md:flex flex-1 items-center justify-center text-center p-8"><div><MessageCircle className="w-12 h-12 text-forest/25 mx-auto mb-3" /><h2 className="font-serif font-semibold text-lg text-charcoal">Choose a conversation</h2><p className="text-sm text-charcoal/50 mt-1">Your accepted connections appear in the list.</p></div></div>
      : chatError ? <div className="m-auto p-6 text-center"><p className="text-sm text-red-700">{chatError}</p><Link to="/messages" className="inline-block mt-3 text-sm text-forest hover:underline">Back to messages</Link></div>
        : !active && !conversationLoading ? <div className="m-auto p-6 text-center"><p className="font-medium text-charcoal">Conversation not found</p><p className="text-sm text-charcoal/55 mt-1">Only accepted connections can open chat.</p><Link to="/messages" className="inline-block mt-3 text-sm text-forest hover:underline">Back to messages</Link></div>
          : <>
            <header className="flex items-center gap-3 p-3 sm:p-4 border-b border-charcoal/10 bg-white">
              <Link to="/messages" className="md:hidden p-2 rounded-xl hover:bg-cream" aria-label="Back to conversations"><ArrowLeft className="w-5 h-5" /></Link>
              <BookCover imageURL={active?.BookImage} alt={active?.BookTitle} className="w-10 h-14 rounded-lg object-cover bg-sage shrink-0" />
              <div className="min-w-0 flex-1"><h2 className="font-serif font-semibold text-charcoal truncate">{active?.OtherParticipantName || 'Loading conversation'}</h2><p className="text-xs text-charcoal/55 truncate">{active?.BookTitle} · {active?.ConnectionType?.replace('_', ' ')}</p><p className="text-[10px] text-forest mt-0.5">{active?.Status || 'ACCEPTED'}</p></div>
              <div className="flex items-center gap-1">
                <button type="button" title="Report conversation" disabled={actionBusy} onClick={() => moderate('report')} className="p-2 rounded-lg text-charcoal/55 hover:text-red-600 hover:bg-cream disabled:opacity-40"><Flag className="w-4 h-4" /></button>
                <button type="button" title="Block user" disabled={actionBusy} onClick={() => moderate('block')} className="p-2 rounded-lg text-charcoal/55 hover:text-red-600 hover:bg-cream disabled:opacity-40"><Ban className="w-4 h-4" /></button>
                <button type="button" title="Close conversation" disabled={actionBusy} onClick={() => moderate('close')} className="p-2 rounded-lg text-charcoal/55 hover:text-charcoal hover:bg-cream disabled:opacity-40"><XCircle className="w-4 h-4" /></button>
              </div>
            </header>
            <div className="flex items-center gap-2 px-4 py-2 bg-sage/25 text-[11px] text-charcoal/60"><ShieldCheck className="w-3.5 h-3.5 text-forest shrink-0" />SwapShelf does not arrange transactions. Avoid sharing passwords, financial details, or sensitive personal information.</div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-3 bg-cream/55">
              {hasOlder && <div className="text-center"><Button variant="outline" size="sm" loading={loadingOlder} disabled={loadingOlder} onClick={loadOlder}>Load earlier messages</Button></div>}
              {chatLoading ? <div className="space-y-3"><div className="h-14 w-2/3 rounded-2xl bg-sage/60 animate-pulse" /><div className="h-14 w-1/2 ml-auto rounded-2xl bg-sage/60 animate-pulse" /></div>
                : shownMessages.length ? shownMessages.map((message) => {
                  const own = message.SenderID === user?.UserID
                  return <div key={message.MessageID} className={`flex ${own ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[88%] sm:max-w-[75%] rounded-2xl px-4 py-2.5 shadow-sm ${own ? 'bg-forest text-white rounded-br-md' : 'bg-white text-charcoal border border-charcoal/10 rounded-bl-md'}`}><p className="text-sm whitespace-pre-wrap break-words">{message.MessageText}</p><div className="flex items-center justify-end gap-1 mt-1 text-[10px] opacity-65"><span>{formatDate(message.CreatedAt)}</span>{own && <span>{message.IsRead ? '· Read' : '· Sent'}</span>}</div></div></div>
                }) : <div className="text-center text-sm text-charcoal/45 py-16">Start the conversation.</div>}
              <div ref={bottom} />
            </div>
            <form onSubmit={submit} className="p-3 sm:p-4 border-t border-charcoal/10 bg-white flex items-end gap-2"><label className="flex-1 text-xs text-charcoal/55">Message<textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={3000} rows={2} placeholder="Write a message…" className="mt-1 w-full resize-none rounded-xl border border-charcoal/10 bg-cream px-3 py-2.5 text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-forest" /></label><Button type="submit" disabled={!text.trim() || sending || !active || active.Status !== 'ACCEPTED'} loading={sending} aria-label="Send message"><Send className="w-4 h-4" /></Button></form>
          </>}
  </div>

  return <div className="container-page py-4 sm:py-6 flex-1 min-h-0">
    <Card className="h-[calc(100svh-8.5rem)] min-h-[480px] max-h-[900px] overflow-hidden grid grid-cols-1 md:grid-cols-[320px_minmax(0,1fr)]">
      <aside className={`${id ? 'hidden md:flex' : 'flex'} min-h-0 flex-col border-r border-charcoal/10`}>{conversationList}</aside>
      <section className={`${id ? 'flex' : 'hidden md:flex'} min-h-0 flex-col`}>{chatPane}</section>
    </Card>
    <Link to="/connections" className="inline-block mt-3 text-xs text-charcoal/45 hover:text-forest">Manage requests in My Connections</Link>
  </div>
}
