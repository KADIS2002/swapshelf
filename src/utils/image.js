// Book covers are stored as a URL in the sheet (there is no file storage in the
// Apps Script backend), so we have to make the URL point at an actual image.
// A lot of users paste a Google Drive "share" link, which is an HTML page and
// therefore cannot be shown in an <img>. This turns the common cases into
// direct image URLs and quietly ignores local file paths.

const PLACEHOLDER_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="400" height="560" viewBox="0 0 400 560">
  <rect width="400" height="560" fill="#E6DBCB"/>
  <rect x="70" y="120" width="260" height="320" rx="18" fill="#F8F3EA" stroke="#4A2C1A" stroke-opacity="0.15" stroke-width="3"/>
  <path d="M120 190h160M120 235h160M120 280h120" stroke="#4A2C1A" stroke-opacity="0.25" stroke-width="10" stroke-linecap="round"/>
  <circle cx="200" cy="360" r="34" fill="#4A2C1A" fill-opacity="0.08"/>
  <path d="M200 344v32M184 360h32" stroke="#4A2C1A" stroke-opacity="0.35" stroke-width="5" stroke-linecap="round"/>
  <text x="200" y="490" text-anchor="middle" font-family="Inter, sans-serif" font-size="18" fill="#4A2C1A" fill-opacity="0.5">No cover image</text>
</svg>
`

export const IMAGE_PLACEHOLDER = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  PLACEHOLDER_SVG.trim(),
)}`

function googleDriveId(url) {
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{10,})/,
    /[?&]id=([a-zA-Z0-9_-]{10,})/,
    /\/d\/([a-zA-Z0-9_-]{10,})/,
  ]

  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match) return match[1]
  }

  return null
}

/**
 * Returns a URL that can be used directly in an <img src>, or an empty string
 * when the value is not a usable remote image.
 */
export function normalizeImageUrl(raw) {
  if (!raw) return ''

  let url = String(raw).trim()
  if (!url) return ''

  // Data URLs (e.g. a pasted base64 image) are already renderable.
  if (/^data:image\//i.test(url)) return url

  // Local filesystem paths cannot be used by the browser.
  if (/^(file:|blob:)/i.test(url) || /^[a-zA-Z]:[\\/]/.test(url)) return ''

  if (/^\/\//.test(url)) url = `https:${url}`

  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`
  }

  // Mixed content is blocked when the site is served over HTTPS.
  if (/^http:\/\//i.test(url)) url = url.replace(/^http:\/\//i, 'https://')

  if (!/^https?:\/\//i.test(url)) return ''

  if (/drive\.google\.com/i.test(url)) {
    const id = googleDriveId(url)
    if (id) return `https://lh3.googleusercontent.com/d/${id}=w600`
    return ''
  }

  return url
}

function isCloudinaryTransformation(part) {
  return /^(?:a|ac|af|ar|b|bo|c|co|d|dpr|e|f|fl|g|h|if|ki|l|o|q|r|so|t|u|vc|w|x|y|z)_[A-Za-z0-9.$:-]+(?:,(?:a|ac|af|ar|b|bo|c|co|d|dpr|e|f|fl|g|h|if|ki|l|o|q|r|so|t|u|vc|w|x|y|z)_[A-Za-z0-9.$:-]+)*$/.test(part)
}

function cloudinaryImageAtWidth(url, width) {
  const marker = '/image/upload/'
  const markerIndex = url.indexOf(marker)
  if (markerIndex < 0 || !/^https:\/\/res\.cloudinary\.com\/[^/]+\//i.test(url)) return ''
  // Signed delivery URLs cannot safely be transformed without regenerating
  // their signature, so leave those URLs exactly as stored.
  if (/\/s--[^/]+--\//i.test(url) || /[?#]/.test(url)) return ''

  const prefix = url.slice(0, markerIndex + marker.length)
  const parts = url.slice(markerIndex + marker.length).split('/')
  let insertAt = 0
  while (insertAt < parts.length && isCloudinaryTransformation(parts[insertAt])) insertAt += 1

  // Keep existing transforms first, then resize, then let Cloudinary choose
  // the final format and quality for the requesting browser.
  const transforms = parts.slice(0, insertAt)
    .map((part) => part.split(',').filter((token) => token !== 'f_auto' && !token.startsWith('q_auto')).join(','))
    .filter(Boolean)
  const resource = parts.slice(insertAt)
  return prefix + [...transforms, `c_limit,w_${width}`, 'f_auto', 'q_auto', ...resource].join('/')
}

/**
 * Drive and Cloudinary can serve resized variants without changing the stored
 * image URL. Other hosts are returned untouched because we cannot safely
 * assume they support resizing parameters.
 */
export function getResponsiveImageSources(raw, fallbackWidth = 320) {
  const normalized = normalizeImageUrl(raw)
  if (!normalized) return { src: '', srcSet: '' }

  if (/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//i.test(normalized)) {
    const fallback = cloudinaryImageAtWidth(normalized, fallbackWidth)
    if (!fallback) return { src: normalized, srcSet: '' }
    const widths = [160, 320, 480, 600, 1000]
    return {
      src: fallback,
      srcSet: widths
        .map((width) => `${cloudinaryImageAtWidth(normalized, width)} ${width}w`)
        .join(', '),
    }
  }

  let id = null
  if (/drive\.google\.com/i.test(String(raw || ''))) {
    id = googleDriveId(String(raw))
  } else if (/lh3\.googleusercontent\.com/i.test(normalized)) {
    id = googleDriveId(normalized)
  }

  if (!id) return { src: normalized, srcSet: '' }

  const widths = [160, 320, 480, 600, 1000]
  const srcSet = widths
    .map((width) => `https://lh3.googleusercontent.com/d/${id}=w${width} ${width}w`)
    .join(', ')
  return {
    src: `https://lh3.googleusercontent.com/d/${id}=w${fallbackWidth}`,
    srcSet,
  }
}

export function isProbablyImageUrl(raw) {
  return !!normalizeImageUrl(raw)
}
