import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Send } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { getMessages, getMyConnections, markMessagesRead, sendMessage } from '../api/endpoints'
import { toList } from '../utils/normalize'
import Card from '../components/common/Card'
import Button from '../components/common/Button'
import Input from '../components/common/Input'
import { useToast } from '../components/common/Toast'

const Toast = useToast

export default function ConnectionChat() {
  const { id } = useParams()
  const { user, userToken } = useAuth()
  const toast = Toast()
  const [connection, setConnection] = useState(null)
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const bottom = useRef(null)

  const refresh = useCallback(async () => {
    try {
      const [list, chat] = await Promise.all([getMyConnections(userToken), getMessages(userToken, id, 1, 100)])
      setConnection(toList(list, ['connections']).find((c) => c.ConnectionID === id) || null)
      setMessages(toList(chat, ['messages']))
      if (toList(chat, ['messages']).some((m) => m.ReceiverID === user?.UserID && !m.IsRead)) {
        await markMessagesRead({ token: userToken, connectionId: id })
      }
    } catch (err) { toast.error(err.message || 'Chat is only available for accepted requests') }
    finally { setLoading(false) }
  }, [userToken, id, user?.UserID])

  useEffect(() => {
    refresh()
    const timer = window.setInterval(refresh, 5000)
    return () => window.clearInterval(timer)
  }, [refresh])

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  const submit = async (event) => {
    event.preventDefault()
    if (!text.trim() || sending) return
    setSending(true)
    try { await sendMessage({ token: userToken, connectionId: id, messageText: text.trim() }); setText(''); await refresh() }
    catch (err) { toast.error(err.message || 'Message could not be sent') }
    finally { setSending(false) }
  }

  return <div className="container-page py-8 max-w-3xl">
    <Link to="/connections" className="inline-flex items-center text-sm text-forest mb-4"><ArrowLeft className="w-4 h-4 mr-1" />All connections</Link>
    <Card className="overflow-hidden">
      <div className="p-4 border-b border-charcoal/10"><h1 className="font-serif font-semibold text-lg">{connection?.WantedBookTitle || 'Private chat'}</h1><p className="text-xs text-charcoal/50">{connection ? `With ${connection.OwnerID === user?.UserID ? connection.RequesterName : connection.OwnerName}` : 'Messages are private to the two connected users.'}</p></div>
      <div className="h-[55vh] min-h-72 overflow-y-auto p-4 space-y-3 bg-cream/50">
        {loading ? <p className="text-sm text-charcoal/50">Loading chat…</p> : messages.map((m) => <div key={m.MessageID} className={`flex ${m.SenderID === user?.UserID ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${m.SenderID === user?.UserID ? 'bg-forest text-white' : 'bg-white text-charcoal border border-charcoal/10'}`}><p className="text-xs opacity-70 mb-1">{m.SenderID === user?.UserID ? 'You' : m.SenderName}</p><p className="text-sm whitespace-pre-wrap break-words">{m.MessageText}</p><p className="text-[10px] opacity-60 mt-1">{m.CreatedAt}</p></div></div>)}
        {!loading && messages.length === 0 && <p className="text-center text-sm text-charcoal/45 py-12">Start the conversation.</p>}
        <div ref={bottom} />
      </div>
      <form onSubmit={submit} className="p-4 flex gap-2 items-end"><Input label="Message" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message…" maxLength={2000} /><Button type="submit" disabled={!text.trim() || sending} loading={sending} aria-label="Send message"><Send className="w-4 h-4" /></Button></form>
    </Card>
  </div>
}
