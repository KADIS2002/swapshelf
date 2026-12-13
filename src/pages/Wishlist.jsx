import { Link } from 'react-router-dom'
import { Heart, ArrowRight } from 'lucide-react'
import { useWishlist } from '../contexts/WishlistContext'
import BookCard from '../components/common/BookCard'
import Skeleton from '../components/common/Skeleton'

export default function Wishlist() {
  const { books, loading } = useWishlist()
  return <div className="container-page min-h-[60vh] py-12 sm:py-16">
    <div className="mb-9 flex items-end justify-between gap-5">
      <div><p className="eyebrow">YOUR READING LIST</p><h1 className="page-title">Wishlist</h1><p className="mt-2 max-w-xl text-sm text-ink-muted sm:text-base">Keep the books you hope to bring home close at hand.</p></div>
      <Heart className="hidden h-10 w-10 text-accent sm:block" strokeWidth={1.4}/>
    </div>
    {loading ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 min-[1280px]:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="aspect-[3/4] rounded-[18px]" />)}</div>
      : books.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 min-[1280px]:grid-cols-5">{books.map((book) => <BookCard key={book.BookID} book={book}/>)}</div>
      : <div className="editorial-card flex flex-col items-start p-8 sm:p-12"><span className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-cream"><Heart className="h-6 w-6 text-forest" strokeWidth={1.5}/></span><h2 className="font-serif text-2xl text-forest">A shelf for later</h2><p className="mt-2 max-w-md text-sm leading-6 text-ink-muted">Save books you love from Browse Books and they’ll be waiting here.</p><Link to="/books" className="btn-gold mt-6">Explore books <ArrowRight className="h-4 w-4"/></Link></div>}
  </div>
}

