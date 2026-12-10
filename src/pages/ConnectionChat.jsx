import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Ban, BookPlus, Flag, LockKeyhole, MessageCircle, Send, ShieldCheck, X, XCircle } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import {
  blockUser,
  closeConnection,
  getMessages,
  getMyBooks,
  getMyConversations,
  initiateBookDeal,
  markMessagesRead,
  reportConversation,
  respondToBookDeal,
  sendMessage,
  updateReservedDealStatus,
} from '../api/endpoints'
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

const intentOf = (conversation) => {
  if (!conversation) return ''
  if (conversation.ConnectionIntent === 'BUY' || conversation.ConnectionIntent === 'EXCHANGE') {
    return conversation.ConnectionIntent
  }
  if (conversation.ConnectionType === 'BOOK_EXCHANGE') return 'EXCHANGE'
  if (conversation.ConnectionType === 'SALE_ENQUIRY') return 'BUY'
  return ''
}

const intentLabel = (intent) =>
  intent === 'EXCHANGE' ? 'Exchange enquiry' : intent === 'BUY' ? 'Buying enquiry' : 'Book enquiry'

const chatErrorMessage = (err, fallback) => {
  const raw = String(err?.message || fallback)
  if (/unknown action/i.test(raw)) {
    return 'The chat service is not enabled on the server yet. The Google Apps Script backend must be updated and redeployed.'
  }
  return raw
}

const readChatContext = (connectionId, locationState) => {
  if (!connectionId) return null
  const stateContext =
    locationState?.connectionId === connectionId ||
    locationState?.conversationId === connectionId
      ? locationState
      : null
  if (stateContext) return stateContext
  try {
    const raw = window.sessionStorage.getItem(`swapshelf:chat-context:${connectionId}`)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export default function ConnectionChat() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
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
  const [offerOpen, setOfferOpen] = useState(false)
  const [offeredBooks, setOfferedBooks] = useState([])
  const [offerLoading, setOfferLoading] = useState(false)
  const [offerError, setOfferError] = useState('')
  const bottom = useRef(null)
  const pollBusy = useRef(false)
  const oldestPage = useRef(1)

  const navContext = useMemo(
    () => readChatContext(id, location.state),
    [id, location.state],
  )

  // Fallback view of the conversation built from the navigation context passed
  // by BookDetail, so the chat can render the book immediately.
  const contextConversation = useMemo(() => {
    if (!navContext || !id) return null
    // Only trust the carried context for the user who started the conversation.
    if (navContext.currentUserId && user?.UserID && navContext.currentUserId !== user.UserID) {
      return null
    }
    const intent = navContext.connectionType || navContext.intent || 'BUY'
    return {
      ConnectionID: id,
      Status: 'ACCEPTED',
      RequesterID: navContext.currentUserId || '',
      OwnerID: navContext.ownerId || '',
      ConnectionType: intent === 'EXCHANGE' ? 'BOOK_EXCHANGE' : 'SALE_ENQUIRY',
      ConnectionIntent: intent,
      BookID: navContext.bookId || '',
      BookTitle: navContext.bookTitle || '',
      BookImage: navContext.bookImage || '',
      BookAuthor: navContext.bookAuthor || '',
      BookCondition: navContext.bookCondition || '',
      BookListingType: navContext.bookListingType || '',
      BookStatus: navContext.bookStatus || '',
      DealID: navContext.DealID || navContext.dealId || '',
      DealStatus: navContext.DealStatus || navContext.dealStatus || '',
      OtherParticipantName: navContext.ownerName || 'Book owner',
    }
  }, [id, navContext, user?.UserID])

  const active = conversations.find((conversation) => conversation.ConnectionID === id) || null
  const displayed = active || contextConversation
  const unreadTotal = useMemo(() => conversations.reduce((sum, c) => sum + (Number(c.UnreadCount) || 0), 0), [conversations])
  const shownMessages = useMemo(() => [...olderMessages, ...messages], [olderMessages, messages])
  const viewIntent = intentOf(displayed)
  const isExchangeChat = viewIntent === 'EXCHANGE'
  const listingType = displayed?.BookListingType || ''
  const bookPrice = Number(displayed?.BookPrice) || 0
  const isSaleListing = /sell/i.test(String(listingType))
  const ownerConfirmedDeal = ['OWNER_CONFIRMED', 'ACCEPTED', 'WAITING_FOR_OTHER_USER'].includes(displayed?.DealStatus)
  const isDealConversation = ['BUY', 'EXCHANGE'].includes(viewIntent)
  const canMessage = !isDealConversation || (!displayed?.DealID && !displayed?.DealStatus) || displayed?.OwnerResponse === 'YES' || ownerConfirmedDeal

  const refreshConversations = useCallback(async () => {
    try {
      const result = await getMyConversations(userToken)
      setConversations(toList(result, ['conversations']))
      setConversationError('')
    } catch (err) { setConversationError(chatErrorMessage(err, 'Could not load conversations')) }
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
    } catch (err) { setChatError(chatErrorMessage(err, 'This chat is unavailable')) }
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
    setText('')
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
    if (!messageText || sending || !displayed || displayed.Status !== 'ACCEPTED' || !canMessage) return
    setSending(true)
    try {
      await sendMessage({ token: userToken, connectionId: id, messageText })
      setText('')
      await Promise.all([refreshMessages(), refreshConversations()])
      requestNotificationRefresh()
    } catch (err) { toast.error(err.message || 'Message could not be sent') }
    finally { setSending(false) }
  }

  const openOfferPicker = async () => {
    if (!displayed || !isExchangeChat) return
    setOfferOpen(true)
    setOfferError('')
    setOfferLoading(true)
    try {
      const result = await getMyBooks(userToken)
      const list = toList(result, ['books']).filter((book) =>
        book.Status === 'Available' &&
        !book.ReservedExchangeID &&
        book.BookID !== displayed.BookID,
      )
      setOfferedBooks(list)
    } catch (err) {
      setOfferError(err.message || 'Could not load your books')
    } finally {
      setOfferLoading(false)
    }
  }

  const shareOfferedBook = (book) => {
    const price = Number(book.Price) || 0
    const details = [
      book.Condition,
      book.ListingType,
      /sell/i.test(String(book.ListingType || '')) ? `₹${price}` : '',
    ].filter(Boolean).join(' · ')
    const message = `I'd like to offer my book "${book.Title}" by ${book.Author}${details ? ` (${details})` : ''} for the exchange. Would that work for you?`
    setText((current) => (current.trim() ? `${current.trim()}\n\n${message}` : message))
    setOfferOpen(false)
  }

  const submitDeal = async (decision) => {
    if (!displayed || actionBusy) return
    setActionBusy(true)
    try {
      if (decision === 'INITIATE') await initiateBookDeal({ token: userToken, connectionId: id })
      else if (decision === 'YES' || decision === 'NO' || decision === 'ACCEPT' || decision === 'DECLINE') await respondToBookDeal({ token: userToken, connectionId: id, decision })
      else await updateReservedDealStatus({ token: userToken, connectionId: id, decision })
      toast.success(decision === 'INITIATE' ? 'Deal request sent to the owner' : decision === 'YES' || decision === 'ACCEPT' ? 'Availability confirmed; the book is reserved' : decision === 'NO' || decision === 'DECLINE' ? 'The listing is marked unavailable' : 'Deal status updated')
      requestNotificationRefresh()
      await Promise.all([refreshConversations(), refreshMessages()])
    } catch (err) { toast.error(err.message || 'Could not update the deal') }
    finally { setActionBusy(false) }
  }

  const moderate = async (action) => {
    if (!displayed || actionBusy) return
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
    <div className="p-4 border-b border-charcoal/10"><div className="flex items-center justify-between"><h1 className="font-serif font-bold text-xl text-charcoal">Messages</h1>{unreadTotal > 0 && <span className="rounded-full bg-forest text-white text-xs px-2 py-1">{unreadTotal} unread</span>}</div><p className="text-xs text-charcoal/50 mt-1">Private conversations with book owners and readers</p></div>
    <div className="flex-1 overflow-y-auto p-2">
      {conversationLoading ? <div className="space-y-2 p-2"><div className="h-20 rounded-xl bg-sage/60 animate-pulse" /><div className="h-20 rounded-xl bg-sage/60 animate-pulse" /></div>
        : conversationError ? <div className="p-4"><p className="text-sm text-red-700">{conversationError}</p><Button size="sm" variant="outline" className="mt-3" onClick={refreshConversations}>Retry</Button></div>
          : conversations.length ? conversations.map((conversation) => <Link key={conversation.ConnectionID} to={`/messages/${conversation.ConnectionID}`} className={`flex gap-3 p-3 rounded-2xl mb-1 hover:bg-cream ${id === conversation.ConnectionID ? 'bg-sage/50' : ''}`}>
            <BookCover imageURL={conversation.BookImage} alt={conversation.BookTitle} className="w-12 h-16 rounded-lg object-cover bg-sage shrink-0" />
            <span className="min-w-0 flex-1"><span className="flex justify-between gap-2"><span className="font-medium text-sm truncate text-charcoal">{conversation.OtherParticipantName}</span>{Number(conversation.UnreadCount) > 0 && <span className="min-w-5 h-5 rounded-full bg-forest text-white text-[10px] flex items-center justify-center px-1">{conversation.UnreadCount}</span>}</span><span className="block text-xs text-forest truncate mt-0.5">{conversation.BookTitle}</span><span className="block text-[10px] font-medium text-charcoal/55 truncate mt-0.5">{intentLabel(intentOf(conversation))}{conversation.BookListingType ? ` · ${conversation.BookListingType}` : ''}</span><span className="block text-xs text-charcoal/50 truncate mt-1">{conversation.LastMessage || 'Conversation started'}</span><span className="block text-[10px] text-charcoal/40 mt-1">{formatDate(conversation.LastMessageTimestamp)}</span></span>
          </Link>) : <div className="text-center p-8"><MessageCircle className="w-8 h-8 text-forest/35 mx-auto mb-2" /><p className="text-sm font-medium text-charcoal">No conversations yet</p><p className="text-xs text-charcoal/50 mt-1">Open a book and choose Buy This Book or Request Exchange to start chatting.</p></div>}
    </div>
  </div>

  const chatPane = <div className="h-full min-h-0 flex flex-col">
    {!id ? <div className="hidden md:flex flex-1 items-center justify-center text-center p-8"><div><MessageCircle className="w-12 h-12 text-forest/25 mx-auto mb-3" /><h2 className="font-serif font-semibold text-lg text-charcoal">Choose a conversation</h2><p className="text-sm text-charcoal/50 mt-1">Your book conversations appear in the list.</p></div></div>
      : chatError ? <div className="m-auto p-6 text-center"><p className="text-sm text-red-700">{chatError}</p><Link to="/messages" className="inline-block mt-3 text-sm text-forest hover:underline">Back to messages</Link></div>
        : !displayed && !conversationLoading ? <div className="m-auto p-6 text-center"><p className="font-medium text-charcoal">Conversation not found</p><p className="text-sm text-charcoal/55 mt-1">Only the two participants can open this conversation.</p><Link to="/messages" className="inline-block mt-3 text-sm text-forest hover:underline">Back to messages</Link></div>
          : <>
            <header className="flex items-center gap-3 p-3 sm:p-4 border-b border-charcoal/10 bg-white">
              <Link to="/messages" className="md:hidden p-2 rounded-xl hover:bg-cream" aria-label="Back to conversations"><ArrowLeft className="w-5 h-5" /></Link>
              <BookCover imageURL={displayed?.BookImage} alt={displayed?.BookTitle} className="w-10 h-14 rounded-lg object-cover bg-sage shrink-0" />
              <div className="min-w-0 flex-1"><h2 className="font-serif font-semibold text-charcoal truncate">{displayed?.OtherParticipantName || 'Loading conversation'}</h2><p className="text-xs text-charcoal/55 truncate">{displayed?.BookTitle}</p><p className="text-[10px] text-forest mt-0.5">{intentLabel(viewIntent)}{listingType ? ` · ${listingType}` : ''}{isSaleListing && bookPrice > 0 ? ` · ₹${bookPrice}` : ''}</p></div>
              <div className="flex items-center gap-1">
                {isExchangeChat && <button type="button" title="Offer one of my books" disabled={actionBusy} onClick={openOfferPicker} className="p-2 rounded-lg text-charcoal/55 hover:text-forest hover:bg-cream disabled:opacity-40"><BookPlus className="w-4 h-4" /></button>}
                <button type="button" title="Report conversation" disabled={actionBusy} onClick={() => moderate('report')} className="p-2 rounded-lg text-charcoal/55 hover:text-red-600 hover:bg-cream disabled:opacity-40"><Flag className="w-4 h-4" /></button>
                <button type="button" title="Block user" disabled={actionBusy} onClick={() => moderate('block')} className="p-2 rounded-lg text-charcoal/55 hover:text-red-600 hover:bg-cream disabled:opacity-40"><Ban className="w-4 h-4" /></button>
                <button type="button" title="Close conversation" disabled={actionBusy} onClick={() => moderate('close')} className="p-2 rounded-lg text-charcoal/55 hover:text-charcoal hover:bg-cream disabled:opacity-40"><XCircle className="w-4 h-4" /></button>
              </div>
            </header>
            <div className="flex items-center gap-2 px-4 py-2 bg-sage/25 text-[11px] text-charcoal/60"><ShieldCheck className="w-3.5 h-3.5 text-forest shrink-0" />SwapShelf does not arrange transactions. Avoid sharing passwords, financial details, or sensitive personal information.</div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 space-y-3 bg-cream/55">
              {displayed && <div className="rounded-2xl border border-charcoal/10 bg-white p-3 sm:p-4 shadow-sm">
                <div className="flex gap-3">
                  <BookCover imageURL={displayed.BookImage} alt={displayed.BookTitle} className="w-16 h-24 rounded-xl object-cover bg-sage shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${isExchangeChat ? 'bg-orange/20 text-charcoal' : 'bg-forest/10 text-forest'}`}>{intentLabel(viewIntent)}</span>
                    <h3 className="font-serif font-semibold text-charcoal mt-1 truncate">{displayed.BookTitle}</h3>
                    <p className="text-xs text-charcoal/55">by {displayed.BookAuthor || 'Unknown author'}</p>
                    <p className="text-xs text-charcoal/50 mt-1">{listingType || 'Listing type not set'}{displayed.BookCondition ? ` · ${displayed.BookCondition}` : ''}{isSaleListing && bookPrice > 0 ? ` · ₹${bookPrice}` : ''}</p>
                    <p className="text-[11px] text-charcoal/45 mt-1">{isExchangeChat ? 'You are discussing an exchange offer.' : 'You are discussing a purchase directly with the owner.'}</p>
                  </div>
                </div>
                {displayed.DealStatus && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-charcoal/10 pt-3">
                  <div><p className="text-sm text-charcoal"><span className="font-medium">Deal:</span> {displayed.DealStatus === 'PENDING' ? 'Awaiting Owner Response' : displayed.DealStatus === 'WAITING_FOR_OTHER_USER' ? 'Waiting for Other User' : ownerConfirmedDeal ? 'Accepted · book reserved' : displayed.DealStatus === 'DECLINED' ? 'Declined · book remains available' : displayed.DealStatus === 'UNAVAILABLE' ? 'Book unavailable' : displayed.DealStatus === 'AWAITING_BUYER_CONFIRMATION' ? 'Awaiting buyer confirmation' : displayed.DealStatus === 'CONFIRMED' ? 'Buyer confirmed completion' : displayed.DealStatus === 'DISPUTED' ? 'Buyer reported an issue' : displayed.DealStatus === 'COMPLETED_SOLD' ? 'Completed · sold' : displayed.DealStatus === 'COMPLETED_EXCHANGED' ? 'Completed · exchanged' : displayed.DealStatus === 'RELEASED' ? 'Reservation released' : 'Unavailable'}</p>{displayed.DealFollowUpStatus === 'URGENT_UPDATE_REQUIRED' && <p className="text-xs font-medium text-red-700 mt-1">Urgent: please update this deal status.</p>}</div>
                  {ownerConfirmedDeal && displayed.OwnerID === user?.UserID && !isExchangeChat && <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={actionBusy} onClick={() => submitDeal('RELEASE')}>Make Available Again</Button></div>}
                </div>}
              </div>}
              {isExchangeChat && displayed?.OfferedBookTitle && <div className="rounded-2xl border border-orange/30 bg-white p-3 sm:p-4 shadow-sm"><p className="text-[10px] font-semibold uppercase tracking-wide text-charcoal/55 mb-2">Requester&apos;s exchange offer</p><div className="flex gap-3"><BookCover imageURL={displayed.OfferedBookImage} alt={displayed.OfferedBookTitle} className="w-14 h-20 rounded-lg object-cover bg-sage shrink-0" /><div className="min-w-0"><p className="font-medium text-sm text-charcoal">{displayed.OfferedBookTitle}</p><p className="text-xs text-charcoal/55">by {displayed.OfferedBookAuthor || 'Unknown author'} · {displayed.OfferedBookCondition || 'Condition not set'}</p>{displayed.OfferDescription && <p className="text-xs text-charcoal/70 mt-2 whitespace-pre-wrap">{displayed.OfferDescription}</p>}</div></div></div>}
              {displayed && displayed.RequesterID === user?.UserID && <div className="rounded-2xl border border-forest/20 bg-white p-4 shadow-sm">
                <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-forest"><LockKeyhole className="w-3.5 h-3.5" />SwapShelf System</div>
                <p className="mt-2 text-sm text-charcoal">I&apos;m interested, start deal.</p>
              </div>}
              {displayed?.DealStatus === 'PENDING' && (displayed.OwnerID === user?.UserID
                ? <div className="rounded-2xl border border-orange/40 bg-orange/10 p-4 shadow-sm">
                    <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-charcoal"><LockKeyhole className="w-3.5 h-3.5" />SwapShelf System · Owner confirmation</div>
                    <p className="mt-2 text-sm text-charcoal">{isExchangeChat ? 'Would you like to accept this book exchange offer?' : 'Is this book available for purchase?'}</p>
                    <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" disabled={actionBusy} onClick={() => submitDeal('YES')}>YES</Button><Button size="sm" variant="outline" disabled={actionBusy} onClick={() => submitDeal('NO')}>NO</Button></div>
                  </div>
                : <div className="rounded-2xl border border-orange/30 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-charcoal/60"><LockKeyhole className="w-3.5 h-3.5" />SwapShelf System</div><p className="mt-2 text-sm text-charcoal">Your deal request has been sent. Waiting for the owner to confirm availability.</p></div>)}
              {displayed?.OwnerResponse === 'YES' && <div className="rounded-2xl border border-forest/20 bg-forest/5 p-4 shadow-sm"><div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-forest"><LockKeyhole className="w-3.5 h-3.5" />SwapShelf System · Accepted</div><p className="mt-2 text-sm text-charcoal">{isExchangeChat ? 'The owner accepted the exchange offer. Both books are reserved. You can now message each other.' : 'The owner accepted your purchase request. The book is reserved. You can now message each other.'}</p>{displayed.ReservationDate && <p className="mt-2 text-[10px] text-charcoal/45">Accepted {formatDate(displayed.OwnerResponseAt || displayed.ReservationDate)}</p>}</div>}
              {displayed?.OwnerResponse === 'NO' && <div className="rounded-2xl border border-red-200 bg-red-50 p-4 shadow-sm"><div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-red-700"><LockKeyhole className="w-3.5 h-3.5" />SwapShelf System · Declined</div><p className="mt-2 text-sm text-charcoal">The owner declined this {isExchangeChat ? 'exchange offer' : 'purchase request'}. The book remains available and messaging is disabled for this deal.</p></div>}
              {displayed?.OwnerResponse === 'UNAVAILABLE' && <div className="rounded-2xl border border-charcoal/15 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-charcoal/60"><LockKeyhole className="w-3.5 h-3.5" />SwapShelf System</div><p className="mt-2 text-sm text-charcoal">This book is no longer available because another deal was confirmed.</p></div>}
              {hasOlder && <div className="text-center"><Button variant="outline" size="sm" loading={loadingOlder} disabled={loadingOlder} onClick={loadOlder}>Load earlier messages</Button></div>}
              {chatLoading ? <div className="space-y-3"><div className="h-14 w-2/3 rounded-2xl bg-sage/60 animate-pulse" /><div className="h-14 w-1/2 ml-auto rounded-2xl bg-sage/60 animate-pulse" /></div>
                : shownMessages.length ? shownMessages.map((message) => {
                  const own = message.SenderID === user?.UserID
                  return <div key={message.MessageID} className={`flex ${own ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[88%] sm:max-w-[75%] rounded-2xl px-4 py-2.5 shadow-sm ${own ? 'bg-forest text-white rounded-br-md' : 'bg-white text-charcoal border border-charcoal/10 rounded-bl-md'}`}><p className="text-sm whitespace-pre-wrap break-words">{message.Message || message.MessageText}</p><div className="flex items-center justify-end gap-1 mt-1 text-[10px] opacity-65"><span>{formatDate(message.CreatedAt)}</span>{own && <span>{message.IsRead ? '· Read' : '· Sent'}</span>}</div></div></div>
                }) : <div className="text-center text-sm text-charcoal/45 py-10">Start the conversation.</div>}
              <div ref={bottom} />
            </div>
            {canMessage ? <form onSubmit={submit} className="p-3 sm:p-4 border-t border-charcoal/10 bg-white flex items-end gap-2">
              <label className="flex-1 text-xs text-charcoal/55">Message<textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={3000} rows={2} placeholder="Write a message…" className="mt-1 w-full resize-none rounded-xl border border-charcoal/10 bg-cream px-3 py-2.5 text-sm text-charcoal focus:outline-none focus:ring-2 focus:ring-forest" /></label>
              {isExchangeChat && <Button type="button" variant="outline" onClick={openOfferPicker} aria-label="Choose one of my books to offer" className="shrink-0" title="Offer one of my books"><BookPlus className="w-4 h-4" /></Button>}
              <Button type="submit" disabled={!text.trim() || sending || !displayed || displayed.Status !== 'ACCEPTED'} loading={sending} aria-label="Send message"><Send className="w-4 h-4" /></Button>
            </form> : <div className="p-3 sm:p-4 border-t border-charcoal/10 bg-white text-center text-sm text-charcoal/60">{displayed?.DealStatus === 'PENDING' ? 'Awaiting Owner Response. Your request is waiting for the owner.' : displayed?.DealStatus === 'DECLINED' || displayed?.DealStatus === 'UNAVAILABLE' ? 'This deal is closed. Messaging is disabled.' : 'Start a deal request to message the owner.'}</div>}
          </>}
  </div>

  return <div className="container-page py-4 sm:py-6 flex-1 min-h-0">
    <Card className="h-[calc(100svh-8.5rem)] min-h-[480px] max-h-[900px] overflow-hidden grid grid-cols-1 md:grid-cols-[320px_minmax(0,1fr)]">
      <aside className={`${id ? 'hidden md:flex' : 'flex'} min-h-0 flex-col border-r border-charcoal/10`}>{conversationList}</aside>
      <section className={`${id ? 'flex' : 'hidden md:flex'} min-h-0 flex-col`}>{chatPane}</section>
    </Card>
    <Link to="/connections" className="inline-block mt-3 text-xs text-charcoal/45 hover:text-forest">Manage connections and requests</Link>

    {offerOpen && (
      <div className="fixed inset-0 z-[80] bg-charcoal/55 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOfferOpen(false) }}>
        <section role="dialog" aria-modal="true" aria-labelledby="offer-book-title" className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-3xl bg-white shadow-card">
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-white/95 border-b border-charcoal/10 p-5">
            <div><h2 id="offer-book-title" className="font-serif font-bold text-xl text-charcoal">Offer one of your books</h2><p className="text-sm text-charcoal/55">Pick a book to add it to your message. You can edit before sending.</p></div>
            <button type="button" onClick={() => setOfferOpen(false)} aria-label="Close book offer" className="p-2 rounded-xl hover:bg-cream"><X className="w-5 h-5" /></button>
          </div>
          <div className="p-5 space-y-3">
            {offerLoading ? <div className="space-y-3"><div className="h-20 rounded-2xl bg-sage/60 animate-pulse" /><div className="h-20 rounded-2xl bg-sage/60 animate-pulse" /></div>
              : offerError ? <div className="rounded-2xl border border-red-200 bg-red-50 p-4"><p className="text-sm text-red-700">{offerError}</p><Button size="sm" variant="outline" className="mt-3" onClick={openOfferPicker}>Try again</Button></div>
                : offeredBooks.length ? offeredBooks.map((book) => (
                  <button key={book.BookID} type="button" onClick={() => shareOfferedBook(book)} className="w-full flex items-center gap-3 p-3 rounded-2xl border border-charcoal/10 text-left hover:border-forest/40 hover:bg-cream transition-colors">
                    <BookCover imageURL={book.ImageURL} alt={book.Title} className="w-12 h-16 rounded-lg object-cover bg-sage shrink-0" />
                    <span className="min-w-0 flex-1"><span className="block font-medium text-sm text-charcoal truncate">{book.Title}</span><span className="block text-xs text-charcoal/55 truncate">{book.Author} · {book.Condition} · {book.ListingType}</span></span>
                  </button>
                )) : <div className="rounded-2xl border border-charcoal/10 p-5 text-center"><p className="font-medium text-charcoal">No available books to offer</p><p className="text-sm text-charcoal/55 mt-1">Add a book to your shelf first, then share it here.</p><Link to="/add-book" className="inline-block mt-3 text-sm font-medium text-forest hover:underline">Add a book</Link></div>}
          </div>
        </section>
      </div>
    )}
  </div>
}
