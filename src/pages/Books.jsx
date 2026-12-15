import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { BookOpen, Filter, Plus, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { getBooks, searchBooks } from '../api/endpoints'
import BookCard from '../components/common/BookCard'
import Skeleton from '../components/common/Skeleton'
import EmptyState from '../components/common/EmptyState'
import Button from '../components/common/Button'
import Input from '../components/common/Input'
import { toList, sameCategory } from '../utils/normalize'
import { BOOK_CATEGORIES } from '../constants/categories'

const PAGE_SIZE = 12

const CONDITIONS = ['New', 'Like New', 'Good', 'Fair', 'Poor']
const LISTING_TYPES = [
  { value: 'Sell', label: 'BUY' },
  { value: 'Exchange', label: 'EXCHANGE' },
  { value: 'Sell & Exchange', label: 'BUY & EXCHANGE' },
]
const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'priceLow', label: 'Price: low to high' },
  { value: 'priceHigh', label: 'Price: high to low' },
]

const Books = () => {
  const { userToken } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()

  const [books, setBooks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [page, setPage] = useState(1)

  const [query, setQuery] = useState(searchParams.get('q') || '')
  const [appliedQuery, setAppliedQuery] = useState(searchParams.get('q') || '')
  const [category, setCategory] = useState(searchParams.get('category') || '')
  const [condition, setCondition] = useState('')
  const [listingType, setListingType] = useState('')
  const [sortBy, setSortBy] = useState('newest')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')

  // `?type=Exchange` opens Browse Books in an exchange-only view. It matches
  // both "Exchange" and "Sell & Exchange" listings, but never "Sell" only.
  const exchangeOnly = String(searchParams.get('type') || '').toLowerCase() === 'exchange'

  // Keep the form in sync when the URL changes (e.g. a Home category link or
  // the browser back button).
  useEffect(() => {
    const nextQuery = searchParams.get('q') || ''
    const nextCategory = searchParams.get('category') || ''

    setQuery(nextQuery)
    setAppliedQuery(nextQuery)
    setCategory(nextCategory)
    setPage(1)
  }, [searchParams])

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      loadBooks({ signal: controller.signal })
    }, 250)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedQuery, category, condition, listingType, exchangeOnly, sortBy, minPrice, maxPrice, userToken])

  const loadBooks = async ({ signal } = {}) => {
    setLoading(true)
    setError('')

    try {
      let list = []
      const term = appliedQuery.trim()
      const effectiveListingType = exchangeOnly ? 'Exchange' : listingType

      if (term) {
        const res = await searchBooks(term, userToken)
        if (signal?.aborted) return
        list = toList(res, ['books'])
      } else {
        const res = await getBooks({
          ...(condition ? { condition } : {}),
          ...(effectiveListingType ? { listingType: effectiveListingType } : {}),
          ...(minPrice !== '' ? { minPrice: Number(minPrice) } : {}),
          ...(maxPrice !== '' ? { maxPrice: Number(maxPrice) } : {}),
          ...(sortBy ? { sortBy } : {}),
          ...(userToken ? { token: userToken } : {}),
          page: 1,
          limit: 100,
        })
        if (signal?.aborted) return
        list = toList(res, ['books'])
      }

      // Apply filters locally too, so text search + filters combine correctly
      // even though the search endpoint only takes a query.
      const filtered = list.filter((book) => {
        if (category && !sameCategory(book.Category, category)) {
          return false
        }
        if (condition && book.Condition !== condition) return false
        if (exchangeOnly) {
          // Exchange mode keeps "Exchange" and "Sell & Exchange" listings and
          // drops "Sell"-only books. The API already returns available stock.
          if (book.Status && book.Status !== 'Available') return false
          if (!/exchange/i.test(String(book.ListingType || ''))) return false
        } else if (
          listingType &&
          String(book.ListingType || '').toLowerCase() !==
            listingType.toLowerCase()
        ) {
          return false
        }

        const price = Number(book.Price) || 0
        if (minPrice !== '' && price < Number(minPrice)) return false
        if (maxPrice !== '' && price > Number(maxPrice)) return false

        return true
      })

      setBooks(sortBooks(filtered, sortBy))
      setPage(1)
    } catch (err) {
      setBooks([])
      setError(err.message || 'Failed to load books')
      toast.error(err.message || 'Failed to load books')
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = (event) => {
    event.preventDefault()
    const term = query.trim()

    setAppliedQuery(term)
    setPage(1)

    const params = {}
    if (term) params.q = term
    if (category) params.category = category
    if (exchangeOnly) params.type = 'Exchange'
    setSearchParams(params, { replace: true })
  }

  const handleCategoryChange = (value) => {
    setCategory(value)
    setPage(1)

    const params = {}
    if (appliedQuery.trim()) params.q = appliedQuery.trim()
    if (value) params.category = value
    if (exchangeOnly) params.type = 'Exchange'
    setSearchParams(params, { replace: true })
  }

  const handleListingTypeChange = (value) => {
    setListingType(value)
    setPage(1)

    // Choosing an explicit listing type leaves the exchange-only view.
    if (exchangeOnly) {
      const params = {}
      if (appliedQuery.trim()) params.q = appliedQuery.trim()
      if (category) params.category = category
      setSearchParams(params, { replace: true })
    }
  }

  const clearExchangeFilter = () => {
    const params = {}
    if (appliedQuery.trim()) params.q = appliedQuery.trim()
    if (category) params.category = category
    setSearchParams(params, { replace: true })
  }

  const clearFilters = () => {
    setQuery('')
    setAppliedQuery('')
    setCategory('')
    setCondition('')
    setListingType('')
    setSortBy('newest')
    setMinPrice('')
    setMaxPrice('')
    setPage(1)
    setSearchParams({}, { replace: true })
  }

  const activeFilterCount = [
    category,
    condition,
    listingType,
    exchangeOnly ? 'exchange' : '',
    minPrice,
    maxPrice,
    sortBy !== 'newest' ? sortBy : '',
  ].filter(Boolean).length

  const totalPages = Math.max(1, Math.ceil(books.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const visibleBooks = books.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  )

  return (
    <div className="container-page py-10 md:py-14">
      <div className="flex flex-col gap-6 mb-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="page-title">
              {exchangeOnly ? 'Exchangeable Books' : 'Browse Books'}
            </h1>
            <p className="text-charcoal/60 text-sm">
              {exchangeOnly
                ? 'Discover books available for exchange from readers in the community.'
                : 'Find your next read, or give a book a new home.'}
            </p>
          </div>

          <Link
            to="/add-book"
            className="self-start lg:self-auto bg-forest text-cream px-6 py-3 rounded-xl font-medium flex items-center gap-2 hover:bg-forest/90 transition-colors"
          >
            <Plus className="w-4 h-4" /> Add Book
          </Link>
        </div>

        <div className="flex flex-col md:flex-row gap-3 md:items-center">
          <form onSubmit={handleSearch} className="flex gap-2 flex-1 max-w-xl">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-charcoal/40" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search books, authors, categories..."
                className="w-full rounded-xl border border-line bg-white text-charcoal pl-9 pr-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                aria-label="Search books"
              />
            </div>
            <Button variant="primary" type="submit" size="md">
              Search
            </Button>
          </form>

          <Button
            variant="outline"
            onClick={() => setShowFilters((value) => !value)}
            aria-expanded={showFilters}
          >
            <Filter className="w-4 h-4 mr-2" />
            Filters
            {activeFilterCount > 0 && (
              <span className="ml-2 bg-forest text-cream text-xs rounded-full w-5 h-5 flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </Button>
        </div>

        {showFilters && (
          <div className="bg-white rounded-2xl border border-line shadow-soft p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-charcoal mb-1.5">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(event) =>
                    handleCategoryChange(event.target.value)
                  }
                  className="w-full rounded-xl border border-line bg-cream text-charcoal px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                >
                  <option value="">All categories</option>
                  {BOOK_CATEGORIES.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-charcoal mb-1.5">
                  Condition
                </label>
                <select
                  value={condition}
                  onChange={(event) => {
                    setCondition(event.target.value)
                    setPage(1)
                  }}
                  className="w-full rounded-xl border border-line bg-cream text-charcoal px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                >
                  <option value="">Any condition</option>
                  {CONDITIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-charcoal mb-1.5">
                  Listing type
                </label>
                <select
                  value={exchangeOnly ? 'Exchange' : listingType}
                  onChange={(event) =>
                    handleListingTypeChange(event.target.value)
                  }
                  className="w-full rounded-xl border border-line bg-cream text-charcoal px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                >
                  <option value="">Sale or exchange</option>
                  {LISTING_TYPES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-charcoal mb-1.5">
                  Sort by
                </label>
                <select
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value)}
                  className="w-full rounded-xl border border-line bg-cream text-charcoal px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-forest"
                >
                  {SORTS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label="Min price (₹)"
                type="number"
                min="0"
                inputMode="numeric"
                placeholder="0"
                value={minPrice}
                onChange={(event) => {
                  setMinPrice(event.target.value)
                  setPage(1)
                }}
              />

              <Input
                label="Max price (₹)"
                type="number"
                min="0"
                inputMode="numeric"
                placeholder="Any"
                value={maxPrice}
                onChange={(event) => {
                  setMaxPrice(event.target.value)
                  setPage(1)
                }}
              />
            </div>

            <div className="flex justify-end mt-2">
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X className="w-4 h-4 mr-1" /> Clear filters
              </Button>
            </div>
          </div>
        )}
      </div>

      {category && (
        <div className="mb-6 flex items-center gap-2 flex-wrap">
          <BookOpen className="w-4 h-4 text-forest" />
          <span className="font-medium text-charcoal">Category:</span>
          <span className="text-forest font-medium">{category}</span>
          <button
            type="button"
            onClick={() => handleCategoryChange('')}
            className="inline-flex items-center gap-1 text-xs text-charcoal/50 underline hover:text-charcoal"
          >
            <X className="w-3 h-3" /> Clear
          </button>
        </div>
      )}

      {exchangeOnly && (
        <div className="mb-6 flex items-center gap-2 flex-wrap">
          <BookOpen className="w-4 h-4 text-forest" />
          <span className="font-medium text-charcoal">Showing:</span>
          <span className="text-forest font-medium">Exchangeable books</span>
          <button
            type="button"
            onClick={clearExchangeFilter}
            className="inline-flex items-center gap-1 text-xs text-charcoal/50 underline hover:text-charcoal"
          >
            <X className="w-3 h-3" /> Clear
          </button>
        </div>
      )}

      {!loading && !error && books.length > 0 && (
        <p className="text-sm text-charcoal/50 mb-4">
          {books.length} {books.length === 1 ? 'book' : 'books'} found
          {appliedQuery ? ` for “${appliedQuery}”` : ''}
        </p>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 min-[1280px]:grid-cols-5">
          {Array.from({ length: 10 }).map((_, index) => (
            <Skeleton key={index} className="aspect-[3/4] w-full rounded-[18px]" />
          ))}
        </div>
      ) : error ? (
        <EmptyState
          type="search"
          title="Could not load books"
          message={error}
          action={loadBooks}
          actionLabel="Try again"
        />
      ) : visibleBooks.length === 0 ? (
        <EmptyState
          type="search"
          title="No books found"
          message={
            appliedQuery
              ? `Nothing matched “${appliedQuery}”. Try another search or clear filters.`
              : exchangeOnly
                ? 'No exchangeable books are available right now. Clear the exchange filter or browse every listing.'
                : 'Try adjusting your filters or browse every listing.'
          }
          action={clearFilters}
          actionLabel="Clear filters"
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 min-[1280px]:grid-cols-5">
          {visibleBooks.map((book) => (
            <BookCard key={book.BookID} book={book} />
          ))}
        </div>
      )}

      {!loading && !error && totalPages > 1 && (
        <div className="mt-10 flex justify-center items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={safePage === 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            Prev
          </Button>
          <span className="text-charcoal/60 text-sm">
            Page {safePage} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={safePage === totalPages}
            onClick={() =>
              setPage((value) => Math.min(totalPages, value + 1))
            }
          >
            Next
          </Button>
        </div>
      )}
    </div>
  )
}

function sortBooks(list, sortBy) {
  const sorted = [...list]

  if (sortBy === 'priceLow') {
    sorted.sort(
      (a, b) => (Number(a.Price) || 0) - (Number(b.Price) || 0),
    )
  } else if (sortBy === 'priceHigh') {
    sorted.sort(
      (a, b) => (Number(b.Price) || 0) - (Number(a.Price) || 0),
    )
  } else {
    sorted.sort(
      (a, b) =>
        new Date(b.AddedDate || 0).getTime() -
        new Date(a.AddedDate || 0).getTime(),
    )
  }

  return sorted
}

export default Books
