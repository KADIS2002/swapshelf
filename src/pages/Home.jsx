import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, BookOpen, Search } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '../contexts/AuthContext'
import { getBooks } from '../api/endpoints'
import BookCard from '../components/common/BookCard'
import Skeleton from '../components/common/Skeleton'
import EmptyState from '../components/common/EmptyState'
import Button from '../components/common/Button'
import { toList, sameCategory } from '../utils/normalize'

const CATEGORIES = [
  'Self-help',
  'Fiction',
  'Non-fiction',
  'Business',
  'Science',
  'History',
  'Biography',
  'Fantasy',
]

const Home = () => {
  const { userToken } = useAuth()
  const navigate = useNavigate()
  const [books, setBooks] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let active = true

    const load = async () => {
      setLoading(true)
      try {
        const res = await getBooks({ limit: 100, sortBy: 'newest', ...(userToken ? { token: userToken } : {}) })
        if (active) setBooks(toList(res, ['books']))
      } catch (err) {
        if (active) {
          setBooks([])
          toast.error(err.message || 'Failed to load books')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    load()
    return () => {
      active = false
    }
  }, [userToken])

  const visibleBooks = useMemo(() => {
    const list =
      selectedCategory === 'All'
        ? books
        : books.filter((book) => sameCategory(book.Category, selectedCategory))
    return list.slice(0, 8)
  }, [books, selectedCategory])

  const handleSearch = (event) => {
    event.preventDefault()
    const term = query.trim()
    navigate(term ? `/books?q=${encodeURIComponent(term)}` : '/books')
  }

  return (
    <div className="container-page py-8">
      <section className="mb-14">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center"
        >
          <h1 className="font-serif font-bold text-5xl md:text-7xl text-charcoal mb-6 text-balance leading-tight">
            Give Books a <span className="text-forest">Second Chapter.</span>
          </h1>
          <p className="text-charcoal/60 text-lg font-sans max-w-2xl mx-auto mb-8">
            Buy, sell, and exchange second-hand books. Your book, someone's next
            favourite.
          </p>

          <form
            onSubmit={handleSearch}
            className="max-w-xl mx-auto mb-6 flex items-center gap-2 bg-white rounded-2xl p-2 shadow-soft border border-charcoal/5"
          >
            <Search className="w-5 h-5 text-charcoal/40 ml-2 shrink-0" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by title, author, or category..."
              className="flex-1 min-w-0 bg-transparent px-1 py-2 text-base text-charcoal placeholder:text-charcoal/40 focus:outline-none"
              aria-label="Search books"
            />
            <Button type="submit" variant="primary" size="sm">
              Search
            </Button>
          </form>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              to="/books"
              className="bg-forest text-white px-8 py-4 rounded-2xl font-medium text-lg hover:bg-forest/90 transition-colors flex items-center justify-center gap-2"
            >
              Browse Books <ArrowRight className="w-5 h-5" />
            </Link>
            <Link
              to="/register"
              className="bg-white text-charcoal border border-charcoal/20 px-8 py-4 rounded-2xl font-medium text-lg hover:bg-charcoal/5 transition-colors"
            >
              Join Free
            </Link>
          </div>
        </motion.div>
      </section>

      <section className="mb-12">
        <div className="flex flex-wrap justify-center gap-2 mb-8">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelectedCategory('All')}
            className={
              selectedCategory === 'All'
                ? 'bg-forest text-white border-forest'
                : ''
            }
          >
            All Categories
          </Button>
          {CATEGORIES.map((cat) => (
            <Button
              key={cat}
              variant="outline"
              size="sm"
              onClick={() => setSelectedCategory(cat)}
              className={
                selectedCategory === cat
                  ? 'bg-forest text-white border-forest'
                  : ''
              }
            >
              {cat}
            </Button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-4 mb-6">
          <h2 className="font-serif font-semibold text-2xl text-charcoal flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-forest" />
            {selectedCategory === 'All'
              ? 'Featured Books'
              : `${selectedCategory} Books`}
          </h2>
          <Link
            to={
              selectedCategory === 'All'
                ? '/books'
                : `/books?category=${encodeURIComponent(selectedCategory)}`
            }
            className="text-sm font-medium text-forest hover:underline shrink-0"
          >
            View all
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {loading ? (
            Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="w-full h-[400px]" />
            ))
          ) : visibleBooks.length === 0 ? (
            <div className="col-span-full">
              <EmptyState
                type="books"
                title={
                  selectedCategory === 'All'
                    ? 'No books listed yet'
                    : `No ${selectedCategory} books yet`
                }
                message="Check back soon, or browse every listing."
                action={() => {
                  setSelectedCategory('All')
                  navigate('/books')
                }}
                actionLabel="Browse all books"
              />
            </div>
          ) : (
            visibleBooks.map((book) => (
              <BookCard key={book.BookID} book={book} />
            ))
          )}
        </div>
      </section>
    </div>
  )
}

export default Home
