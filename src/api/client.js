import axios from 'axios'

export const API_BASE =
  'https://script.google.com/macros/s/AKfycbz4lCN_BXmQ52-fG2iP3u08n92cxyASuORxTrCAdQYZZne11GnntI8s4B90B1j02CsMKg/exec'

// Google Apps Script web apps do not answer CORS preflight (OPTIONS) requests.
// Sending `application/json` triggers a preflight and the browser blocks the
// call, even though the request works from tools like curl/Postman. Using a
// "simple" content type avoids the preflight; Apps Script still reads the raw
// JSON string from `e.postData.contents`.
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
