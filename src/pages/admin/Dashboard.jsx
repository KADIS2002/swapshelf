import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { getDashboardStats } from '../../api/endpoints'
import { useToast } from '../../components/common/Toast'
import {
  Book,
  FileText,
  MessageCircle,
  Users,
} from 'lucide-react'
import Card from '../../components/common/Card'
import Button from '../../components/common/Button'
import { toObject } from '../../utils/normalize'

const Toast = useToast

const statCards = [
  {
    label: 'Total Users',
    icon: Users,
    key: 'users',
    subKey: 'total',
    color: 'text-forest',
    bg: 'bg-forest/10',
  },
  {
    label: 'Total Books',
    icon: Book,
    key: 'books',
    subKey: 'total',
    color: 'text-charcoal',
    bg: 'bg-charcoal/10',
  },
  {
    label: 'Connections',
    icon: MessageCircle,
    key: 'connections',
    subKey: 'total',
    color: 'text-forest',
    bg: 'bg-forest/10',
  },
  {
    label: 'Reports',
    icon: FileText,
    key: 'reports',
    subKey: 'total',
    color: 'text-charcoal',
    bg: 'bg-charcoal/10',
  },
]

const quickActions = [
  { label: 'Approve Pending Books', to: '/admin/books' },
  { label: 'Review Reports', to: '/admin/reports' },
  { label: 'View All Users', to: '/admin/users' },
]

const AdminDashboard = () => {
  const { adminToken } = useAuth()
  const navigate = useNavigate()
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const toast = Toast()

  useEffect(() => {
    loadStats()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken])

  const loadStats = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)

    try {
      const res = await getDashboardStats(adminToken)
      setStats(toObject(res))
    } catch (err) {
      toast.error(err.message || 'Failed to load dashboard stats')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  if (loading) {
    return (
      <div>
        <h2 className="font-serif font-bold text-2xl text-charcoal mb-8">
          Dashboard
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {Array.from({ length: 6 }).map((_, index) => (
            <Card key={index} className="p-6">
              <SkeletonRect className="h-8 w-32 mb-4" />
              <SkeletonRect className="h-10 w-full" />
            </Card>
          ))}
        </div>
      </div>
    )
  }

  const data = stats || {}

  return (
    <div>
      <div className="flex items-center justify-between mb-8 gap-4">
        <div>
          <h2 className="font-serif font-bold text-2xl text-charcoal">
            Dashboard
          </h2>
          <p className="text-charcoal/50 text-sm">
            Marketplace overview and moderation shortcuts
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => loadStats(true)}
          loading={refreshing}
          disabled={refreshing}
        >
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
        {statCards.map((card) => {
          const section = data[card.key]
          const rawValue = section ? section[card.subKey] : 0
          const value = Number(rawValue) || 0
          const Icon = card.icon

          return (
            <Card key={card.label} className="p-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <p className="text-sm text-charcoal/60 font-sans">
                    {card.label}
                  </p>
                  <h3 className="font-serif font-bold text-2xl text-charcoal">
                    {value}
                  </h3>
                </div>
                <div
                  className={`w-10 h-10 rounded-xl ${card.bg} flex items-center justify-center`}
                >
                  <Icon className={`w-5 h-5 ${card.color}`} />
                </div>
              </div>
              {card.key === 'users' && section?.byRole && (
                <p className="text-xs text-charcoal/50 font-sans">
                  Admins: {section.byRole.Admin || 0} • Users:{' '}
                  {section.byRole.User || 0}
                </p>
              )}
              {card.key === 'books' && section?.byStatus && (
                <p className="text-xs text-charcoal/50 font-sans">
                  Available: {section.byStatus.Available || 0} • Pending:{' '}
                  {section.byStatus.Pending || 0}
                </p>
              )}
            </Card>
          )
        })}
      </div>

      <Card>
        <div className="p-6 border-b border-charcoal/5">
          <h3 className="font-serif font-semibold text-lg text-charcoal">
            Quick Actions
          </h3>
        </div>
        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {quickActions.map((action) => (
            <Button
              key={action.to + action.label}
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => navigate(action.to)}
            >
              {action.label}
            </Button>
          ))}
        </div>
      </Card>
    </div>
  )
}

function SkeletonRect({ className }) {
  return <div className={`animate-pulse bg-sage rounded ${className}`} />
}

export default AdminDashboard
