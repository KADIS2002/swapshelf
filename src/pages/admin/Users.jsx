import { useEffect, useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { getAllUsers, updateUserStatus } from '../../api/endpoints'
import { useToast } from '../../components/common/Toast'
import Card from '../../components/common/Card'
import Skeleton from '../../components/common/Skeleton'
import EmptyState from '../../components/common/EmptyState'
import Button from '../../components/common/Button'
import StatusBadge from '../../components/common/StatusBadge'
import { Search, User as UserIcon } from 'lucide-react'
import { toList } from '../../utils/normalize'

const Toast = useToast

const AdminUsers = () => {
  const { adminToken, admin } = useAuth()
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [busyId, setBusyId] = useState(null)
  const toast = Toast()

  useEffect(() => {
    loadUsers()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken])

  const loadUsers = async () => {
    setLoading(true)
    try {
      const res = await getAllUsers(adminToken)
      setUsers(toList(res, ['users']))
    } catch (err) {
      toast.error(err.message || 'Failed to load users')
    } finally {
      setLoading(false)
    }
  }

  const handleStatusChange = async (userId, currentStatus) => {
    const newStatus = currentStatus === 'Active' ? 'Blocked' : 'Active'
    const verb = newStatus === 'Blocked' ? 'block' : 'unblock'

    if (
      !window.confirm(`Are you sure you want to ${verb} this user account?`)
    ) {
      return
    }

    setBusyId(userId)
    try {
      await updateUserStatus({ token: adminToken, userId, status: newStatus })
      toast.success(`User ${newStatus.toLowerCase()}`)
      setUsers((current) =>
        current.map((user) =>
          user.UserID === userId ? { ...user, Status: newStatus } : user,
        ),
      )
    } catch (err) {
      toast.error(err.message || 'Status update failed')
    } finally {
      setBusyId(null)
    }
  }

  const term = search.trim().toLowerCase()
  const filtered = users.filter((user) => {
    if (statusFilter !== 'All' && user.Status !== statusFilter) return false
    if (!term) return true
    return (
      String(user.Name || '')
        .toLowerCase()
        .includes(term) ||
      String(user.Email || '')
        .toLowerCase()
        .includes(term) ||
      String(user.UserID || '')
        .toLowerCase()
        .includes(term)
    )
  })

  if (loading) {
    return (
      <div>
        <h2 className="font-serif font-bold text-2xl text-charcoal mb-8">
          All Users
        </h2>
        <div className="space-y-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="w-full h-16" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-8">
        <div>
          <h2 className="font-serif font-bold text-2xl text-charcoal">
            All Users
          </h2>
          <p className="text-charcoal/50 text-sm">
            Manage user accounts and status
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-forest"
          >
            <option value="All">All Status</option>
            <option value="Active">Active</option>
            <option value="Blocked">Blocked</option>
          </select>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-charcoal/40" />
            <input
              placeholder="Search users..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full sm:w-64 rounded-xl border border-charcoal/10 bg-cream text-charcoal px-4 py-2.5 pl-10 text-base focus:outline-none focus:ring-2 focus:ring-forest"
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          type="users"
          title="No users found"
          message="Try adjusting your search or status filter."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((user) => {
            const isSelf = admin && admin.UserID === user.UserID

            return (
              <Card key={user.UserID} className="p-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-sage rounded-full flex items-center justify-center shrink-0">
                      <UserIcon className="w-5 h-5 text-forest" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-charcoal flex items-center gap-2">
                        {user.Name || 'Unnamed user'}
                        {user.Role === 'Admin' && (
                          <span className="text-[10px] uppercase tracking-wide bg-forest/10 text-forest px-2 py-0.5 rounded">
                            Admin
                          </span>
                        )}
                      </h3>
                      <p className="text-sm text-charcoal/60">
                        {user.Email || 'No email'}
                      </p>
                      <p className="text-xs text-charcoal/40">
                        {user.UserID}
                        {user.District ? ` • ${user.District}` : ''}
                        {user.JoinedDate ? ` • Joined ${user.JoinedDate}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={user.Status} />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        handleStatusChange(user.UserID, user.Status)
                      }
                      loading={busyId === user.UserID}
                      disabled={busyId === user.UserID || isSelf}
                      title={
                        isSelf
                          ? 'You cannot change your own account status'
                          : undefined
                      }
                    >
                      {user.Status === 'Active' ? 'Block' : 'Unblock'}
                    </Button>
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

export default AdminUsers
