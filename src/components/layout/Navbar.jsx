import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Bell, BookOpen, Heart, Home, LogOut, Menu, MessageCircle, ShoppingBag, UserRound, X } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useWishlist } from '../../contexts/WishlistContext'

const Navbar = () => {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { userToken, adminToken, logoutUser, logoutAdmin } = useAuth()
  const { count: wishlistCount } = useWishlist()
  const [profileOpen, setProfileOpen] = useState(false)
  const profileMenuRef = useRef(null)
  const mobileProfileMenuRef = useRef(null)

  const isAdminArea = location.pathname.startsWith('/admin')

  useEffect(() => {
    setOpen(false)
    setProfileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!profileOpen) return undefined
    const closeOnOutsideClick = (event) => {
      if (!profileMenuRef.current?.contains(event.target) && !mobileProfileMenuRef.current?.contains(event.target)) setProfileOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setProfileOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [profileOpen])

  const handleLogout = () => {
    setOpen(false)
    setProfileOpen(false)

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

  const isActive = (path) =>
    path === '/' ? location.pathname === '/' : location.pathname === path || location.pathname.startsWith(`${path}/`)

  const linkClass = (path) =>
    isActive(path)
      ? 'whitespace-nowrap font-sans text-sm font-semibold text-primary'
      : 'whitespace-nowrap font-sans text-sm font-medium text-charcoal transition-colors duration-200 hover:text-primary'

  const iconClass = (path) =>
    `inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-200 ${
      isActive(path) ? 'bg-sage/70 text-primary' : 'text-charcoal/70 hover:bg-cream hover:text-primary'
    }`

  return (
    <>
      <nav className="sticky top-0 z-50 border-b border-charcoal/10 bg-[rgba(255,255,255,0.85)] backdrop-blur-[12px]">
        <div className="container-page flex h-[68px] items-center justify-between sm:h-[76px]">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white shadow-sm">
              <BookOpen className="h-5 w-5" />
            </span>
            <span className="font-serif text-xl font-bold leading-tight tracking-tight text-charcoal">SwapShelf</span>
          </Link>

          <div className="hidden items-center gap-5 xl:gap-7 lg:flex">
            <Link to="/" className={linkClass('/')}>Home</Link>
            <Link to="/books" className={linkClass('/books')}>
              Browse Books
            </Link>
            {userToken && (
              <>
                <Link to="/my-books" className={linkClass('/my-books')}>
                  My Listings
                </Link>
                <Link to="/connections" className={linkClass('/connections')}>
                  Connections
                </Link>
                <Link to="/notifications" className={linkClass('/notifications')}>
                  Notifications
                </Link>
              </>
            )}

            <Link to="/wishlist" className={`relative ${iconClass('/wishlist')}`} aria-label={`Wishlist${wishlistCount ? `, ${wishlistCount} saved books` : ''}`}>
              <Heart className="h-[19px] w-[19px]" strokeWidth={1.7}/>
              {wishlistCount > 0 && <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-white">{wishlistCount > 9 ? '9+' : wishlistCount}</span>}
            </Link>

            {userToken && <div className="relative" ref={profileMenuRef}>
              <button type="button" onClick={() => setProfileOpen((current) => !current)} aria-label="Open profile menu" aria-haspopup="menu" aria-expanded={profileOpen} className={`inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors duration-200 ${isActive('/profile') || profileOpen ? 'bg-sage/70 text-primary' : 'text-charcoal/70 hover:bg-cream hover:text-primary'}`}>
                <UserRound className="h-[19px] w-[19px]" strokeWidth={1.7}/>
              </button>
              <AnimatePresence>
                {profileOpen && <motion.div role="menu" initial={{ opacity: 0, y: -6, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: .98 }} transition={{ duration: .15 }} className="absolute right-0 top-[calc(100%+10px)] z-[80] w-48 origin-top-right rounded-2xl border border-charcoal/10 bg-white p-2 shadow-card">
                  <Link role="menuitem" to="/profile" onClick={() => setProfileOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-charcoal transition-colors hover:bg-cream hover:text-primary"><UserRound className="h-4 w-4"/>My Profile</Link>
                  <button role="menuitem" type="button" onClick={handleLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-charcoal/70 transition-colors hover:bg-cream hover:text-charcoal"><LogOut className="h-4 w-4"/>Logout</button>
                </motion.div>}
              </AnimatePresence>
            </div>}

            {userToken ? null : adminToken ? (
              <button
                onClick={handleLogout}
                className="text-charcoal/60 transition-colors hover:text-primary"
                title="Log out"
                aria-label="Log out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            ) : (
              <>
                <Link to="/login" className={linkClass('/login')}>
                  Login
                </Link>
                <Link
                  to="/register"
                  className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-[#1B3A2D] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-2"
                >
                  Join
                </Link>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 lg:hidden">
            <Link to="/wishlist" className={`relative ${iconClass('/wishlist')}`} aria-label={`Wishlist${wishlistCount ? `, ${wishlistCount} saved books` : ''}`}>
              <Heart className="h-[19px] w-[19px]" strokeWidth={1.7}/>
              {wishlistCount > 0 && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-white">{wishlistCount > 9 ? '9+' : wishlistCount}</span>}
            </Link>
            {userToken && <div className="relative" ref={mobileProfileMenuRef}>
              <button type="button" onClick={() => setProfileOpen((current) => !current)} aria-label="Open profile menu" aria-haspopup="menu" aria-expanded={profileOpen} className="flex h-10 w-10 items-center justify-center rounded-full text-charcoal/70 transition-colors hover:bg-cream hover:text-primary"><UserRound className="h-[19px] w-[19px]" strokeWidth={1.7}/></button>
              <AnimatePresence>
                {profileOpen && <motion.div role="menu" initial={{ opacity: 0, y: -6, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: .98 }} transition={{ duration: .15 }} className="absolute right-0 top-[calc(100%+10px)] z-[80] w-48 origin-top-right rounded-2xl border border-charcoal/10 bg-white p-2 shadow-card">
                  <Link role="menuitem" to="/profile" onClick={() => setProfileOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-charcoal transition-colors hover:bg-cream hover:text-primary"><UserRound className="h-4 w-4"/>My Profile</Link>
                  <button role="menuitem" type="button" onClick={handleLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-charcoal/70 transition-colors hover:bg-cream hover:text-charcoal"><LogOut className="h-4 w-4"/>Logout</button>
                </motion.div>}
              </AnimatePresence>
            </div>}
            <button
              type="button"
              className="flex h-10 w-10 items-center justify-center rounded-full text-charcoal/70 transition-colors hover:bg-cream hover:text-primary"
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
              className="fixed inset-0 z-[60] bg-charcoal/40"
              onClick={() => setOpen(false)}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="fixed inset-y-0 right-0 z-[70] w-full max-w-xs border-l border-charcoal/10 bg-white text-charcoal shadow-card"
            >
              <div className="flex items-center justify-between border-b border-charcoal/10 p-6">
                <Link to="/" onClick={() => setOpen(false)} className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
                    <BookOpen className="h-4 w-4" />
                  </span>
                  <span className="font-serif text-lg font-bold text-charcoal">
                    SwapShelf
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="text-charcoal/60 transition-colors hover:text-primary"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-2 p-6">
                <Link to="/" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-charcoal/75 transition-colors hover:bg-cream hover:text-primary"><Home className="h-4 w-4" />Home</Link>
                <Link
                  to="/books"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-charcoal/75 transition-colors hover:bg-cream hover:text-primary"
                >
                  <BookOpen className="w-4 h-4" /> Browse Books
                </Link>

                {userToken && (
                  <>
                    <Link to="/wishlist" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-charcoal/75 transition-colors hover:bg-cream hover:text-primary"><Heart className="h-4 w-4"/>Wishlist {wishlistCount > 0 && <span className="ml-auto rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-white">{wishlistCount}</span>}</Link>
                    <Link
                      to="/my-books"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-charcoal/75 transition-colors hover:bg-cream hover:text-primary"
                    >
                      <ShoppingBag className="w-4 h-4" /> My Listings
                    </Link>
                    <Link
                      to="/connections"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-charcoal/75 transition-colors hover:bg-cream hover:text-primary"
                    >
                      <MessageCircle className="w-4 h-4" /> Connections
                    </Link>
                    <Link
                      to="/notifications"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-charcoal/75 transition-colors hover:bg-cream hover:text-primary"
                    >
                      <Bell className="w-4 h-4" /> Notifications
                    </Link>
                    <Link
                      to="/profile"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-charcoal/75 transition-colors hover:bg-cream hover:text-primary"
                    >
                      <UserRound className="w-4 h-4" /> Profile
                    </Link>
                  </>
                )}

                {adminToken && (
                  <Link
                    to="/admin/dashboard"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-charcoal/75 transition-colors hover:bg-cream hover:text-primary"
                  >
                    <UserRound className="w-4 h-4" /> Admin Dashboard
                  </Link>
                )}

                {userToken || adminToken ? (
                  <button
                    onClick={handleLogout}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-charcoal/70 transition-colors hover:bg-cream hover:text-charcoal"
                  >
                    <LogOut className="w-4 h-4" /> Logout
                  </button>
                ) : (
                  <div className="mt-2 space-y-3 border-t border-charcoal/10 pt-4">
                    <Link
                      to="/login"
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-center rounded-full border border-charcoal/15 px-3 py-2.5 font-sans text-sm font-medium text-charcoal transition-colors hover:border-primary/40 hover:text-primary"
                    >
                      Login
                    </Link>
                    <Link
                      to="/register"
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-center rounded-full bg-primary px-3 py-2.5 font-sans text-sm font-semibold text-white transition-colors hover:bg-[#1B3A2D]"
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
