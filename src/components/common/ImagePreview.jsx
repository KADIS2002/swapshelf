import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { IMAGE_PLACEHOLDER, normalizeImageUrl } from '../../utils/image'

const ImagePreview = ({ url }) => {
  const normalized = normalizeImageUrl(url)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [normalized])

  if (!url || !String(url).trim()) return null

  const hasError = !normalized || failed

  return (
    <div className="mb-4 flex items-start gap-3">
      <img
        src={hasError ? IMAGE_PLACEHOLDER : normalized}
        alt="Book cover preview"
        className="w-16 h-20 object-cover rounded-lg border border-charcoal/10 bg-sage shrink-0"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />

      <div className="text-xs font-sans pt-1">
        {!normalized ? (
          <p className="text-red-600 flex items-center gap-1">
            <ImageOff className="w-3.5 h-3.5" />
            That doesn’t look like a direct image link.
          </p>
        ) : failed ? (
          <p className="text-red-600 flex items-center gap-1">
            <ImageOff className="w-3.5 h-3.5" />
            The image loaded but the link is blocked or broken.
          </p>
        ) : (
          <p className="text-forest font-medium">Image preview</p>
        )}
        <p className="text-charcoal/50 mt-1 leading-relaxed">
          Use a direct image URL ending in `.jpg`, `.png`, `.webp`, or a public
          Google Drive file link.
        </p>
      </div>
    </div>
  )
}

export default ImagePreview
