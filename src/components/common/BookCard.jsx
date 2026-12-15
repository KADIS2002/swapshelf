import { motion } from 'framer-motion'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Heart, MapPin } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useWishlist } from '../../contexts/WishlistContext'
import BookCover from './BookCover'

const BookCard = ({ book, priority = false }) => {
  const navigate = useNavigate()
  const location = useLocation()
  const { userToken } = useAuth()
  const { isSaved, isPending, toggle } = useWishlist()
  const saved = isSaved(book.BookID)
  const wishlistPending = isPending(book.BookID)
  const isSell = String(book.ListingType || '').toLowerCase().includes('sell')
  const isExchange = String(book.ListingType || '').toLowerCase().includes('exchange')
  const available = !book.Status || book.Status === 'Available'

  const handleWishlist = async (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (!userToken) {
      navigate('/login', { state: { from: location.pathname } })
      return
    }
    await toggle(book)
  }

  return <motion.article whileHover={{ y: -4 }} transition={{ duration: 0.22 }} className="book-card group flex h-full flex-col rounded-[18px]">
    <div className="relative overflow-hidden rounded-t-[18px] bg-cream">
      <Link to={`/books/${book.BookID}`} state={{ book }} aria-label={`View ${book.Title}`} className="block">
        <BookCover imageURL={book.ImageURL} alt={book.Title} className="book-card-cover" priority={priority} sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 240px" />
      </Link>
      <span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[.14em] text-forest shadow-sm backdrop-blur">{book.Condition || 'Pre-loved'}</span>
      {book.Status && book.Status !== 'Available' && <span className="absolute bottom-3 left-3 rounded-full bg-charcoal/85 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-cream">{book.Status}</span>}
      <button type="button" onClick={handleWishlist} disabled={wishlistPending} aria-busy={wishlistPending} aria-pressed={saved} aria-label={wishlistPending ? 'Updating wishlist' : saved ? `Remove ${book.Title} from wishlist` : `Add ${book.Title} to wishlist`} className={`wishlist-heart absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full border border-white/70 bg-white/90 shadow-sm backdrop-blur disabled:opacity-60 ${saved ? 'is-saved' : ''}`}>
        <Heart className={`h-[18px] w-[18px] ${wishlistPending ? 'animate-pulse' : ''}`} fill={saved ? 'currentColor' : 'none'} strokeWidth={1.7}/>
      </button>
    </div>
    <div className="flex min-h-[172px] flex-1 flex-col p-3.5 sm:p-4">
      <Link to={`/books/${book.BookID}`} state={{ book }} className="group/title">
        <h3 className="line-clamp-2 font-serif text-[17px] font-semibold leading-snug text-forest transition-colors group-hover/title:text-primary sm:text-lg">{book.Title}</h3>
        <p className="mt-1 truncate text-sm text-ink-muted">by {book.Author}</p>
      </Link>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="truncate font-semibold text-forest">{isSell ? `\u20B9${Number(book.Price) || 0}` : 'For Exchange'}</span>
        {book.SellerDistrict && <span className="flex min-w-0 items-center gap-1 truncate text-xs text-ink-muted"><MapPin className="h-3.5 w-3.5 shrink-0"/>{book.SellerDistrict}</span>}
      </div>
      <div className="mt-auto flex gap-2 pt-3">
        {isSell && <Link to={`/books/${book.BookID}`} state={{ book }} className={`book-action book-action-buy ${isExchange ? 'flex-1' : 'w-full'}`}>Buy</Link>}
        {isExchange && <Link to={`/books/${book.BookID}`} state={{ book }} className={`book-action book-action-exchange ${isSell ? 'flex-1' : 'w-full'}`}>Exchange</Link>}
        {!available && <span className="listing-pill listing-pill-muted">Unavailable</span>}
      </div>
    </div>
  </motion.article>
}

export default BookCard

