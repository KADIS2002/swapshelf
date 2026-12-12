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

  const linkClass = (path) =>
    (path === '/' ? location.pathname === '/' : location.pathname === path || location.pathname.startsWith(`${path}/`))
      ? 'text-gold font-medium font-sans text-sm'
      : 'text-white/80 hover:text-cream transition-colors duration-200 font-sans text-sm'

  return (
    <>
      <nav className="sticky top-0 z-50 px-3 pt-3 transition-all duration-300 sm:px-5 sm:pt-4">
        <div className="glass-header container-page flex h-[68px] items-center justify-between px-4 sm:h-[74px] sm:px-6">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gold shadow-sm">
              <BookOpen className="w-5 h-5 text-forest" />
            </div>
            <span className="font-serif font-bold text-xl tracking-tight leading-tight text-white">SwapShelf</span>
          </Link>

          <div className="hidden items-center gap-5 lg:flex">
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

            <Link to="/wishlist" className={`glass-nav-icon relative inline-flex h-10 w-10 items-center justify-center rounded-full ${linkClass('/wishlist')}`} aria-label={`Wishlist${wishlistCount ? `, ${wishlistCount} saved books` : ''}`}>
              <Heart className="h-[19px] w-[19px] transition-transform duration-200 group-hover:scale-110" strokeWidth={1.7}/>
              {wishlistCount > 0 && <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[9px] font-bold text-forest">{wishlistCount > 9 ? '9+' : wishlistCount}</span>}
            </Link>

            {userToken && <div className="relative" ref={profileMenuRef}>
              <button type="button" onClick={() => setProfileOpen((current) => !current)} aria-label="Open profile menu" aria-haspopup="menu" aria-expanded={profileOpen} className={`glass-nav-icon inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors ${location.pathname.startsWith('/profile') || profileOpen ? 'text-gold' : 'text-white/80 hover:text-cream'}`}>
                <UserRound className="h-[19px] w-[19px]" strokeWidth={1.7}/>
              </button>
              <AnimatePresence>
                {profileOpen && <motion.div role="menu" initial={{ opacity: 0, y: -6, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: .98 }} transition={{ duration: .15 }} className="absolute right-0 top-[calc(100%+10px)] z-[80] w-48 origin-top-right rounded-2xl border border-forest/10 bg-white p-2 shadow-card">
                  <Link role="menuitem" to="/profile" onClick={() => setProfileOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-forest transition-colors hover:bg-sage/60"><UserRound className="h-4 w-4"/>My Profile</Link>
                  <button role="menuitem" type="button" onClick={handleLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-charcoal/70 transition-colors hover:bg-red-50 hover:text-red-700"><LogOut className="h-4 w-4"/>Logout</button>
                </motion.div>}
              </AnimatePresence>
            </div>}

            {adminToken && (
              <Link
                to="/admin/dashboard"
                className="text-charcoal/60 hover:text-forest transition-colors font-sans text-sm"
              >
                Admin
              </Link>
            )}

            {adminToken && !userToken ? (
              <button
                onClick={handleLogout}
                className="text-white/75 transition-colors hover:text-gold"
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
                  className="rounded-xl border border-gold/50 bg-gold px-5 py-2 text-sm font-semibold text-forest transition-colors hover:bg-cream"
                >
                  Join
                </Link>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 lg:hidden">
            <Link to="/wishlist" className="glass-nav-icon group relative flex h-10 w-10 items-center justify-center rounded-full text-white/85" aria-label={`Wishlist${wishlistCount ? `, ${wishlistCount} saved books` : ''}`}>
              <Heart className="h-[19px] w-[19px] transition-transform duration-200 group-hover:scale-110 group-hover:text-gold" strokeWidth={1.7}/>
              {wishlistCount > 0 && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[9px] font-bold text-forest">{wishlistCount > 9 ? '9+' : wishlistCount}</span>}
            </Link>
            {userToken && <div className="relative" ref={mobileProfileMenuRef}>
              <button type="button" onClick={() => setProfileOpen((current) => !current)} aria-label="Open profile menu" aria-haspopup="menu" aria-expanded={profileOpen} className="glass-nav-icon flex h-10 w-10 items-center justify-center rounded-full text-white/85 transition hover:text-gold"><UserRound className="h-[19px] w-[19px]" strokeWidth={1.7}/></button>
              <AnimatePresence>
                {profileOpen && <motion.div role="menu" initial={{ opacity: 0, y: -6, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: .98 }} transition={{ duration: .15 }} className="absolute right-0 top-[calc(100%+10px)] z-[80] w-48 origin-top-right rounded-2xl border border-forest/10 bg-white p-2 shadow-card">
                  <Link role="menuitem" to="/profile" onClick={() => setProfileOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-forest transition-colors hover:bg-sage/60"><UserRound className="h-4 w-4"/>My Profile</Link>
                  <button role="menuitem" type="button" onClick={handleLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-charcoal/70 transition-colors hover:bg-red-50 hover:text-red-700"><LogOut className="h-4 w-4"/>Logout</button>
                </motion.div>}
              </AnimatePresence>
            </div>}
            <button
              type="button"
              className="glass-nav-icon flex h-10 w-10 items-center justify-center rounded-full text-white/85 transition hover:text-gold"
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
              className="fixed inset-y-0 right-0 z-[70] w-full max-w-xs border-l border-white/15 bg-forest/95 text-white shadow-card backdrop-blur-2xl"
            >
              <div className="flex items-center justify-between border-b border-white/10 p-6">
                <Link to="/" onClick={() => setOpen(false)} className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gold">
                    <BookOpen className="h-4 w-4 text-forest" />
                  </div>
                  <span className="font-serif text-lg font-bold text-white">
                    SwapShelf
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="text-white/70 hover:text-gold"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4 p-6">
                <Link to="/" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-gold"><Home className="h-4 w-4" />Home</Link>
                <Link
                  to="/books"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-gold"
                >
                  <BookOpen className="w-4 h-4" /> Browse Books
                </Link>

                {userToken && (
                  <>
                <Link to="/wishlist" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/80 transition hover:bg-white/10 hover:text-gold"><Heart className="h-4 w-4"/>Wishlist {wishlistCount > 0 && <span className="ml-auto rounded-full bg-gold px-2 py-0.5 text-xs font-semibold text-forest">{wishlistCount}</span>}</Link>
                    <Link
                      to="/my-books"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-gold"
                    >
                      <ShoppingBag className="w-4 h-4" /> My Listings
                    </Link>
                    <Link
                      to="/connections"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-gold"
                    >
                      <MessageCircle className="w-4 h-4" /> Connections
                    </Link>
                    <Link
                      to="/notifications"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-gold"
                    >
                      <Bell className="w-4 h-4" /> Notifications
                    </Link>
                    <Link
                      to="/profile"
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-gold"
                    >
                      <UserRound className="w-4 h-4" /> Profile
                    </Link>
                  </>
                )}

                {adminToken && (
                  <Link
                    to="/admin/dashboard"
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-white/80 transition-colors hover:bg-white/10 hover:text-gold"
                  >
                    <UserRound className="w-4 h-4" /> Admin Dashboard
                  </Link>
                )}

                {userToken || adminToken ? (
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 font-sans text-sm text-red-200 transition-colors hover:bg-red-500/15 hover:text-white"
                  >
                    <LogOut className="w-4 h-4" /> Logout
                  </button>
                ) : (
                  <div className="space-y-3 border-t border-white/10 pt-2">
                    <Link
                      to="/login"
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-center rounded-xl border border-white/20 px-3 py-2.5 font-sans text-sm font-medium text-white"
                    >
                      Login
                    </Link>
                    <Link
                      to="/register"
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-center rounded-xl bg-gold px-3 py-2.5 font-sans text-sm font-semibold text-forest"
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


