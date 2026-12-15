import { useEffect, useState } from 'react'
import { getResponsiveImageSources, IMAGE_PLACEHOLDER } from '../../utils/image'

const BookCover = ({ imageURL, className, alt = 'Book cover', loading = 'lazy', priority = false, imageWidth = 320, sizes = '240px', placeholderImageURL }) => {
  const { src, srcSet } = getResponsiveImageSources(imageURL, imageWidth)
  const placeholderSrc = placeholderImageURL
    ? getResponsiveImageSources(placeholderImageURL, 320).src
    : ''
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  return (
    <img
      src={failed || !src ? IMAGE_PLACEHOLDER : src}
      srcSet={!failed ? srcSet || undefined : undefined}
      sizes={srcSet ? sizes : undefined}
      alt={alt}
      className={className}
      width="400"
      height="560"
      loading={priority ? 'eager' : loading}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      style={{
        backgroundColor: '#E6DBCB',
        ...(placeholderSrc ? {
          backgroundImage: `url("${placeholderSrc.replace(/["\\\n\r]/g, '\\$&')}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        } : {}),
      }}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  )
}

export default BookCover
