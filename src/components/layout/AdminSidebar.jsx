import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Book,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FileText,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Users,
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'

const navItems = [
  { path: '/admin/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/admin/users', label: 'Users', icon: Users },
  { path: '/admin/books', label: 'Books', icon: Book },
  { path: '/admin/connections', label: 'WhatsApp connections', icon: MessageCircle },
  { path: '/admin/transactions', label: 'Transactions', icon: FileText },
  { path: '/admin/reports', label: 'Reports', icon: FileText },
]

const AdminSidebar = ({ collapsed, onToggle }) => {
  const location = useLocation()
  const navigate = useNavigate()
  const { logoutAdmin } = useAuth()

  const handleLogout = () => {
    logoutAdmin()
    navigate('/admin/login')
  }

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-40 bg-white border-r border-charcoal/5 shadow-card transition-all duration-300 ${
        collapsed ? 'w-16' : 'w-64'
      }`}
    >
      <div className="flex items-center justify-between h-16 px-3 border-b border-charcoal/5 gap-2">
        <Link to="/admin/dashboard" className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 bg-forest rounded-lg flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4 text-white" />
          </div>
          {!collapsed && (
            <span className="font-serif font-bold text-lg text-charcoal truncate">
              SwapShelf Admin
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={onToggle}
          className="text-charcoal/60 hover:text-charcoal shrink-0"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <ChevronRight className="w-5 h-5" />
          ) : (
            <ChevronLeft className="w-5 h-5" />
          )}
        </button>
      </div>

      <nav className="p-2 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon
          const isActive = location.pathname === item.path

          return (
            <Link
              key={item.path}
              to={item.path}
              title={collapsed ? item.label : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                collapsed ? 'justify-center' : ''
              } ${
                isActive
                  ? 'bg-forest text-white'
                  : 'text-charcoal/60 hover:bg-sage hover:text-forest'
              }`}
            >
              <Icon
                className={`w-5 h-5 shrink-0 ${
                  isActive ? 'text-white' : 'text-charcoal/40'
                }`}
              />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          )
        })}
      </nav>

      <div className="absolute bottom-0 left-0 right-0 p-2 border-t border-charcoal/5">
        <button
          type="button"
          onClick={handleLogout}
          title={collapsed ? 'Logout' : undefined}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-red-600 hover:bg-red-50 transition-colors text-sm font-medium ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && 'Logout'}
        </button>
      </div>
    </aside>
  )
}

export default AdminSidebar
