import axios from 'axios'

export const API_BASE =
  'https://script.google.com/macros/s/AKfycbz4lCN_BXmQ52-fG2iP3u08n92cxyASuORxTrCAdQYZZne11GnntI8s4B90B1j02CsMKg/exec'

// Google Apps Script web apps do not answer CORS preflight (OPTIONS) requests.
// Sending pplication/json triggers a preflight and the browser blocks the
// call, even though the request works from tools like curl/Postman. Using a
// "simple" content type avoids the preflight; Apps Script still reads the raw
// JSON string from e.postData.contents.
export const apiClient = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
  headers: {
    'Content-Type': 'text/plain;charset=utf-8',
  },
})

apiClient.interceptors.response.use(
  (res) => res.data,
  (err) => {
    const msg =
      err.response?.data?.error ||
      err.response?.data?.message ||
      err.message ||
      'Request failed'
    const code = err.response?.data?.code || err.response?.status || 500
    return Promise.reject({ message: msg, code })
  },
)

// Small in-memory read cache for safe, idempotent public/book lookups.
// This reduces duplicate API calls during navigation/rerenders.
// NEVER cache user-private data (wishlist, connections, notifications, profile, orders, admin).
const READ_CACHE_TTL_MS = 45000
const readCache = new Map() // key -> {expires, promise|value, type}
const inflight = new Map() // key -> promise

const CACHEABLE_READ_ACTIONS = new Set(['getBooks', 'searchBooks', 'filterBooks', 'getBookById'])
const MUTATING_ACTION_PREFIXES = ['add', 'update', 'delete', 'approve', 'reject', 'admin', 'create', 'cancel', 'submit', 'record', 'confirm', 'respond', 'mark', 'save', 'close', 'block', 'report', 'register', 'login', 'remove', 'start', 'initiate', 'select']

function isCacheable(action, params) {
  if (!CACHEABLE_READ_ACTIONS.has(action)) return false
  // getBookById can differ for owner/admin (pending/rejected visibility), so
  // only cache anonymous/public requests.
  if (action === 'getBookById') return !params.token
  // Public marketplace queries are cacheable; authenticated ones include
  // viewer-specific exclusion, so skip when token is present.
  if (action === 'getBooks' || action === 'searchBooks' || action === 'filterBooks') return !params.token
  return false
}

function stableKey(action, params) {
  const normalized = {}
  Object.keys(params || {}).sort().forEach((k) => {
    const v = params[k]
    if (v === undefined || v === null || v === '') return
    normalized[k] = v
  })
  return action + ':' + JSON.stringify(normalized)
}

export function invalidateReadCache(actions) {
  if (!actions) { readCache.clear(); inflight.clear(); return }
  const list = Array.isArray(actions) ? actions : [actions]
  for (const key of [...readCache.keys()]) {
    if (list.some((a) => key.startsWith(a + ':') || key === a)) readCache.delete(key)
  }
  for (const key of [...inflight.keys()]) {
    if (list.some((a) => key.startsWith(a + ':') || key === a)) inflight.delete(key)
  }
}

function shouldInvalidateAfter(action) {
  const a = String(action || '')
  return MUTATING_ACTION_PREFIXES.some((p) => a === p || a.startsWith(p)) && !a.startsWith('get')
}

export async function cachedPost(action, params = {}, options = {}) {
  const key = stableKey(action, params)
  const canCache = !options.skipCache && isCacheable(action, params)
  if (canCache) {
    const hit = readCache.get(key)
    if (hit && hit.expires > Date.now()) return hit.value
    if (inflight.has(key)) return inflight.get(key)
  }

  const request = (async () => {
    const body = await apiClient.post('', JSON.stringify({ action, ...params }))
    return body
  })()

  if (canCache) inflight.set(key, request)
  try {
    const body = await request
    if (canCache && body && body.success !== false) {
      readCache.set(key, { expires: Date.now() + READ_CACHE_TTL_MS, value: body })
    }
    if (shouldInvalidateAfter(action)) {
      // Any mutation may affect book availability/lists/details.
      invalidateReadCache(['getBooks', 'searchBooks', 'filterBooks', 'getBookById'])
    }
    return body
  } finally {
    inflight.delete(key)
  }
}
