import { BookOpen, Mail } from 'lucide-react'
import { Link } from 'react-router-dom'

const adminEmail = import.meta.env.VITE_ADMIN_EMAIL?.trim()

const Footer = () => <footer className="footer-shell mt-auto px-3 pb-3 pt-10 sm:px-5 sm:pb-5">
  <div className="glass-footer container-page overflow-hidden">
    <div className="grid gap-9 px-6 py-9 sm:grid-cols-2 sm:px-9 sm:py-11 lg:grid-cols-[1.35fr_1fr_auto] lg:items-center lg:gap-12 lg:px-12">
      <div className="transition-transform duration-300 hover:-translate-y-0.5">
        <Link to="/" className="inline-flex items-center gap-2.5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gold text-forest shadow-sm"><BookOpen size={20}/></span><span className="font-serif text-2xl font-bold tracking-tight text-white">SwapShelf</span></Link>
        <p className="mt-3 font-serif italic text-gold">Give Books a Second Chapter.</p>
        <p className="mt-2 max-w-sm text-sm leading-6 text-white/65">A community for discovering pre-loved books, sharing stories, and finding your next favourite read.</p>
      </div>

      <div>
        <h2 className="font-serif text-lg text-white">Explore</h2>
        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm text-white/65">
          <Link className="footer-link" to="/">Home</Link>
          <Link className="footer-link" to="/books">Browse Books</Link>
          <Link className="footer-link" to="/register">Share Your Books</Link>
          <Link className="footer-link" to="/wishlist">Wishlist</Link>
        </div>
      </div>

      <div className="flex items-center gap-3 lg:justify-end" aria-label="Contact">
        {adminEmail ? <a href={`mailto:${adminEmail}`} aria-label="Email SwapShelf admin" title={adminEmail} className="footer-social"><Mail size={18}/></a> : <span aria-label="Admin email is not configured" title="Admin email is not configured" className="footer-social cursor-not-allowed opacity-60"><Mail size={18}/></span>}
      </div>
    </div>
    <div className="flex flex-col gap-2 border-t border-white/10 px-6 py-4 text-xs text-white/50 sm:flex-row sm:items-center sm:justify-between sm:px-9 lg:px-12">
      <span>© {new Date().getFullYear()} SwapShelf. Stories find new homes.</span>
      <Link to="/admin/login" className="footer-link">Admin</Link>
    </div>
  </div>
</footer>

export default Footer
