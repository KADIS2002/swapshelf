import { BookOpen } from 'lucide-react'
import { Link } from 'react-router-dom'

const Footer = () => <footer className="mt-auto bg-white">
  <div className="px-12 pt-14 pb-6">
    <div className="grid items-start gap-8 lg:grid-cols-3 lg:gap-12">
      <div>
        <Link to="/" className="inline-flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-cream shadow-sm"><BookOpen size={20}/></span>
          <span className="font-serif text-2xl font-bold tracking-tight text-charcoal">SwapShelf</span>
        </Link>
        <p className="mt-4 font-serif text-lg italic text-primary">Give Books a Second Chapter.</p>
        <p className="mt-2 max-w-[420px] text-sm leading-6 text-ink-muted">A community for discovering pre-loved books, sharing stories, and finding your next favourite read.</p>
      </div>

      <div>
        <h2 className="font-sans text-xs font-semibold uppercase tracking-[.2em] text-charcoal">Explore</h2>
        <div className="mt-4 grid grid-cols-2 gap-x-14 text-sm leading-[44px] text-ink-muted">
          <Link className="footer-link" to="/">Home</Link>
          <Link className="footer-link" to="/books">Browse Books</Link>
          <Link className="footer-link" to="/register">Share Your Books</Link>
          <Link className="footer-link" to="/wishlist">Wishlist</Link>
        </div>
      </div>

      <div>
        <h2 className="font-sans text-xs font-semibold uppercase tracking-[.2em] text-charcoal">Contact</h2>
        <div className="mt-4 text-sm leading-[44px] text-ink-muted">
          <p>Contact us:</p>
          <a href="mailto:khadijahrootme@gmail.com" className="footer-link max-w-full break-words text-primary">khadijahrootme@gmail.com</a>
        </div>
      </div>
    </div>

    <div className="mt-12 flex flex-col gap-2 border-t border-line pt-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between">
      <span>© 2026 SwapShelf. Stories find new homes.</span>
      <Link to="/admin/login" className="footer-link">Admin</Link>
    </div>
  </div>
</footer>

export default Footer
