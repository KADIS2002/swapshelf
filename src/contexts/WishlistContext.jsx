import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from './AuthContext'
import { addToWishlist, getMyWishlist, removeFromWishlist } from '../api/endpoints'
import { toList } from '../utils/normalize'

const WishlistContext = createContext(null)

export function WishlistProvider({ children }) {
  const { userToken } = useAuth()
  const [books, setBooks] = useState([])
  const [loading, setLoading] = useState(false)
  const [pendingIds, setPendingIds] = useState([])
  const pending = useRef(new Set())
  const requestId = useRef(0)

  const refresh = useCallback(async () => {
    const currentRequest = ++requestId.current
    if (!userToken) {
      setBooks([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const result = toList(await getMyWishlist(userToken), ['wishlist', 'books'])
      if (currentRequest === requestId.current) {
        const unique = new Map()
        result.forEach((book) => {
          if (book?.BookID != null) unique.set(String(book.BookID), book)
        })
        setBooks([...unique.values()])
      }
    } catch (error) {
      if (currentRequest === requestId.current) toast.error(error.message || 'Could not load your wishlist')
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }, [userToken])

  useEffect(() => { refresh() }, [refresh])

  const isSaved = useCallback((bookId) => books.some((book) => String(book.BookID) === String(bookId)), [books])
  const isPending = useCallback((bookId) => pendingIds.includes(String(bookId)), [pendingIds])

  const toggle = useCallback(async (book) => {
    if (!userToken || !book?.BookID || pending.current.has(String(book.BookID))) return false
    const bookId = String(book.BookID)
    pending.current.add(bookId)
    setPendingIds((current) => current.includes(bookId) ? current : [...current, bookId])
    try {
      if (isSaved(bookId)) {
        await removeFromWishlist({ token: userToken, bookId })
        setBooks((current) => current.filter((item) => String(item.BookID) !== bookId))
        toast.success('Removed from your wishlist')
      } else {
        await addToWishlist({ token: userToken, bookId })
        setBooks((current) => current.some((item) => String(item.BookID) === bookId) ? current : [{ ...book }, ...current])
        toast.success('Added to your wishlist')
      }
      return true
    } catch (error) {
      toast.error(error.message || 'Could not update your wishlist')
      return false
    } finally {
      pending.current.delete(bookId)
      setPendingIds((current) => current.filter((id) => id !== bookId))
    }
  }, [isSaved, userToken])

  const value = useMemo(() => ({ books, count: books.length, loading, refresh, isSaved, isPending, toggle }), [books, loading, refresh, isSaved, isPending, toggle])
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
}

export function useWishlist() {
  const context = useContext(WishlistContext)
  if (!context) throw new Error('useWishlist must be used within WishlistProvider')
  return context
}
