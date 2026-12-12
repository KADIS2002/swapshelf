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
  const pending = useRef(new Set())

  const refresh = useCallback(async () => {
    if (!userToken) {
      setBooks([])
      return
    }
    setLoading(true)
    try {
      setBooks(toList(await getMyWishlist(userToken), ['wishlist', 'books']))
    } catch (error) {
      setBooks([])
      toast.error(error.message || 'Could not load your wishlist')
    } finally {
      setLoading(false)
    }
  }, [userToken])

  useEffect(() => { refresh() }, [refresh])

  const isSaved = useCallback((bookId) => books.some((book) => String(book.BookID) === String(bookId)), [books])

  const toggle = useCallback(async (book) => {
    if (!userToken || !book?.BookID || pending.current.has(String(book.BookID))) return false
    const bookId = String(book.BookID)
    pending.current.add(bookId)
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
    }
  }, [isSaved, userToken])

  const value = useMemo(() => ({ books, count: books.length, loading, refresh, isSaved, toggle }), [books, loading, refresh, isSaved, toggle])
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
}

export function useWishlist() {
  const context = useContext(WishlistContext)
  if (!context) throw new Error('useWishlist must be used within WishlistProvider')
  return context
}
