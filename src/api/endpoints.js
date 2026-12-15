import { cachedPost, invalidateReadCache } from './client'

export { invalidateReadCache }

// Helper: every call is POST to the same URL with { action, ...params }.
// The Apps Script backend always answers HTTP 200, but reports failures in the
// body as { success:false, error, code }. Turn those into rejected promises so
// callers can show real errors instead of treating them as success.
const call = async (action, params = {}, requestOptions = {}) => {
  const isConversationAction =
    action === 'createConnectionRequest' || action === 'startBookConversation'
  // Stringify explicitly so axios keeps the text/plain content type (see
  // client.js for why we avoid application/json here).
  console.debug('[API] Calling Apps Script action', {
    action,
    ...(isConversationAction
      ? {
          connectionType: params.connectionType,
          offeredBookId: params.offeredBookId,
          bookId: params.bookId,
        }
      : {}),
  })
  let body
  try {
    body = await cachedPost(action, params, requestOptions)
  } catch (err) {
    console.error('[API] Apps Script transport error', {
      action,
      success: false,
      code: err?.code,
      message: err?.message,
    })
    throw err
  }

  if (!body || typeof body !== 'object') {
    console.error('[API] Invalid Apps Script response', { action, success: false })
    throw {
      message: 'Unexpected response from the server. Please try again.',
      code: 500,
    }
  }

  if (body.success === false) {
    const error = {
      message: body?.error || body?.message || 'Request failed',
      code: body?.code || 500,
    }
    console.error('[API] Apps Script action failed', {
      action,
      success: false,
      code: error.code,
      message: error.message,
    })

    // An authenticated request that comes back 401 usually means the token is
    // bad or expired. But the backend also uses 401 for "current password is
    // incorrect", which must NOT log the user out.
    const isPasswordError = /password/i.test(error.message)

    if (params.token && Number(error.code) === 401 && !isPasswordError) {
      window.dispatchEvent(
        new CustomEvent('swapshelf:session-expired', {
          detail: { token: params.token, message: error.message },
        }),
      )
    }

    throw error
  }

  console.debug('[API] Apps Script action succeeded', {
    action,
    success: true,
    message: body.message,
    ...(isConversationAction
      ? {
          connectionId: body.data?.ConnectionID,
          status: body.data?.Status,
          connectionType: body.data?.ConnectionType,
          isNew: body.data?.IsNew,
        }
      : {}),
  })
  return body.data
}

// ───────────────────────── PUBLIC / USER AUTH ─────────────────────────
export const registerUser = (payload) =>
  call('registerUser', payload)

export const loginUser = (payload) =>
  call('loginUser', payload)

export const adminLogin = (payload) =>
  call('adminLogin', payload)

// ───────────────────────── BOOKS (PUBLIC) ─────────────────────────
export const getBooks = (params = {}, requestOptions = {}) =>
  call('getBooks', params, requestOptions)

export const getBookById = (bookId, token, requestOptions = {}) =>
  call('getBookById', { bookId, ...(token ? { token } : {}) }, requestOptions)

export const searchBooks = (query, token) =>
  call('searchBooks', { query, ...(token ? { token } : {}) })

export const filterBooks = (category, token) =>
  call('filterBooks', { category, ...(token ? { token } : {}) })

// ───────────────────────── USER PROFILE ─────────────────────────
export const getUserProfile = (token) =>
  call('getUserProfile', { token })

export const updateUserProfile = (payload) =>
  call('updateUserProfile', payload)

// ───────────────────────── MY BOOKS ─────────────────────────
export const addBook = (payload) =>
  call('addBook', payload)

export const updateBook = (payload) =>
  call('updateBook', payload)

export const deleteBook = (payload) =>
  call('deleteBook', payload)

export const getMyBooks = (token) =>
  call('getMyBooks', { token })
export const getMyWishlist = (token) => call('getMyWishlist', { token })
export const addToWishlist = (payload) => call('addToWishlist', payload)
export const removeFromWishlist = (payload) => call('removeFromWishlist', payload)

export const createConnectionRequest = (payload) => call('createConnectionRequest', payload)
export const startBookConversation = (payload) => call('startBookConversation', payload)
export const getMyConnections = (token) => call('getMyConnections', { token })
export const respondToConnectionRequest = (payload) => call('respondToConnectionRequest', payload)
export const getMyConversations = (token) => call('getMyConversations', { token })
export const getMessages = (token, connectionId, page, pageSize) =>
  call('getMessages', { token, connectionId, page, pageSize })
export const sendMessage = (payload) => call('sendMessage', payload)
export const initiateBookDeal = (payload) => call('initiateBookDeal', payload)
export const respondToBookDeal = (payload) => call('respondToBookDeal', payload)
export const updateReservedDealStatus = (payload) => call('updateReservedDealStatus', payload)
export const getMyBuyerConfirmations = (token) => call('getMyBuyerConfirmations', { token })
export const respondToBuyerConfirmation = (payload) => call('respondToBuyerConfirmation', payload)
export const markMessagesRead = (payload) => call('markMessagesRead', payload)
export const closeConnection = (payload) => call('closeConnection', payload)
export const blockUser = (payload) => call('blockUser', payload)
export const reportConversation = (payload) => call('reportConversation', payload)

// ───────────────────── WHATSAPP CONTACT WORKFLOW ─────────────────────
// Clicking "Connect via WhatsApp" records the interest and returns a wa.me
// URL. The actual transaction happens on WhatsApp; SwapShelf only tracks it.
export const recordWhatsAppConnection = (payload) =>
  call('recordWhatsAppConnection', payload)
export const submitWhatsAppExchangeOffer = (payload) => call('submitWhatsAppExchangeOffer', payload)
export const selectWhatsAppExchangeBook = (payload) => call('selectWhatsAppExchangeBook', payload)

export const getMyConnectionHistory = (token) =>
  call('getMyConnectionHistory', { token })

export const getOwnerContactFollowUps = (token) =>
  call('getOwnerContactFollowUps', { token })

export const confirmWhatsAppDeal = (payload) =>
  call('confirmWhatsAppDeal', payload)

// ───────────────────────── ORDERS ─────────────────────────
export const createOrder = (payload) =>
  call('createOrder', payload)

export const cancelOrder = (payload) =>
  call('cancelOrder', payload)

export const getMyOrders = (token) =>
  call('getMyOrders', { token })

// ───────────────────────── EXCHANGES (USER) ─────────────────────────
export const createExchange = (payload) =>
  call('createExchange', payload)

export const getMyExchanges = (token) =>
  call('getMyExchanges', { token })

export const ownerApproveExchange = (payload) =>
  call('ownerApproveExchange', payload)

export const ownerRejectExchange = (payload) =>
  call('ownerRejectExchange', payload)

export const submitInboundTracking = (payload) =>
  call('submitInboundTracking', payload)

export const saveMyExchangeAddress = (payload) =>
  call('saveMyExchangeAddress', payload)

export const getMyExchangeAddress = (token, exchangeId) =>
  call('getMyExchangeAddress', { token, exchangeId })

export const getMyExchangeShipments = (token, exchangeId) =>
  call('getMyExchangeShipments', { token, exchangeId })

export const confirmExchangeReceipt = (payload) =>
  call('confirmExchangeReceipt', payload)

export const reportExchangeProblem = (payload) =>
  call('reportExchangeProblem', payload)

export const getExchangeCentre = (token) =>
  call('getExchangeCentre', { token })

// ───────────────────────── NOTIFICATIONS ─────────────────────────
export const getMyNotifications = (token) =>
  call('getMyNotifications', { token })

export const markNotificationRead = (payload) =>
  call('markNotificationRead', payload)

export const markAllNotificationsRead = (token) =>
  call('markAllNotificationsRead', { token })

// ───────────────────────── REPORTS ─────────────────────────
export const submitReport = (payload) =>
  call('submitReport', payload)

// ───────────────────────── ADMIN ─────────────────────────
export const getDashboardStats = (token) =>
  call('getDashboardStats', { token })
export const getAdminTransactions = (token) => call('getAdminTransactions', { token })
export const getAdminConnections = (token) => call('getAdminConnections', { token })
export const adminRestoreListing = (payload) => call('adminRestoreListing', payload)
export const adminReviewTransaction = (payload) => call('adminReviewTransaction', payload)

export const getAllUsers = (token, status) =>
  call('getAllUsers', { token, ...(status ? { status } : {}) })

export const updateUserStatus = (payload) =>
  call('updateUserStatus', payload)

export const getAllBooks = (token, status) =>
  call('getAllBooks', { token, ...(status ? { status } : {}) })

export const approveBook = (payload) =>
  call('approveBook', payload)

export const rejectBook = (payload) =>
  call('rejectBook', payload)

export const adminDeleteBook = (payload) =>
  call('adminDeleteBook', payload)

export const getAllOrders = (token, status) =>
  call('getAllOrders', { token, ...(status ? { status } : {}) })

export const updateOrderStatus = (payload) =>
  call('updateOrderStatus', payload)

export const getAllExchanges = (token, status) =>
  call('getAllExchanges', { token, ...(status ? { status } : {}) })

export const getPendingExchanges = (token, status) =>
  call('getPendingExchanges', { token, ...(status ? { status } : {}) })

export const getAdminExchangeDetails = (token, exchangeId) =>
  call('getAdminExchangeDetails', { token, exchangeId })

export const approveExchange = (payload) =>
  call('approveExchange', payload)

export const rejectExchange = (payload) =>
  call('rejectExchange', payload)

export const adminRecordInboundReceipt = (payload) =>
  call('adminRecordInboundReceipt', payload)

export const adminRecordInspection = (payload) =>
  call('adminRecordInspection', payload)

export const adminCreateShipment = (payload) =>
  call('adminCreateShipment', payload)

export const adminUpdateShipment = (payload) =>
  call('adminUpdateShipment', payload)

export const adminUpdateShipmentStatus = (payload) =>
  call('adminUpdateShipmentStatus', payload)

export const adminRecordOutboundDispatch = (payload) =>
  call('adminRecordOutboundDispatch', payload)

export const adminResolveExchangeDispute = (payload) =>
  call('adminResolveExchangeDispute', payload)

export const adminCancelExchange = (payload) =>
  call('adminCancelExchange', payload)

export const adminSetExchangeCentre = (payload) =>
  call('adminSetExchangeCentre', payload)

export const getAllReports = (token, status) =>
  call('getAllReports', { token, ...(status ? { status } : {}) })

export const updateReportStatus = (payload) =>
  call('updateReportStatus', payload)

export const getReportedConversations = (token) =>
  call('getReportedConversations', { token })
export const getReportedConversation = (token, reportId) =>
  call('getReportedConversation', { token, reportId })
export const resolveConversationReport = (payload) =>
  call('resolveConversationReport', payload)
