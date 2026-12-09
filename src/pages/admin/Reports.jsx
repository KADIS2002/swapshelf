import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { getAllReports, updateReportStatus } from '../../api/endpoints'
import { useToast } from '../../components/common/Toast'
import Card from '../../components/common/Card'
import Skeleton from '../../components/common/Skeleton'
import EmptyState from '../../components/common/EmptyState'
import StatusBadge from '../../components/common/StatusBadge'
import { toList } from '../../utils/normalize'

const Toast = useToast

const REPORT_STATUSES = ['Pending', 'Reviewed', 'Resolved', 'Dismissed']

const AdminReports = () => {
  const { adminToken } = useAuth()
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('All')
  const [busyId, setBusyId] = useState(null)
  const toast = Toast()

  useEffect(() => {
    loadReports()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken])

  const loadReports = async () => {
    setLoading(true)
    try {
      const res = await getAllReports(adminToken)
      setReports(toList(res, ['reports']))
    } catch (err) {
      toast.error(err.message || 'Failed to load reports')
    } finally {
      setLoading(false)
    }
  }

  const handleStatusChange = async (reportId, currentStatus, newStatus) => {
    if (newStatus === currentStatus) return

    setBusyId(reportId)
    try {
      await updateReportStatus({
        token: adminToken,
        reportId,
        status: newStatus,
      })
      toast.success(`Report marked as ${newStatus}`)
      setReports((current) =>
        current.map((report) =>
          report.ReportID === reportId
            ? { ...report, Status: newStatus }
            : report,
        ),
      )
    } catch (err) {
      toast.error(err.message || 'Status update failed')
    } finally {
      setBusyId(null)
    }
  }

  const filtered =
    statusFilter === 'All'
      ? reports
      : reports.filter((report) => report.Status === statusFilter)

  if (loading) {
    return (
      <div>
        <h2 className="font-serif font-bold text-2xl text-charcoal mb-8">
          All Reports
        </h2>
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="w-full h-24" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h2 className="font-serif font-bold text-2xl text-charcoal">
            All Reports
          </h2>
          <p className="text-charcoal/50 text-sm">
            Review user-submitted reports
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-forest"
        >
          <option value="All">All Status</option>
          {REPORT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          type="books"
          title="No reports found"
          message="No reports match this status."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((report) => {
            const busy = busyId === report.ReportID

            return (
              <Card key={report.ReportID} className="p-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-charcoal">
                      Report #{report.ReportID}
                    </h3>
                    <p className="text-sm text-charcoal/60">
                      {report.ReportedByName || 'A user'} reported{' '}
                      {report.BookTitle || 'a book'}
                      {report.BookID ? ` (${report.BookID})` : ''}
                    </p>
                    <p className="text-sm text-charcoal/50 mt-1">
                      {report.Reason}
                    </p>
                    <p className="text-xs text-charcoal/45 mt-1">
                      {report.Date || 'Date unknown'}
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center items-end gap-3">
                    <StatusBadge status={report.Status} />
                    <select
                      value={report.Status}
                      disabled={busy}
                      onChange={(event) =>
                        handleStatusChange(
                          report.ReportID,
                          report.Status,
                          event.target.value,
                        )
                      }
                      className="rounded-xl border border-charcoal/10 bg-cream text-charcoal px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest disabled:opacity-50"
                    >
                      {REPORT_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default AdminReports
