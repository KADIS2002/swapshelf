// Book covers are stored as a URL in the sheet (there is no file storage in the
// Apps Script backend), so we have to make the URL point at an actual image.
// A lot of users paste a Google Drive "share" link, which is an HTML page and
// therefore cannot be shown in an <img>. This turns the common cases into
// direct image URLs and quietly ignores local file paths.

const PLACEHOLDER_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="400" height="560" viewBox="0 0 400 560">
  <rect width="400" height="560" fill="#D7E5D5"/>
  <rect x="70" y="120" width="260" height="320" rx="18" fill="#F8F6F0" stroke="#244B3B" stroke-opacity="0.15" stroke-width="3"/>
  <path d="M120 190h160M120 235h160M120 280h120" stroke="#244B3B" stroke-opacity="0.25" stroke-width="10" stroke-linecap="round"/>
  <circle cx="200" cy="360" r="34" fill="#244B3B" fill-opacity="0.08"/>
  <path d="M200 344v32M184 360h32" stroke="#244B3B" stroke-opacity="0.35" stroke-width="5" stroke-linecap="round"/>
  <text x="200" y="490" text-anchor="middle" font-family="Inter, sans-serif" font-size="18" fill="#244B3B" fill-opacity="0.5">No cover image</text>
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
    if (id) return `https://lh3.googleusercontent.com/d/${id}=w1000`
    return ''
  }

  return url
}

export function isProbablyImageUrl(raw) {
  return !!normalizeImageUrl(raw)
}
