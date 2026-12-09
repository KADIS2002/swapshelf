// Small helpers to normalize backend payloads. The API layer already unwraps
// `{ success, data }`, but these keep pages resilient if an endpoint returns an
// array directly or wraps the list in a named property.

export function toList(payload, keys = []) {
  if (Array.isArray(payload)) return payload
  if (!payload || typeof payload !== 'object') return []

  for (const key of keys) {
    if (Array.isArray(payload[key])) return payload[key]
  }

  if (Array.isArray(payload.data)) return payload.data
  if (Array.isArray(payload.items)) return payload.items
  if (Array.isArray(payload.results)) return payload.results

  return []
}

export function toObject(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return {}
  }

  if (
    payload.data &&
    typeof payload.data === 'object' &&
    !Array.isArray(payload.data)
  ) {
    return payload.data
  }

  return payload
}

export function toNumber(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

// The sheet contains spellings like "Self Help" and "Self-help". Compare
// categories ignoring case, spaces, and punctuation so filters stay consistent.
export function sameCategory(a, b) {
  const norm = (value) =>
    String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
  return norm(a) === norm(b)
}
