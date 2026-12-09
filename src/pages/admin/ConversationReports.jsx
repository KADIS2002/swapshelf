import { useCallback, useEffect, useState } from 'react'
import { Flag, ShieldAlert } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { getReportedConversation, getReportedConversations, resolveConversationReport } from '../../api/endpoints'
import { useToast } from '../../components/common/Toast'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import { toList, toObject } from '../../utils/normalize'

const Toast = useToast

export default function ConversationReports() {
  const { adminToken } = useAuth()
  const toast = Toast()
  const [reports, setReports] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [details, setDetails] = useState(null)
  const [resolution, setResolution] = useState('KEEP_OPEN')
  const [adminNote, setAdminNote] = useState('')
  const [busy, setBusy] = useState(false)

  const loadReports = useCallback(async () => {
    try {
      const rows = toList(await getReportedConversations(adminToken), ['reports'])
      setReports(rows)
      if (selectedId && rows.some((r) => r.ReportID === selectedId)) return
      const first = rows.find((r) => r.Status === 'PENDING')
      setSelectedId(first?.ReportID || '')
    } catch (err) { toast.error(err.message || 'Could not load reports') }
  }, [adminToken, selectedId])

  useEffect(() => { loadReports() }, [loadReports])

  useEffect(() => {
    if (!selectedId) { setDetails(null); return }
    getReportedConversation(adminToken, selectedId)
      .then((data) => setDetails(toObject(data)))
      .catch((err) => toast.error(err.message || 'Could not load reported conversation'))
  }, [adminToken, selectedId])

  const resolve = async () => {
    if (!selectedId || busy) return
    setBusy(true)
    try {
      await resolveConversationReport({ token: adminToken, reportId: selectedId, resolution, adminNote })
      toast.success('Report reviewed')
      setDetails(null)
      setAdminNote('')
      await loadReports()
    } catch (err) { toast.error(err.message || 'Could not resolve report') }
    finally { setBusy(false) }
  }

  return <div>
    <div className="flex items-center gap-3 mb-6"><ShieldAlert className="w-6 h-6 text-forest" /><div><h1 className="font-serif font-bold text-2xl text-charcoal">Conversation reports</h1><p className="text-sm text-charcoal/55">Private messages are shown only for a conversation with a submitted report.</p></div></div>
    <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5 items-start">
      <div className="space-y-3">{reports.length === 0 ? <Card className="p-5 text-sm text-charcoal/55">No conversation reports.</Card> : reports.map((r) => <button key={r.ReportID} onClick={() => setSelectedId(r.ReportID)} className={`w-full text-left rounded-2xl border p-4 ${selectedId === r.ReportID ? 'border-forest bg-sage/30' : 'border-charcoal/10 bg-white'}`}><div className="flex justify-between gap-2"><strong className="text-sm">{r.Reason}</strong><span className="text-xs">{r.Status}</span></div><p className="text-xs text-charcoal/55 mt-1">{r.BookTitle}</p><p className="text-xs text-charcoal/45 mt-1">Reported by {r.ReporterName} • {r.CreatedAt}</p></button>)}</div>
      {!details ? <Card className="p-8 text-sm text-charcoal/55">Select a report to review.</Card> : <div className="space-y-4">
        <Card className="p-5"><div className="flex gap-2 items-center mb-2"><Flag className="w-4 h-4 text-orange" /><h2 className="font-semibold">{details.report.Reason}</h2><span className="text-xs text-charcoal/50">{details.report.Status}</span></div><p className="text-sm text-charcoal/65">{details.report.Details || 'No additional details provided.'}</p><p className="text-xs text-charcoal/45 mt-2">{details.connection.BookTitle} · {details.connection.RequesterName} and {details.connection.OwnerName}</p></Card>
        <Card className="p-5"><h2 className="font-serif font-semibold mb-3">Reported conversation</h2><div className="max-h-96 overflow-y-auto space-y-3">{details.messages?.length ? details.messages.map((m) => <div key={m.MessageID} className="rounded-xl border border-charcoal/10 p-3"><p className="text-xs text-charcoal/45 mb-1">{m.SenderName} · {m.CreatedAt}</p><p className="text-sm whitespace-pre-wrap break-words">{m.MessageText}</p></div>) : <p className="text-sm text-charcoal/50">No chat messages were sent.</p>}</div></Card>
        {details.report.Status === 'PENDING' && <Card className="p-5 space-y-3"><label className="block text-sm font-medium">Resolution<select value={resolution} onChange={(e) => setResolution(e.target.value)} className="mt-1 w-full rounded-xl border border-charcoal/10 bg-cream px-3 py-2"><option value="KEEP_OPEN">Keep conversation open</option><option value="CLOSE">Close conversation</option><option value="BLOCK">Block conversation</option></select></label><label className="block text-sm font-medium">Moderator note<textarea value={adminNote} onChange={(e) => setAdminNote(e.target.value)} maxLength={1000} rows={3} className="mt-1 w-full rounded-xl border border-charcoal/10 bg-cream px-3 py-2 text-sm" /></label><Button loading={busy} disabled={busy} onClick={resolve}>Save review</Button></Card>}
      </div>}
    </div>
  </div>
}
