import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, Atom, BookOpen, Briefcase, ChevronLeft, ChevronRight, HeartHandshake, Landmark, Leaf, LibraryBig, Sparkles, Tags, UserRound, UsersRound, Wallet, Wand2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { getBooks } from '../api/endpoints'
import { useAuth } from '../contexts/AuthContext'
import { toList } from '../utils/normalize'
import BookCard from '../components/common/BookCard'
import { BOOK_CATEGORIES } from '../constants/categories'

// Decorative icons only. The genre names themselves come from the shared
// BOOK_CATEGORIES list so they always match the Add Book form.
const CATEGORY_ICONS = {
  'Self-help': Sparkles,
  Fiction: BookOpen,
  'Non-fiction': LibraryBig,
  Business: Briefcase,
  Science: Atom,
  History: Landmark,
  Biography: UserRound,
  Fantasy: Wand2,
  Finance: Wallet,
}
const categories = BOOK_CATEGORIES.map((name) => [
  name,
  CATEGORY_ICONS[name] || BookOpen,
])
const benefits = [
  [Tags, 'Affordable reads', 'Find your next favourite at a friendlier price.'],
  [HeartHandshake, 'Book exchanges', 'Trade stories with readers in your community.'],
  [Leaf, 'Sustainable reading', 'Give pre-loved books another life.'],
  [UsersRound, 'Reader community', 'Connect directly with fellow book lovers.'],
]
const promos = [
  ['Give books a new home', 'Have books sitting on your shelf? Let someone else enjoy them.', 'List your books', '/add-book', 'https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&w=1000&q=85'],
  ['Discover your next read', 'Explore affordable second-hand books from fellow readers.', 'Browse books', '/books', 'https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1000&q=85'],
  ['Exchange stories', 'One book you have could be the next book someone loves.', 'Explore exchanges', '/books?type=Exchange', 'https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?auto=format&fit=crop&w=1000&q=85'],
]

function BookShelf({ title, subtitle, books }) {
  const trackRef = useRef(null)
  if (!books.length) return null

  const scroll = (direction) => {
    const track = trackRef.current
    if (track) track.scrollBy({ left: direction * Math.max(260, track.clientWidth * 0.8), behavior: 'smooth' })
  }

  return <section className="mb-14 last:mb-0">
    <div className="mb-5 flex items-end justify-between gap-3 sm:mb-6">
      <div><h2 className="font-serif text-2xl font-medium tracking-tight text-forest sm:text-3xl">{title}</h2><p className="mt-1 text-sm text-ink-muted">{subtitle}</p></div>
      <div className="flex shrink-0 items-center gap-2">
        <Link to="/books" className="mr-1 hidden items-center gap-1 text-sm font-semibold text-forest transition hover:text-primary sm:inline-flex">View all <ArrowRight size={15}/></Link>
        <button type="button" onClick={() => scroll(-1)} aria-label={`Scroll ${title} left`} className="hidden h-9 w-9 items-center justify-center rounded-full border border-forest/15 bg-white text-forest transition hover:border-forest hover:bg-forest hover:text-white sm:flex"><ChevronLeft size={18}/></button>
        <button type="button" onClick={() => scroll(1)} aria-label={`Scroll ${title} right`} className="flex h-9 w-9 items-center justify-center rounded-full border border-forest/15 bg-white text-forest transition hover:border-forest hover:bg-forest hover:text-white"><ChevronRight size={18}/></button>
      </div>
    </div>
    <div ref={trackRef} className="shelf-track flex gap-3 overflow-x-auto pb-4 sm:gap-4">
      {books.map((book) => <div key={book.BookID} className="shelf-item w-[43vw] min-w-[146px] max-w-[220px] shrink-0 md:w-[28vw] lg:w-[22vw] 2xl:w-[18%]"><BookCard book={book}/></div>)}
    </div>
  </section>
}

function Home() {
  const { userToken, user } = useAuth()
  const [books, setBooks] = useState([])

  useEffect(() => {
    let active = true
    getBooks({ ...(userToken ? { token: userToken } : {}), limit: 100, sortBy: 'newest' })
      .then((result) => { if (active) setBooks(toList(result, ['books'])) })
      .catch((error) => { if (active) toast.error(error.message || 'Could not load book shelves') })
    return () => { active = false }
  }, [userToken])

  const publicBooks = useMemo(() => books.filter((book) => {
    if (book.Status !== 'Available') return false
    if (user?.UserID && String(book.SellerID || book.OwnerID) === String(user.UserID)) return false
    return true
  }), [books, user?.UserID])
  const recentlyAdded = publicBooks.slice(0, 12)
  const affordable = publicBooks.filter((book) => String(book.ListingType || '').toLowerCase().includes('sell')).sort((a, b) => Number(a.Price || 0) - Number(b.Price || 0)).slice(0, 12)
  const exchangeBooks = publicBooks.filter((book) => String(book.ListingType || '').toLowerCase().includes('exchange')).slice(0, 12)

  return <main className="pb-16">
    <section className="border-b border-charcoal/5 bg-cream">
      <div className="container-page grid items-center gap-12 py-14 sm:py-16 lg:grid-cols-2 lg:gap-16 lg:py-20">
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .7 }} className="max-w-xl">
          <p className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[.25em] text-primary">
            <span className="h-px w-8 bg-primary/50" aria-hidden="true"/>Welcome to SwapShelf
          </p>
          <h1 className="mt-5 font-serif text-4xl leading-[1.08] tracking-tight text-charcoal sm:text-5xl lg:text-[3.4rem]">Every Book Deserves <span className="italic text-primary">Another Chapter.</span></h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-charcoal/65 sm:text-lg">Discover pre-loved books, exchange stories, and give your books a new home. Your next favourite read might already be waiting.</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link to="/books" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-7 text-sm font-semibold text-white transition-colors duration-300 hover:bg-[#1B3A2D] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-2">Explore Books <ArrowRight size={17}/></Link>
            <Link to="/add-book" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-primary/30 bg-white px-7 text-sm font-semibold text-primary transition-colors duration-300 hover:border-primary hover:bg-sage/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-2">Share Your Books</Link>
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-charcoal/60">
            <BookOpen size={17} className="text-primary"/>
            A community for stories worth sharing
            <span className="hidden h-1 w-1 rounded-full bg-charcoal/30 sm:block" aria-hidden="true"/>
            <span className="text-charcoal/50">Buy · Swap · Discover</span>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .7, delay: .12 }} className="relative">
          <div className="absolute -right-3 -top-3 hidden h-full w-full rounded-[2rem] bg-sage sm:block" aria-hidden="true"/>
          <div className="relative overflow-hidden rounded-[1.75rem] border border-charcoal/10 bg-white shadow-editorial">
            <img src="https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1400&q=85" alt="Warm, wood-panelled bookstore shelves filled with books" className="h-[300px] w-full object-cover sm:h-[380px] lg:h-[500px]" loading="eager"/>
            <div className="absolute bottom-5 left-5 max-w-[15rem] rounded-2xl border border-charcoal/10 bg-white px-5 py-4 shadow-card">
              <p className="font-serif text-lg text-charcoal">Pre-loved, well-loved.</p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-[.18em] text-primary">Every book finds a home</p>
            </div>
          </div>
        </motion.div>
      </div>
    </section>

    <section className="border-b border-forest/10 bg-white">
      <div className="container-page grid gap-7 py-9 sm:grid-cols-2 lg:grid-cols-4">
        {benefits.map(([Icon, title, text]) => <div key={title} className="flex gap-4"><Icon className="mt-1 h-5 w-5 shrink-0 text-forest" strokeWidth={1.6}/><div><h2 className="font-serif text-lg text-charcoal">{title}</h2><p className="mt-1 text-sm leading-5 text-charcoal/60">{text}</p></div></div>)}
      </div>
    </section>

    <section className="container-page py-14 sm:py-16">
      <BookShelf title="Recently Added" subtitle="Fresh finds from readers in the community." books={recentlyAdded}/>
      <BookShelf title="Affordable Reads" subtitle="Good stories at friendly prices." books={affordable}/>
      <BookShelf title="Available for Exchange" subtitle="Offer one of your own books and discover something new." books={exchangeBooks}/>
    </section>

    <section className="container-page pb-16 md:pb-20">
      <div className="mb-8 flex items-end justify-between gap-4"><div><p className="eyebrow">FIND YOUR NEXT READ</p><h2 className="page-title mt-2">Popular Categories</h2></div><Link to="/books" className="hidden items-center gap-1 text-sm font-semibold text-forest hover:text-primary sm:flex">Browse all <ArrowRight size={16}/></Link></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-4">
        {categories.map(([name, Icon]) => <Link key={name} to={`/books?category=${encodeURIComponent(name)}`} className="group rounded-2xl border border-forest/10 bg-white p-4 transition duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-card sm:p-6"><div className="mb-7 flex h-10 w-10 items-center justify-center rounded-xl bg-sage/60 text-forest transition group-hover:bg-forest group-hover:text-white"><Icon size={19} strokeWidth={1.6}/></div><p className="font-serif text-lg text-charcoal">{name}</p><span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-forest/65 group-hover:text-forest">Explore <ArrowRight size={13}/></span></Link>)}
      </div>
    </section>

    <section className="container-page grid gap-4 md:grid-cols-3">
      {promos.map(([title, text, cta, href, image], i) => (
        <article key={title} className="group relative isolate flex min-h-[310px] items-end overflow-hidden rounded-3xl bg-forest p-6 text-white shadow-soft transition duration-300 hover:-translate-y-0.5 hover:shadow-card md:min-h-[370px] md:p-8">
          <img src={image} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-700 group-hover:scale-105"/>
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-forest/95 via-forest/55 to-forest/10"/>
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[.2em] text-white/75">{['Pass it on', 'Find a story', 'Read together'][i]}</p>
            <h2 className="font-serif text-3xl leading-tight text-white">{title}</h2>
            <p className="mt-3 max-w-sm text-sm leading-6 text-white/80">{text}</p>
            <Link to={href} className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-white transition after:absolute after:inset-0 after:content-[''] group-hover:gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">{cta}<ArrowRight size={16}/></Link>
          </div>
        </article>
      ))}
    </section>
  </main>
}

export default Home

