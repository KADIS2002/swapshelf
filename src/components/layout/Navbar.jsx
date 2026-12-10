import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Bell, BookOpen, Home, LogOut, Menu, MessageCircle, ShoppingBag, User, X } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import NotificationBell from './NotificationBell'
import { getMyConversations } from '../../api/endpoints'
import { toList } from '../../utils/normalize'

const Navbar = () => {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { user, userToken, adminToken, logoutUser, logoutAdmin } = useAuth()
  const [unreadMessages, setUnreadMessages] = useState(0)

  const isAdminArea = location.pathname.startsWith('/admin')

  useEffect(() => {
    setOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!userToken) { setUnreadMessages(0); return undefined }
    let active = true
    const refreshUnread = async () => {
      try {
        const rows = toList(await getMyConversations(userToken), ['conversations'])
        if (active) setUnreadMessages(rows.reduce((sum, row) => sum + (Number(row.UnreadCount) || 0), 0))
      } catch { /* Keep the navbar quiet; the Messages page shows API errors. */ }
    }
    refreshUnread()
    const timer = window.setInterval(refreshUnread, 30000)
    return () => { active = false; window.clearInterval(timer) }
  }, [userToken])

  const handleLogout = () => {
    setOpen(false)

    if (isAdminArea && adminToken) {
      logoutAdmin()
      navigate('/admin/login')
      return
    }

    logoutUser()

    if (userToken) {
      navigate('/login')
    } else if (adminToken) {
      logoutAdmin()
      navigate('/admin/login')
    }
  }

  const linkClass = (path) =>
    (path === '/' ? location.pathname === '/' : location.pathname === path || location.pathname.startsWith(`${path}/`))
      ? 'text-forest font-medium font-sans text-sm'
      : 'text-charcoal/60 hover:text-forest transition-colors font-sans text-sm'

  return (
    <>
      <nav className="sticky top-0 z-50 bg-white/80 backdrop-blur-md border-b border-charcoal/5">
        <div className="container-page flex items-center justify-between h-16">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-8 h-8 bg-forest rounded-lg flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-white" />
            </div>
            <span className="flex flex-col"><span className="font-serif font-bold text-xl text-charcoal tracking-tight leading-tight">SwapShelf</span><span className="hidden sm:block text-[10px] text-charcoal/45">Give Books a Second Chapter.</span></span>
          </Link>

          <div className="hidden md:flex items-center gap-6">
            <Link to="/" className={linkClass('/')}>Home</Link>
            <Link to="/books" className={linkClass('/books')}>
              Browse Books
            </Link>

            {userToken && (
              <>
                <Link to="/my-books" className={linkClass('/my-books')}>
                  My Listings
                </Link>
                <Link to="/my-deals" className={linkClass('/my-deals')}>
                  My Deals
                </Link>
                <Link to="/connections" className={linkClass('/connections')}>
                  My Connections
                </Link>
                <Link to="/messages" className={`${linkClass('/messages')} inline-flex items-center gap-1.5`}>
                  Messages
                  {unreadMessages > 0 && <span className="min-w-5 h-5 rounded-full bg-forest text-white text-[10px] flex items-center justify-center px-1">{unreadMessages > 99 ? '99+' : unreadMessages}</span>}
                </Link>
                <Link to="/notifications" className={linkClass('/notifications')}>
                  Notifications
                </Link>
                <Link to="/profile" className={linkClass('/profile')}>
                  {user?.Name ? user.Name.split(' ')[0] : 'Profile'}
                </Link>
              </>
            )}

            {adminToken && (
              <Link
                to="/admin/dashboard"
                className="text-charcoal/60 hover:text-forest transition-colors font-sans text-sm"
              >
                Admin
              </Link>
            )}

            {userToken || adminToken ? (
              <>
                {userToken && <NotificationBell />}
                <button
                  onClick={handleLogout}
                  className="text-charcoal/60 hover:text-red-600 transition-colors"
                  title="Log out"
                  aria-label="Log out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className={linkClass('/login')}>
                  Login
                </Link>
                <Link
                  to="/register"
                  className="bg-forest text-white px-5 py-2 rounded-xl font-medium text-sm hover:bg-forest/90 transition-colors"
                >
                  Join
                </Link>
              </>
            )}
          </div>

          <div className="md:hidden flex items-center gap-2">
            {userToken && <NotificationBell />}
            <button
              type="button"
              className="text-charcoal"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="w-6 h-6" />
            </button>
          </div>
        </div>
      </nav>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="fixed inset-y-0 right-0 z-[70] w-full max-w-xs bg-white shadow-card border-l border-charcoal/5"
            >
              <div className="flex items-center justify-between p-6 border-b border-charcoal/5">
                <Link to="/" onClick={() => setOpen(false)} className="flex items-center gap-2">
                  <div className="w-7 h-7 bg-forest rounded-lg flex items-center justify-center">
                    <BookOpen className="w-4 h-4 text-white" />
                  </div>
                  <span className="font-serif font-bold text-lg text-charcoal">
                    SwapShelf
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="text-charcoal/60 hover:text-charcoal"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <Link to="/" onClick={() => setOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-charcoal/70 hover:bg-sage hover:text-forest transition-colors font-sans text-sm"><Home className="w-4 h-4" />Home</Link>
                <Link
                  to="/books"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-charcoal/70 hover:bg-sage hover:text-forest transition-colors font-sans text-sm"
                >
                  <BookOpen className="w-4 h-4" /> Browse Books
                </Link>

                {userToken && (
                  <>
                    <Link
                      to="/my-books"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-charcoal/70 hover:bg-sage hover:text-forest transition-colors font-sans text-sm"
                    >
                      <ShoppingBag className="w-4 h-4" /> My Listings
                    </Link>
                    <Link
                      to="/my-deals"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-charcoal/70 hover:bg-sage hover:text-forest transition-colors font-sans text-sm"
                    >
                      <ShoppingBag className="w-4 h-4" /> My Deals
                    </Link>
                    <Link
                      to="/connections"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-charcoal/70 hover:bg-sage hover:text-forest transition-colors font-sans text-sm"
                    >
                      <MessageCircle className="w-4 h-4" /> My Connections
                    </Link>
                    <Link to="/messages" onClick={() => setOpen(false)} className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-charcoal/70 hover:bg-sage hover:text-forest transition-colors font-sans text-sm"><span className="flex items-center gap-3"><MessageCircle className="w-4 h-4" />Messages</span>{unreadMessages > 0 && <span className="rounded-full bg-forest text-white text-[10px] px-1.5 py-0.5">{unreadMessages}</span>}</Link>
                    <Link
                      to="/notifications"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-charcoal/70 hover:bg-sage hover:text-forest transition-colors font-sans text-sm"
                    >
                      <Bell className="w-4 h-4" /> Notifications
                    </Link>
                    <Link
                      to="/profile"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-charcoal/70 hover:bg-sage hover:text-forest transition-colors font-sans text-sm"
                    >
                      <User className="w-4 h-4" /> Profile
                    </Link>
                  </>
                )}

                {adminToken && (
                  <Link
                    to="/admin/dashboard"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-charcoal/70 hover:bg-sage hover:text-forest transition-colors font-sans text-sm"
                  >
                    <User className="w-4 h-4" /> Admin Dashboard
                  </Link>
                )}

                {userToken || adminToken ? (
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-red-600 hover:bg-red-50 transition-colors font-sans text-sm"
                  >
                    <LogOut className="w-4 h-4" /> Logout
                  </button>
                ) : (
                  <div className="pt-2 border-t border-charcoal/5 space-y-3">
                    <Link
                      to="/login"
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-center px-3 py-2.5 rounded-xl border border-charcoal/20 text-charcoal font-medium font-sans text-sm"
                    >
                      Login
                    </Link>
                    <Link
                      to="/register"
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-center px-3 py-2.5 rounded-xl bg-forest text-white font-medium font-sans text-sm"
                    >
                      Join Free
                    </Link>
                  </div>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  )
}

export default Navbar
