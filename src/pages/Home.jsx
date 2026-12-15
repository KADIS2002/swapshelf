import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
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

const promoImageAtWidth = (url, width) =>
  url.replace(/([?&])w=\d+/, `$1w=${width}`).replace(/([?&])q=\d+/, '$1q=80')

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
        <button type="button" onClick={() => scroll(-1)} aria-label={`Scroll ${title} left`} className="hidden h-9 w-9 items-center justify-center rounded-full border border-forest/15 bg-white text-forest transition hover:border-forest hover:bg-forest hover:text-cream sm:flex"><ChevronLeft size={18}/></button>
        <button type="button" onClick={() => scroll(1)} aria-label={`Scroll ${title} right`} className="flex h-9 w-9 items-center justify-center rounded-full border border-forest/15 bg-white text-forest transition hover:border-forest hover:bg-forest hover:text-cream"><ChevronRight size={18}/></button>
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
    getBooks({ view: 'listing', ...(userToken ? { token: userToken } : {}), limit: 36, sortBy: 'newest' })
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

  const reduceMotion = useReducedMotion()

  return <main className="pb-16">
    <section className="relative isolate flex min-h-screen flex-col justify-center overflow-hidden bg-primary-hover pb-14 pt-[92px] sm:pb-20 sm:pt-24">
      <motion.img
        src="https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1400&q=80"
        srcSet="https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=768&q=75 768w, https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1400&q=80 1400w"
        sizes="100vw"
        alt="Warm, wood-panelled bookstore shelves filled with books"
        initial={reduceMotion ? false : { scale: 1.06 }}
        animate={{ scale: 1 }}
        transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-0 -z-20 h-full w-full object-cover"
        width="1400"
        height="900"
        loading="eager"
        fetchPriority="high"
      />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[rgba(43,24,12,0.74)]"/>
      <div className="relative z-10 w-full px-6 sm:px-12">
        <div className="flex max-w-[760px] flex-col items-start gap-7">
          <motion.p
            initial={reduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: .7, ease: [0.22, 1, 0.36, 1] }}
            className="text-[11px] font-semibold uppercase leading-5 tracking-[.32em] text-gold"
          >
            Welcome to SwapShelf
          </motion.p>
          <motion.h1
            initial={reduceMotion ? false : { opacity: 0, y: 26 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: .9, delay: .1, ease: [0.22, 1, 0.36, 1] }}
            className="font-serif text-[2.75rem] leading-[1.05] tracking-[-0.02em] text-cream sm:text-[3.5rem] md:text-[4rem] xl:text-[4.75rem]"
          >
            Every Book Deserves <span className="block italic text-gold">Another Chapter.</span>
          </motion.h1>
          <motion.p
            initial={reduceMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: .8, delay: .24, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-[620px] text-lg leading-8 text-cream"
          >
            Discover pre-loved books, exchange stories, and give your books a new home. Your next favourite read might already be waiting.
          </motion.p>
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center">
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: .7, delay: .36, ease: [0.22, 1, 0.36, 1] }}
              className="w-full sm:w-auto"
            >
              <Link to="/books" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-cream px-8 text-sm font-semibold tracking-wide text-primary shadow-soft transition-all duration-300 motion-safe:hover:-translate-y-0.5 hover:bg-white hover:shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-primary-hover sm:w-auto">Explore Books <ArrowRight size={17}/></Link>
            </motion.div>
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: .7, delay: .45, ease: [0.22, 1, 0.36, 1] }}
              className="w-full sm:w-auto"
            >
              <Link to="/add-book" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-cream/60 bg-transparent px-8 text-sm font-semibold tracking-wide text-cream transition-all duration-300 motion-safe:hover:-translate-y-0.5 hover:border-cream hover:bg-cream/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-primary-hover sm:w-auto">Share Your Books</Link>
            </motion.div>
          </div>
          <motion.div
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: .9, delay: .55 }}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-cream/80"
          >
            <BookOpen size={18} className="text-gold"/>
            A community for stories worth sharing
            <span className="hidden h-1 w-1 rounded-full bg-cream/40 sm:block" aria-hidden="true"/>
            <span className="text-cream/65">Buy · Swap · Discover</span>
          </motion.div>
        </div>
      </div>
    </section>

    <section className="border-b border-line bg-white">
      <div className="container-page grid gap-7 py-9 sm:grid-cols-2 lg:grid-cols-4">
        {benefits.map(([Icon, title, text]) => <div key={title} className="flex gap-4"><Icon className="mt-1 h-5 w-5 shrink-0 text-forest" strokeWidth={1.6}/><div><h2 className="font-serif text-lg text-charcoal">{title}</h2><p className="mt-1 text-sm leading-5 text-charcoal/60">{text}</p></div></div>)}
      </div>
    </section>

    <section className="container-page mt-10 pb-16 sm:mt-12 md:pb-20">
      <div className="mb-8 flex items-end justify-between gap-4"><div><p className="eyebrow">FIND YOUR NEXT READ</p><h2 className="page-title mt-2">Popular Categories</h2></div><Link to="/books" className="hidden items-center gap-1 text-sm font-semibold text-forest hover:text-primary sm:flex">Browse all <ArrowRight size={16}/></Link></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-4">
        {categories.map(([name, Icon]) => <Link key={name} to={`/books?category=${encodeURIComponent(name)}`} className="group rounded-2xl border border-line bg-white p-4 transition duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-card sm:p-6"><div className="mb-7 flex h-10 w-10 items-center justify-center rounded-xl bg-sage/60 text-forest transition group-hover:bg-forest group-hover:text-cream"><Icon size={19} strokeWidth={1.6}/></div><p className="font-serif text-lg text-charcoal">{name}</p><span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-forest/65 group-hover:text-forest">Explore <ArrowRight size={13}/></span></Link>)}
      </div>
    </section>

    <section className="container-page py-14 sm:py-16">
      <BookShelf title="Recently Added" subtitle="Fresh finds from readers in the community." books={recentlyAdded}/>
      <BookShelf title="Affordable Reads" subtitle="Good stories at friendly prices." books={affordable}/>
      <BookShelf title="Available for Exchange" subtitle="Offer one of your own books and discover something new." books={exchangeBooks}/>
    </section>

    <section className="container-page grid gap-4 md:grid-cols-3">
      {promos.map(([title, text, cta, href, image], i) => (
        <article key={title} className="group relative isolate flex min-h-[310px] items-end overflow-hidden rounded-3xl bg-forest p-6 text-cream shadow-soft transition duration-300 hover:-translate-y-0.5 hover:shadow-card md:min-h-[370px] md:p-8">
          <img
            src={promoImageAtWidth(image, 480)}
            srcSet={[480, 768, 1000].map((width) => `${promoImageAtWidth(image, width)} ${width}w`).join(', ')}
            sizes="(max-width: 768px) calc(100vw - 3rem), (max-width: 1200px) 33vw, 30vw"
            alt=""
            width="1000"
            height="700"
            loading="lazy"
            decoding="async"
            className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-700 group-hover:scale-105"
          />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-forest/95 via-forest/55 to-forest/10"/>
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[.2em] text-cream/75">{['Pass it on', 'Find a story', 'Read together'][i]}</p>
            <h2 className="font-serif text-3xl leading-tight text-cream">{title}</h2>
            <p className="mt-3 max-w-sm text-sm leading-6 text-cream/80">{text}</p>
            <Link to={href} className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-cream transition after:absolute after:inset-0 after:content-[''] group-hover:gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70">{cta}<ArrowRight size={16}/></Link>
          </div>
        </article>
      ))}
    </section>
  </main>
}

export default Home

