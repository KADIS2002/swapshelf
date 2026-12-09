import { useEffect, useState } from 'react'
import { IMAGE_PLACEHOLDER, normalizeImageUrl } from '../../utils/image'

const BookCover = ({ imageURL, className, alt = 'Book cover' }) => {
  const src = normalizeImageUrl(imageURL)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  return (
    <img
      src={failed || !src ? IMAGE_PLACEHOLDER : src}
      alt={alt}
      className={className}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

export default BookCover
