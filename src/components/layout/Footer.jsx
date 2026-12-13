import { BookOpen, Mail } from 'lucide-react'
import { Link } from 'react-router-dom'

const adminEmail = import.meta.env.VITE_ADMIN_EMAIL?.trim()

const Footer = () => <footer className="mt-auto border-t border-charcoal/10 bg-[rgba(255,255,255,0.85)] backdrop-blur-[12px]">
  <div className="container-page">
    <div className="grid gap-10 py-12 sm:grid-cols-2 sm:py-14 lg:grid-cols-[1.5fr_1fr_auto] lg:items-start lg:gap-16">
      <div>
        <Link to="/" className="inline-flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-white shadow-sm"><BookOpen size={20}/></span>
          <span className="font-serif text-2xl font-bold tracking-tight text-charcoal">SwapShelf</span>
        </Link>
        <p className="mt-4 font-serif text-lg italic text-primary">Give Books a Second Chapter.</p>
        <p className="mt-2 max-w-sm text-sm leading-6 text-charcoal/60">A community for discovering pre-loved books, sharing stories, and finding your next favourite read.</p>
      </div>

      <div>
        <h2 className="font-sans text-xs font-semibold uppercase tracking-[.2em] text-charcoal">Explore</h2>
        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm text-charcoal/65">
          <Link className="footer-link" to="/">Home</Link>
          <Link className="footer-link" to="/books">Browse Books</Link>
          <Link className="footer-link" to="/register">Share Your Books</Link>
          <Link className="footer-link" to="/wishlist">Wishlist</Link>
        </div>
      </div>

      <div>
        <h2 className="font-sans text-xs font-semibold uppercase tracking-[.2em] text-charcoal">Contact</h2>
        <p className="mt-4 text-sm text-charcoal/60">Questions or feedback?</p>
        <div className="mt-4 flex items-center gap-3" aria-label="Contact">
          {adminEmail ? <a href={`mailto:${adminEmail}`} aria-label="Email SwapShelf admin" title={adminEmail} className="footer-social"><Mail size={18}/></a> : <span aria-label="Admin email is not configured" title="Admin email is not configured" className="footer-social cursor-not-allowed opacity-60"><Mail size={18}/></span>}
          <span className="text-sm font-medium text-charcoal/70">Email us</span>
        </div>
      </div>
    </div>

    <div className="flex flex-col gap-2 border-t border-charcoal/10 py-5 text-xs text-charcoal/50 sm:flex-row sm:items-center sm:justify-between">
      <span>© {new Date().getFullYear()} SwapShelf. Stories find new homes.</span>
      <Link to="/admin/login" className="footer-link">Admin</Link>
    </div>
  </div>
</footer>

export default Footer
