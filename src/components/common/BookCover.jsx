import { useEffect, useRef, useState } from 'react'
import { IMAGE_PLACEHOLDER, normalizeImageUrl } from '../../utils/image'

const BookCover = ({ imageURL, className, alt = 'Book cover', loading = 'lazy', priority = false }) => {
  const src = normalizeImageUrl(imageURL)
  const [failed, setFailed] = useState(false)
  const loadStartedAt = useRef(typeof performance !== 'undefined' ? performance.now() : Date.now())

  useEffect(() => {
    setFailed(false)
    loadStartedAt.current = typeof performance !== 'undefined' ? performance.now() : Date.now()
  }, [src])

  const reportImageLoad = () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    console.debug('[PERF] Book cover load_ms', Math.round(now - loadStartedAt.current))
  }

  return (
    <img
      src={failed || !src ? IMAGE_PLACEHOLDER : src}
      alt={alt}
      className={className}
      width="400"
      height="560"
      loading={priority ? 'eager' : loading}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      style={{ backgroundColor: '#E6DBCB' }}
      referrerPolicy="no-referrer"
      onLoad={reportImageLoad}
      onError={() => setFailed(true)}
    />
  )
}

export default BookCover
