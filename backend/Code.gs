/**
 * ============================================================================
 *  SWAPSHELF BACKEND  (Buy / Sell / Exchange)  -  Code.gs
 *  Google Sheets = only database. One Web App URL, action-based routing.
 *
 *  Request  : POST JSON  { action: "loginUser", token: "...", ...params }
 *  Response : { success: true, message, data }  |  { success: false, error, code }
 *
 *  SwapShelf records WhatsApp interest clicks so owners can follow up. Users
 *  arrange all actual transactions independently on WhatsApp.
 *
 *  Files in this backend:
 *    Code.gs        - core config, routing, auth, users, books, orders, reports
 *    WhatsApp.gs    - click-to-chat connections, follow-ups, admin connection log
 *    Connections.gs - legacy conversation/deal helpers retained for old rows
 *    Exchange.gs    - central exchange workflow, courier, inspections, disputes
 * ============================================================================
 */

/* ───────────────────────────── CONFIG ───────────────────────────── */

var CONFIG = {
  VERSION: '3.8.1',
  TOKEN_TTL_SECONDS: 7 * 24 * 60 * 60,
  HASH_ITERATIONS: 500,
  MAX_LOGIN_ATTEMPTS: 5,
  LOCKOUT_SECONDS: 15 * 60,
  IMAGE_FOLDER_NAME: 'BookPlatform Images',
  MAX_IMAGE_BYTES: 2 * 1024 * 1024,
  DEFAULT_PAGE_SIZE: 50,
  MAX_PAGE_SIZE: 100
};

var SHEET = {
  USERS: 'USERS',
  BOOKS: 'BOOKS',
  ORDERS: 'ORDERS',
  EXCHANGE: 'EXCHANGE',
  CONNECTIONS: 'CONNECTIONS',
  MESSAGES: 'MESSAGES',
  USER_BLOCKS: 'USER_BLOCKS',
  CONVERSATION_REPORTS: 'CONVERSATION_REPORTS',
  CONNECTION_AUDIT: 'CONNECTION_AUDIT',
  REPORTS: 'REPORTS',
  SHIPMENTS: 'EXCHANGE_SHIPMENTS',
  ADDRESSES: 'EXCHANGE_PRIVATE_ADDRESSES',
  INSPECTIONS: 'EXCHANGE_INSPECTIONS',
  NOTIFICATIONS: 'NOTIFICATIONS',
  WISHLIST: 'WISHLIST',
  LEGACY_MESSAGES: 'CONNECTION_MESSAGES',
  LEGACY_NOTIFICATIONS: 'EXCHANGE_NOTIFICATIONS',
  DISPUTES: 'EXCHANGE_DISPUTES',
  AUDIT: 'EXCHANGE_AUDIT_LOG'
};

var HEADERS = {
  USERS: ['UserID', 'Name', 'Email', 'Phone', 'District', 'Role', 'Status', 'JoinedDate', 'PasswordHash', 'Salt'],
  BOOKS: ['BookID', 'SellerID', 'Title', 'Author', 'Category', 'Condition', 'ImageURL', 'ListingType', 'Price', 'Status', 'District', 'AddedDate', 'ReservedExchangeID', 'RejectionReason', 'ReservationDate', 'CompletedDate', 'FollowUpDate', 'Description'],
  ORDERS: ['OrderID', 'BookID', 'BuyerID', 'SellerID', 'Date', 'Amount', 'PaymentStatus', 'OrderStatus'],
  EXCHANGE: [
    'ExchangeID', 'OfferedBookID', 'OfferedByUserID', 'WantedBookID', 'WantedFromUserID',
    'Date', 'Message', 'Status', 'OwnerResponse', 'OwnerReason', 'OwnerResponseAt',
    'AdminResponse', 'AdminResponseAt', 'AdminReason', 'ExchangeStatus',
    'RequesterConfirmed', 'OwnerConfirmed', 'RequesterConfirmedAt', 'OwnerConfirmedAt',
    'CompletedAt', 'UpdatedAt', 'DisputeStatus'
  ],
  CONNECTIONS: ['ConnectionID', 'RequesterID', 'OwnerID', 'BookID', 'BookTitle', 'OfferedBookID', 'ConnectionType', 'InitialMessage', 'Status', 'CreatedAt', 'UpdatedAt', 'AcceptedAt', 'RejectedAt', 'ClosedAt', 'DealID', 'DealBookID', 'DealOwnerID', 'InterestedUserID', 'DealInitiatedAt', 'ReservationDate', 'DealStatus', 'OwnerResponse', 'OwnerResponseAt', 'DealFollowUpStatus', 'FollowUpDate', 'DealCompletedAt', 'DealOutcome', 'BuyerConfirmationRequestedAt', 'BuyerConfirmedAt', 'BuyerIssueReportedAt', 'BuyerIssueDetails', 'BuyerConfirmationReminderSentAt', 'AdminReviewStatus', 'AdminReviewNotes', 'AdminReviewedAt', 'AdminReviewedByID', 'DealBookReleasedAt', 'OfferedBookReleasedAt', 'OfferedBookIDs', 'SelectedOfferedBookID'],
  MESSAGES: ['MessageID', 'ConnectionID', 'SenderID', 'ReceiverID', 'Message', 'CreatedAt', 'IsRead'],
  USER_BLOCKS: ['BlockID', 'BlockerID', 'BlockedUserID', 'CreatedAt'],
  CONVERSATION_REPORTS: ['ReportID', 'ConnectionID', 'ReportedByID', 'ReportedUserID', 'Reason', 'Details', 'Status', 'CreatedAt', 'ReviewedAt', 'ReviewedByID', 'Resolution'],
  CONNECTION_AUDIT: ['AuditID', 'ConnectionID', 'ActorID', 'Action', 'PreviousStatus', 'NewStatus', 'Details', 'CreatedAt'],
  REPORTS: ['ReportID', 'ReportedByUserID', 'BookID', 'Reason', 'Date', 'Status'],
  SHIPMENTS: [
    'ShipmentID', 'ExchangeID', 'ShipmentLeg', 'SenderUserID', 'ReceiverUserID',
    'CourierCompany', 'BookingReference', 'TrackingNumber', 'TrackingURL',
    'ShipmentStatus', 'BookedAt', 'PickupDate', 'DispatchDate', 'ExpectedDeliveryDate',
    'DeliveredAt', 'ReceivedAtCentre', 'ProofURL', 'AdminNotes', 'CreatedAt', 'UpdatedAt'
  ],
  ADDRESSES: [
    'AddressID', 'ExchangeID', 'UserID', 'FullName', 'Phone',
    'PickupAddressLine1', 'PickupAddressLine2', 'PickupCity', 'PickupDistrict',
    'PickupState', 'PickupPincode', 'DeliveryAddressLine1', 'DeliveryAddressLine2',
    'DeliveryCity', 'DeliveryDistrict', 'DeliveryState', 'DeliveryPincode',
    'CreatedAt', 'UpdatedAt'
  ],
  INSPECTIONS: [
    'InspectionID', 'ExchangeID', 'BookID', 'ExpectedOwnerID', 'ReceivedAtCentre',
    'ConditionListed', 'ConditionReceived', 'InspectionResult', 'InspectionNotes',
    'InspectionImageURL', 'InspectedByAdminID', 'InspectedAt'
  ],
  NOTIFICATIONS: ['NotificationID', 'UserID', 'ConnectionID', 'Title', 'Message', 'Type', 'IsRead', 'CreatedAt', 'ReminderDealID', 'ReminderType', 'DeliveryStatus', 'BookID', 'BookTitle'],
  WISHLIST: ['WishlistID', 'UserID', 'BookID', 'AddedAt'],
  LEGACY_NOTIFICATIONS: ['NotificationID', 'UserID', 'ExchangeID', 'ConnectionID', 'Title', 'Message', 'Type', 'IsRead', 'CreatedAt'],
  LEGACY_MESSAGES: ['MessageID', 'ConnectionID', 'SenderID', 'Message', 'CreatedAt'],
  DISPUTES: [
    'DisputeID', 'ExchangeID', 'ReportedByUserID', 'Reason', 'Description',
    'Status', 'AdminNotes', 'CreatedAt', 'UpdatedAt', 'ResolvedAt'
  ],
  AUDIT: [
    'LogID', 'ExchangeID', 'ActorID', 'ActorRole', 'Action', 'PreviousStatus',
    'NewStatus', 'Details', 'Timestamp'
  ]
};

var NON_TEXT_COLUMNS = { BOOKS: ['Price'], ORDERS: ['Amount'] };

var ID_PREFIX = {
  U: 'USERS', B: 'BOOKS', O: 'ORDERS', E: 'EXCHANGE', CN: 'CONNECTIONS', DL: 'CONNECTIONS', MSG: 'MESSAGES', R: 'REPORTS', WL: 'WISHLIST',
  N: 'NOTIFICATIONS', NT: 'LEGACY_NOTIFICATIONS', UB: 'USER_BLOCKS', CR: 'CONVERSATION_REPORTS', CA: 'CONNECTION_AUDIT',
  SH: 'SHIPMENTS', AD: 'ADDRESSES', IN: 'INSPECTIONS',
  DP: 'DISPUTES', LG: 'AUDIT'
};

var ROLE = { USER: 'User', ADMIN: 'Admin' };
var USER_STATUS = ['Active', 'Blocked'];
var BOOK_STATUS = {
  PENDING: 'Pending', AVAILABLE: 'Available', UNAVAILABLE: 'Unavailable', RESERVED: 'Reserved',
  EXCHANGE_RESERVED: 'Exchange Reserved', SOLD: 'Sold', EXCHANGED: 'Exchanged',
  REJECTED: 'Rejected'
};
var LISTING_TYPES = ['Sell', 'Exchange', 'Sell & Exchange'];
var CONDITIONS = ['New', 'Like New', 'Good', 'Fair', 'Poor'];
var ORDER_STATUS = { PENDING: 'Pending', CONFIRMED: 'Confirmed', COMPLETED: 'Completed', CANCELLED: 'Cancelled' };
var ORDER_TRANSITIONS = { Pending: ['Confirmed', 'Cancelled'], Confirmed: ['Completed', 'Cancelled'], Completed: [], Cancelled: [] };
var PAYMENT_STATUS = { PENDING: 'Pending', PAID: 'Paid', CANCELLED: 'Cancelled' };
var REPORT_STATUS = ['Pending', 'Reviewed', 'Resolved', 'Dismissed'];

// Canonical exchange lifecycle. Kept here so every file can reference it.
var EXCHANGE_STATUS = {
  PENDING_OWNER_APPROVAL: 'PENDING_OWNER_APPROVAL',
  REJECTED_BY_OWNER: 'REJECTED_BY_OWNER',
  PENDING_ADMIN_APPROVAL: 'PENDING_ADMIN_APPROVAL',
  REJECTED_BY_ADMIN: 'REJECTED_BY_ADMIN',
  APPROVED_AWAITING_INBOUND_PICKUP: 'APPROVED_AWAITING_INBOUND_PICKUP',
  INBOUND_PARTIALLY_COLLECTED: 'INBOUND_PARTIALLY_COLLECTED',
  INBOUND_IN_TRANSIT: 'INBOUND_IN_TRANSIT',
  INBOUND_PARTIALLY_RECEIVED: 'INBOUND_PARTIALLY_RECEIVED',
  BOTH_RECEIVED_AT_CENTRE: 'BOTH_RECEIVED_AT_CENTRE',
  UNDER_INSPECTION: 'UNDER_INSPECTION',
  INSPECTION_HOLD: 'INSPECTION_HOLD',
  INSPECTION_REJECTED: 'INSPECTION_REJECTED',
  READY_FOR_OUTBOUND_DISPATCH: 'READY_FOR_OUTBOUND_DISPATCH',
  OUTBOUND_PARTIALLY_DISPATCHED: 'OUTBOUND_PARTIALLY_DISPATCHED',
  OUTBOUND_BOTH_DISPATCHED: 'OUTBOUND_BOTH_DISPATCHED',
  PARTIALLY_DELIVERED: 'PARTIALLY_DELIVERED',
  AWAITING_USER_CONFIRMATION: 'AWAITING_USER_CONFIRMATION',
  DISPUTED: 'DISPUTED',
  UNDER_INVESTIGATION: 'UNDER_INVESTIGATION',
  RETURN_IN_PROGRESS: 'RETURN_IN_PROGRESS',
  RESOLVED: 'RESOLVED',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED'
};

var SHIPMENT_LEGS = ['INBOUND_A', 'INBOUND_B', 'OUTBOUND_A', 'OUTBOUND_B'];
var SHIPMENT_STATUS_LIST = ['Booked', 'PickedUp', 'InTransit', 'Delivered', 'Failed', 'Returned', 'Cancelled'];
var INSPECTION_RESULTS = ['RECEIVED', 'INSPECTION_PENDING', 'INSPECTION_PASSED', 'INSPECTION_FAILED', 'HOLD'];
var DISPUTE_RESOLUTIONS = ['UNDER_INVESTIGATION', 'RESOLVED', 'CANCELLED', 'RETURN_IN_PROGRESS', 'REFUND_OR_RETURN_REQUIRED'];

/* ───────────────────── ROUTING (doGet / doPost) ───────────────────── */

var ROUTES = {
  // user / public
  registerUser:        { fn: registerUser,        auth: 'public', write: true },
  loginUser:           { fn: loginUser,           auth: 'public' },
  getUserProfile:      { fn: getUserProfile,      auth: 'user' },
  updateUserProfile:   { fn: updateUserProfile,   auth: 'user', write: true },
  getBooks:            { fn: getBooks,            auth: 'public', get: true },
  getBookById:         { fn: getBookById,         auth: 'public', get: true },
  searchBooks:         { fn: searchBooks,         auth: 'public', get: true },
  filterBooks:         { fn: filterBooks,         auth: 'public', get: true },
  addBook:             { fn: addBook,             auth: 'user', write: true },
  updateBook:          { fn: updateBook,          auth: 'user', write: true },
  deleteBook:          { fn: deleteBook,          auth: 'user', write: true },
  getMyBooks:          { fn: getMyBooks,          auth: 'user' },
  getMyWishlist:       { fn: getMyWishlist,       auth: 'user' },
  addToWishlist:       { fn: addToWishlist,       auth: 'user', write: true },
  removeFromWishlist:  { fn: removeFromWishlist,  auth: 'user', write: true },
  submitReport:        { fn: submitReport,        auth: 'user', write: true },

  // Connection requests and private chat
  createConnectionRequest:    { fn: createConnectionRequest,    auth: 'user', write: true },
  startBookConversation:      { fn: startBookConversation,      auth: 'user', write: true },
  getMyConnections:           { fn: getMyConnections,           auth: 'user' },
  respondToConnectionRequest: { fn: respondToConnectionRequest, auth: 'user', write: true },
  getMyConversations:         { fn: getMyConversations,         auth: 'user' },
  sendMessage:                { fn: sendMessage,                auth: 'user', write: true },
  initiateBookDeal:           { fn: initiateBookDeal,           auth: 'user', write: true },
  respondToBookDeal:          { fn: respondToBookDeal,          auth: 'user', write: true },
  updateReservedDealStatus:   { fn: updateReservedDealStatus,   auth: 'user', write: true },
  getMyBuyerConfirmations:    { fn: getMyBuyerConfirmations,    auth: 'user' },
  respondToBuyerConfirmation: { fn: respondToBuyerConfirmation, auth: 'user', write: true },
  getMessages:                { fn: getMessages,                auth: 'user' },
  markMessagesRead:           { fn: markMessagesRead,           auth: 'user', write: true },
  closeConnection:            { fn: closeConnection,            auth: 'user', write: true },
  blockUser:                  { fn: blockUser,                  auth: 'user', write: true },
  reportConversation:         { fn: reportConversation,         auth: 'user', write: true },
  getMyNotifications:       { fn: getMyNotifications,       auth: 'user' },
  markNotificationRead:     { fn: markNotificationRead,     auth: 'user', write: true },
  markAllNotificationsRead: { fn: markAllNotificationsRead, auth: 'user', write: true },

  // WhatsApp click-to-chat connections (the current contact workflow)
  recordWhatsAppConnection:  { fn: recordWhatsAppConnection,  auth: 'user', write: true },
  getMyConnectionHistory:    { fn: getMyConnectionHistory,    auth: 'user' },
  getOwnerContactFollowUps:  { fn: getOwnerContactFollowUps,  auth: 'user' },
  confirmWhatsAppDeal:       { fn: confirmWhatsAppDeal,       auth: 'user', write: true },
  submitWhatsAppExchangeOffer: { fn: submitWhatsAppExchangeOffer, auth: 'user', write: true },
  selectWhatsAppExchangeBook: { fn: selectWhatsAppExchangeBook, auth: 'user', write: true },

  // admin
  adminLogin:             { fn: adminLogin,             auth: 'public' },
  getDashboardStats:      { fn: getDashboardStats,      auth: 'admin' },
  getAllUsers:            { fn: getAllUsers,            auth: 'admin' },
  updateUserStatus:       { fn: updateUserStatus,       auth: 'admin', write: true },
  getAllBooks:            { fn: getAllBooks,            auth: 'admin' },
  approveBook:            { fn: approveBook,            auth: 'admin', write: true },
  rejectBook:             { fn: rejectBook,             auth: 'admin', write: true },
  adminDeleteBook:        { fn: adminDeleteBook,        auth: 'admin', write: true },
  getAllReports:          { fn: getAllReports,          auth: 'admin' },
  updateReportStatus:     { fn: updateReportStatus,     auth: 'admin', write: true },
  getReportedConversations: { fn: getReportedConversations, auth: 'admin' },
  getReportedConversation:  { fn: getReportedConversation,  auth: 'admin' },
  resolveConversationReport: { fn: resolveConversationReport, auth: 'admin', write: true },
  getAdminTransactions: { fn: getAdminTransactions, auth: 'admin' },
  getAdminConnections: { fn: getAdminConnections, auth: 'admin' },
  adminRestoreListing: { fn: adminRestoreListing, auth: 'admin', write: true },
  adminReviewTransaction: { fn: adminReviewTransaction, auth: 'admin', write: true },
  migrateBookImageToCloudinary: { fn: migrateBookImageToCloudinary, auth: 'admin', write: true },

};

function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  if (!params.action) {
    return sendResponse({ success: true, message: 'Book platform API is running', data: { version: CONFIG.VERSION } });
  }
  return route_(params, 'GET');
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return sendResponse({ success: false, error: 'Request body must be valid JSON', code: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return sendResponse({ success: false, error: 'Request body must be a JSON object', code: 400 });
  }
  return route_(body, 'POST');
}

function route_(params, method) {
  var lock = null;
  var requestStartedAt = Date.now();
  try {
    resetRequestCaches_();
    var action = String(params.action || '');
    if (!Object.prototype.hasOwnProperty.call(ROUTES, action)) fail_('Unknown action: ' + action, 404);
    var route = ROUTES[action];
    if (method === 'GET' && !route.get) fail_('This action must be called with POST', 405);

    if (route.write) {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(30000)) fail_('Server is busy, please try again', 503);
    }
    var result = route.fn(params) || {};
    console.log('[API] action=' + action + ' success=true message=' + String(result.message || 'OK') + ' duration_ms=' + (Date.now() - requestStartedAt));
    return sendResponse({ success: true, message: result.message || 'OK', data: result.data === undefined ? null : result.data });
  } catch (err) {
    if (err && err.isApiError) {
      console.error('[API] action=' + String(params.action || '') + ' success=false code=' + String(err.code) + ' message=' + String(err.message));
      return sendResponse({ success: false, error: err.message, code: err.code });
    }
    console.error('Unhandled error [' + params.action + ']: ' + (err && err.stack ? err.stack : err));
    return sendResponse({ success: false, error: 'Internal server error', code: 500 });
  } finally {
    if (lock) { try { lock.releaseLock(); } catch (e) { } }
  }
}

function sendResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Temporary authorization check. Run once from the Apps Script editor and
 * approve the requested permissions; this makes no Sheets or Drive changes.
 * Remove this helper after authorization if you no longer need it.
 */
function authorizeExternalRequestScope() {
  var response = UrlFetchApp.fetch('https://www.google.com/robots.txt', {
    method: 'get',
    muteHttpExceptions: true
  });
  var status = response.getResponseCode();
  if (status < 200 || status >= 400) {
    throw new Error('External request authorization check returned HTTP ' + status);
  }
  Logger.log('External request authorization check succeeded (HTTP ' + status + ').');
  return { authorized: true, httpStatus: status };
}

/* ───────────────────────── SHEET SETUP ───────────────────────── */

function initializeSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  Object.keys(SHEET).forEach(function (key) {
    var name = SHEET[key];
    var requiredHeaders = HEADERS[key];
    var sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);

    // Read the existing header row. Keep all existing columns and data intact.
    var lastCol = sh.getLastColumn();
    var existing = (sh.getLastRow() >= 1 && lastCol >= 1)
      ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); })
      : [];

    if (existing.filter(String).length === 0) {
      sh.getRange(1, 1, 1, requiredHeaders.length).setValues([requiredHeaders]);
      existing = requiredHeaders.slice();
    } else {
      // Add any missing required columns at the end. This migrates older sheets
      // without deleting data or changing existing historical rows.
      requiredHeaders.forEach(function (header) {
        if (existing.indexOf(header) === -1) {
          lastCol++;
          sh.getRange(1, lastCol).setValue(header);
          existing.push(header);
        }
      });
    }

    var finalCols = sh.getLastColumn();
    var finalHeaders = sh.getRange(1, 1, 1, finalCols).getValues()[0].map(function (h) { return String(h).trim(); });
    sh.getRange(1, 1, 1, finalCols)
      .setBackground('#1F4E79').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
    sh.setFrozenRows(1);

    var numeric = NON_TEXT_COLUMNS[key] || [];
    var rows = Math.max(sh.getMaxRows() - 1, 1);
    finalHeaders.forEach(function (header, i) {
      if (numeric.indexOf(header) === -1) sh.getRange(2, i + 1, rows, 1).setNumberFormat('@');
    });
  });

  return 'Sheets initialized and missing columns added';
}

// Safe additive migration for the connection/chat feature. Run manually once.
function migrateConnectionDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var keys = ['BOOKS', 'CONNECTIONS', 'MESSAGES', 'NOTIFICATIONS', 'USER_BLOCKS', 'CONVERSATION_REPORTS', 'CONNECTION_AUDIT', 'WISHLIST'];
  keys.forEach(function (key) {
    var name = SHEET[key], headers = HEADERS[key], sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      return;
    }
    var lastCol = sheet.getLastColumn();
    var existing = lastCol > 0
      ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); })
      : [];
    if (existing.filter(String).length === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      return;
    }
    headers.forEach(function (header) {
      if (existing.indexOf(header) === -1) {
        lastCol++;
        sheet.getRange(1, lastCol).setValue(header);
        existing.push(header);
      }
    });
  });
  var triggerStatus = '';
  if (typeof ScriptApp !== 'undefined' && typeof installReservationReminderTrigger === 'function') {
    var trigger = installReservationReminderTrigger();
    triggerStatus = '; reservation reminder trigger installed (' + trigger.triggerId + ')';
  }
  return 'Connection sheets and missing columns added; existing data preserved' + triggerStatus;
}

// Legacy broad initializer retained for existing deployments; it is not run automatically.
function migrateDatabase() {
  var result = initializeSheets();
  Logger.log(result);
  return result;
}

/**
 * Run ONCE from the editor to create (or promote) an admin account.
 * Fill in the values, run it, then CLEAR the password from the code.
 */
function createAdminUser() {
  var ADMIN = { name: 'Site Admin', email: '', password: '', phone: '9876543210', district: 'Kozhikode' };

  if (!ADMIN.email || !isEmail_(ADMIN.email)) throw new Error('Set a valid admin email in createAdminUser() first');
  if (ADMIN.password.length < 8) throw new Error('Set an admin password of at least 8 characters first');

  initializeSheets();
  var salt = Utilities.getUuid();
  var hash = hashPassword_(ADMIN.password, salt);
  var existing = getSheetData(SHEET.USERS).filter(function (u) { return String(u.Email).toLowerCase() === ADMIN.email.toLowerCase(); })[0];

  if (existing) {
    updateRecord_(SHEET.USERS, existing._row, { Role: ROLE.ADMIN, Status: 'Active', PasswordHash: hash, Salt: salt });
  } else {
    appendRecord_(SHEET.USERS, {
      UserID: generateID('U'), Name: ADMIN.name, Email: ADMIN.email.toLowerCase(), Phone: ADMIN.phone,
      District: ADMIN.district, Role: ROLE.ADMIN, Status: 'Active', JoinedDate: today_(),
      PasswordHash: hash, Salt: salt
    });
  }
  Logger.log('Admin ready: ' + ADMIN.email + '  -> now clear the password from createAdminUser()!');
}

/* ───────────────────── GENERIC SHEET UTILITIES ───────────────────── */

var __sheetCache = null;
var __sheetDataCache = null;
var __bookListingDataCache = null;

function resetRequestCaches_() {
  __sheetCache = {};
  __sheetDataCache = {};
  __bookListingDataCache = null;
}

function getSheet_(name) {
  if (__sheetCache && __sheetCache[name]) return __sheetCache[name];
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) { initializeSheets(); sh = ss.getSheetByName(name); }
  if (!sh) fail_('Sheet not found: ' + name, 500);
  if (__sheetCache) __sheetCache[name] = sh;
  return sh;
}

function getSheetData(sheetName) {
  if (__sheetDataCache && Object.prototype.hasOwnProperty.call(__sheetDataCache, sheetName)) {
    return __sheetDataCache[sheetName];
  }
  var sh = getSheet_(sheetName);
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) {
    if (__sheetDataCache) __sheetDataCache[sheetName] = [];
    return [];
  }
  var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var out = [];
  for (var r = 1; r < values.length; r++) {
    if (values[r][0] === '' || values[r][0] === null) continue;
    var obj = { _row: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      var v = values[r][c];
      if (v instanceof Date) v = Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
      obj[headers[c]] = v;
    }
    out.push(obj);
  }
  if (__sheetDataCache) __sheetDataCache[sheetName] = out;
  return out;
}

function getBookListingData_() {
  if (__bookListingDataCache !== null) return __bookListingDataCache;
  var sheet = getSheet_(SHEET.BOOKS);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return (__bookListingDataCache = []);
  // The stable BOOKS schema keeps all marketplace fields in columns 1–13;
  // transaction and description columns follow. Read only the card/query data.
  var values = sheet.getRange(1, 1, lastRow, 13).getValues();
  var selectedHeaders = HEADERS[SHEET.BOOKS].slice(0, 13);
  var out = [];
  for (var r = 1; r < values.length; r++) {
    if (values[r][0] === '' || values[r][0] === null) continue;
    var record = { _row: r + 1 };
    for (var c = 0; c < selectedHeaders.length; c++) {
      var value = values[r][c];
      if (value instanceof Date) value = Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
      record[selectedHeaders[c]] = value;
    }
    out.push(record);
  }
  __bookListingDataCache = out;
  return out;
}

function appendRecord_(sheetName, obj) {
  var sh = getSheet_(sheetName);
  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  headers = ensureMissingSchemaHeaders_(sheetName, sh, headers, obj);
  var row = headers.map(function (h) { return obj[h] !== undefined ? obj[h] : ''; });
  sh.getRange(sh.getLastRow() + 1, 1, 1, headers.length).setValues([row]);
  if (__sheetDataCache) delete __sheetDataCache[sheetName];
  if (sheetName === SHEET.BOOKS) __bookListingDataCache = null;
  invalidateBooksCacheForSheet_(sheetName);
}

function updateRecord_(sheetName, rowIndex, changes) {
  var sh = getSheet_(sheetName);
  var n = sh.getLastColumn();
  var headers = sh.getRange(1, 1, 1, n).getValues()[0].map(function (h) { return String(h).trim(); });
  headers = ensureMissingSchemaHeaders_(sheetName, sh, headers, changes);
  n = headers.length;
  var range = sh.getRange(rowIndex, 1, 1, n);
  var row = range.getValues()[0];
  Object.keys(changes).forEach(function (key) {
    var i = headers.indexOf(key);
    if (i > -1) row[i] = changes[key];
  });
  range.setValues([row]);
  if (__sheetDataCache) delete __sheetDataCache[sheetName];
  if (sheetName === SHEET.BOOKS) __bookListingDataCache = null;
  invalidateBooksCacheForSheet_(sheetName);
}

// Adds any known schema columns that are missing from the sheet when a write
// includes them. This prevents silent data loss when the live sheet has not
// been migrated yet (e.g. Description added to BOOKS).
function ensureMissingSchemaHeaders_(sheetName, sh, headers, values) {
  var required = HEADERS[sheetName] || [];
  var changed = false;
  var lastCol = headers.length;
  required.forEach(function (header) {
    if (values && !Object.prototype.hasOwnProperty.call(values, header)) return;
    if (headers.indexOf(header) !== -1) return;
    lastCol++;
    sh.getRange(1, lastCol).setValue(header);
    var numeric = (NON_TEXT_COLUMNS[sheetName] || []).indexOf(header) !== -1;
    if (!numeric) {
      var rows = Math.max(sh.getMaxRows() - 1, 1);
      sh.getRange(2, lastCol, rows, 1).setNumberFormat('@');
    }
    headers.push(header);
    changed = true;
  });
  if (changed) {
    // no-op; headers already updated
  }
  return headers;
}

function deleteRecord_(sheetName, rowIndex) {
  getSheet_(sheetName).deleteRow(rowIndex);
  if (__sheetDataCache) delete __sheetDataCache[sheetName];
  if (sheetName === SHEET.BOOKS) __bookListingDataCache = null;
  invalidateBooksCacheForSheet_(sheetName);
}

function invalidateBooksCacheForSheet_(sheetName) {
  // Marketplace/book caches are public; clear only when book-visible state changes.
  // Never cache user-specific data (wishlist/connections/notifications).
  if ([SHEET.BOOKS, SHEET.USERS, SHEET.CONNECTIONS, SHEET.EXCHANGE].indexOf(sheetName) === -1) return;
  try {
    var cache = CacheService.getScriptCache();
    if (!cache) return;
    // Bump a cache version so all public book-list cache keys become stale.
    // (ScriptCache has no prefix delete; versioning is cheap and safe.)
    // Include entropy so multiple listing-affecting writes in the same
    // millisecond cannot reuse a cache generation.
    var v = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 10);
    cache.put('books_cache_v', v, 21600);
  } catch (e) { /* cache unavailable; correctness is preserved */ }
}

function booksCacheVersion_() {
  try {
    var cache = CacheService.getScriptCache();
    var v = cache && cache.get('books_cache_v');
    return v || '0';
  } catch (e) { return '0'; }
}

function toMap_(rows, key) {
  var m = {};
  rows.forEach(function (r) { m[r[key]] = r; });
  return m;
}

function generateID(prefix) {
  var sheetName = ID_PREFIX[prefix];
  if (!sheetName) throw new Error('Unknown ID prefix: ' + prefix);
  var sh = getSheet_(sheetName);
  var last = sh.getLastRow();
  var max = 0;
  if (last >= 2) {
    var re = new RegExp('^' + prefix + '(\\d+)$');
    var idColumn = 1;
    if (prefix === 'DL') {
      var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      idColumn = headers.indexOf('DealID') + 1;
      if (!idColumn) throw new Error('DealID column is missing from ' + sheetName);
    }
    sh.getRange(2, idColumn, last - 1, 1).getValues().forEach(function (r) {
      var m = re.exec(String(r[0]).trim());
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
  }
  return prefix + String(max + 1).padStart(3, '0');
}

function today_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function nowStamp_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
}

function isYes_(v) {
  return /^(yes|true|1)$/i.test(String(v === undefined || v === null ? '' : v).trim());
}

/* ───────────────────── VALIDATION & ERRORS ───────────────────── */

function fail_(message, code) {
  var e = new Error(message);
  e.isApiError = true;
  e.code = code || 400;
  throw e;
}

function str_(v, label, opt) {
  opt = opt || {};
  v = (v === undefined || v === null) ? '' : String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!v) { if (opt.required) fail_(label + ' is required'); return ''; }
  if (opt.min && v.length < opt.min) fail_(label + ' must be at least ' + opt.min + ' characters');
  if (opt.max && v.length > opt.max) fail_(label + ' must be at most ' + opt.max + ' characters');
  return v;
}

function oneOf_(v, label, list, opt) {
  v = str_(v, label, opt);
  if (!v) return '';
  var hit = list.filter(function (x) { return x.toLowerCase() === v.toLowerCase(); })[0];
  if (!hit) fail_(label + ' must be one of: ' + list.join(', '));
  return hit;
}

function isEmail_(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s); }

function cleanPhone_(v, required) {
  var s = str_(v, 'Phone', { required: required });
  if (!s) return '';
  s = s.replace(/[\s\-()]/g, '').replace(/^\+?91/, '');
  if (!/^[6-9]\d{9}$/.test(s)) fail_('Phone must be a valid 10-digit mobile number');
  return s;
}

function has_(p, k) { return p[k] !== undefined && p[k] !== null; }
function isSellable_(lt) { return /sell/i.test(String(lt)); }
function isExchangeable_(lt) { return /exchange/i.test(String(lt)); }
function stripRow_(o) { var c = Object.assign({}, o); delete c._row; return c; }

/* ───────────────────── PASSWORDS, TOKENS, AUTH ───────────────────── */

function hashPassword_(password, salt) {
  var D = Utilities.DigestAlgorithm.SHA_256;
  var saltBytes = Utilities.newBlob(salt).getBytes();
  var digest = Utilities.computeDigest(D, Utilities.newBlob(password).getBytes().concat(saltBytes));
  for (var i = 1; i < CONFIG.HASH_ITERATIONS; i++) {
    digest = Utilities.computeDigest(D, digest.concat(saltBytes));
  }
  return digest.map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function safeEqual_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function getSecret_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty('TOKEN_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('TOKEN_SECRET', s); }
  return s;
}

function sign_(data) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(data, getSecret_()));
}

function createToken_(user) {
  var payload = { uid: user.UserID, exp: Date.now() + CONFIG.TOKEN_TTL_SECONDS * 1000 };
  var body = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  return body + '.' + sign_(body);
}

function verifyToken_(token) {
  if (!token || typeof token !== 'string' || token.indexOf('.') < 0) fail_('Authentication required', 401);
  var parts = token.split('.');
  if (parts.length !== 2 || !safeEqual_(parts[1], sign_(parts[0]))) fail_('Invalid session. Please log in again.', 401);
  var payload;
  try {
    payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  } catch (e) { fail_('Invalid session. Please log in again.', 401); }
  if (!payload.exp || payload.exp < Date.now()) fail_('Session expired. Please log in again.', 401);
  return payload;
}

function validateUser(p) {
  var payload = verifyToken_(p.token);
  var user = getSheetData(SHEET.USERS).filter(function (u) {
    return String(u.UserID === undefined || u.UserID === null ? '' : u.UserID).trim() ===
      String(payload.uid === undefined || payload.uid === null ? '' : payload.uid).trim();
  })[0];
  if (!user) fail_('Account not found', 401);
  if (user.Status !== 'Active') fail_('Your account is ' + String(user.Status).toLowerCase() + '. Contact support.', 403);
  return user;
}

function checkAdmin(p) {
  var user = validateUser(p);
  if (user.Role !== ROLE.ADMIN) fail_('Admin access required', 403);
  return user;
}

function tryUser_(p) {
  if (!p.token) return null;
  try { return validateUser(p); } catch (e) { return null; }
}

function publicUser_(u) {
  return {
    UserID: u.UserID, Name: u.Name, Email: u.Email, Phone: String(u.Phone || ''),
    District: u.District, Role: u.Role, Status: u.Status, JoinedDate: u.JoinedDate
  };
}

function loginFailKey_(email) { return 'lf_' + email.toLowerCase(); }

function authenticate_(p, adminOnly) {
  var email = str_(p.email, 'Email', { required: true, max: 100 }).toLowerCase();
  var password = str_(p.password, 'Password', { required: true, max: 100 });
  var cache = CacheService.getScriptCache();
  var key = loginFailKey_(email);
  if (Number(cache.get(key) || 0) >= CONFIG.MAX_LOGIN_ATTEMPTS) fail_('Too many failed attempts. Try again in 15 minutes.', 429);

  var user = getSheetData(SHEET.USERS).filter(function (u) { return String(u.Email).toLowerCase() === email; })[0];
  var ok = user && user.Salt && user.PasswordHash && safeEqual_(hashPassword_(password, String(user.Salt)), user.PasswordHash);
  if (!ok || (adminOnly && user.Role !== ROLE.ADMIN)) {
    cache.put(key, String(Number(cache.get(key) || 0) + 1), CONFIG.LOCKOUT_SECONDS);
    fail_('Invalid email or password', 401);
  }
  if (user.Status !== 'Active') fail_('Your account is ' + String(user.Status).toLowerCase() + '. Contact support.', 403);
  cache.remove(key);
  return { token: createToken_(user), user: publicUser_(user) };
}

/* ───────────────────────── USER FUNCTIONS ───────────────────────── */

function registerUser(p) {
  var name = str_(p.name, 'Name', { required: true, min: 2, max: 60 });
  var email = str_(p.email, 'Email', { required: true, max: 100 }).toLowerCase();
  if (!isEmail_(email)) fail_('Enter a valid email address');
  var phone = cleanPhone_(p.phone, true);
  var district = str_(p.district, 'District', { required: true, max: 50 });
  var password = str_(p.password, 'Password', { required: true, min: 8, max: 100 });
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) fail_('Password must contain letters and numbers');

  var users = getSheetData(SHEET.USERS);
  if (users.some(function (u) { return String(u.Email).toLowerCase() === email; })) fail_('This email is already registered', 409);

  var salt = Utilities.getUuid();
  var user = {
    UserID: generateID('U'), Name: name, Email: email, Phone: phone, District: district,
    Role: ROLE.USER, Status: 'Active', JoinedDate: today_(),
    PasswordHash: hashPassword_(password, salt), Salt: salt
  };
  appendRecord_(SHEET.USERS, user);
  return { message: 'Registration successful', data: { token: createToken_(user), user: publicUser_(user) } };
}

function loginUser(p) {
  return { message: 'Login successful', data: authenticate_(p, false) };
}

function getUserProfile(p) {
  return { message: 'Profile loaded', data: publicUser_(validateUser(p)) };
}

function updateUserProfile(p) {
  var user = validateUser(p);
  var changes = {};
  if (has_(p, 'name')) changes.Name = str_(p.name, 'Name', { required: true, min: 2, max: 60 });
  if (has_(p, 'phone')) changes.Phone = cleanPhone_(p.phone, true);
  if (has_(p, 'district')) changes.District = str_(p.district, 'District', { required: true, max: 50 });

  if (has_(p, 'newPassword')) {
    var current = str_(p.currentPassword, 'Current password', { required: true });
    if (!safeEqual_(hashPassword_(current, String(user.Salt)), user.PasswordHash)) fail_('Current password is incorrect', 401);
    var np = str_(p.newPassword, 'New password', { required: true, min: 8, max: 100 });
    if (!/[A-Za-z]/.test(np) || !/\d/.test(np)) fail_('Password must contain letters and numbers');
    var salt = Utilities.getUuid();
    changes.Salt = salt;
    changes.PasswordHash = hashPassword_(np, salt);
  }
  if (Object.keys(changes).length === 0) fail_('Nothing to update');
  updateRecord_(SHEET.USERS, user._row, changes);
  return { message: 'Profile updated', data: publicUser_(Object.assign({}, user, changes)) };
}

/* ───────────────────────── BOOK HELPERS ───────────────────────── */

function getBookOrFail_(bookId) {
  var id = str_(bookId, 'Book ID', { required: true, max: 30 });
  var book = getSheetData(SHEET.BOOKS).filter(function (b) {
    return String(b.BookID === undefined || b.BookID === null ? '' : b.BookID).trim() === id;
  })[0];
  if (!book) fail_('Book not found', 404);
  return book;
}

function bookView_(b, usersMap) {
  var out = stripRow_(b);
  out.Price = Number(b.Price) || 0;
  var seller = usersMap[b.SellerID];
  out.SellerName = seller ? seller.Name : 'Unknown';
  return out;
}

// Lightweight card payload used by Browse/Home/recommendations. Detail pages
// still use bookView_ so descriptions and all existing detail fields remain.
function sellerDistrictsForBooks_(books) {
  var needed = {};
  books.forEach(function (book) { if (book.SellerID || book.OwnerID) needed[String(book.SellerID || book.OwnerID)] = true; });
  var districts = {};
  if (!books.length) return districts;
  if (__sheetDataCache && Object.prototype.hasOwnProperty.call(__sheetDataCache, SHEET.USERS)) {
    __sheetDataCache[SHEET.USERS].forEach(function (user) {
      if (needed[String(user.UserID)]) districts[String(user.UserID)] = user.District || '';
    });
    return districts;
  }
  var sheet = getSheet_(SHEET.USERS);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return districts;
  // USER columns 1 and 5 are UserID and District in the existing schema.
  // The fields between them are read in one range; password/hash columns stay out.
  var values = sheet.getRange(1, 1, lastRow, 5).getValues();
  values.forEach(function (row) {
    var id = String(row[0] || '');
    if (needed[id]) districts[id] = row[4] || '';
  });
  return districts;
}

function bookListingView_(b, sellerDistricts) {
  return {
    BookID: b.BookID,
    Title: b.Title,
    Author: b.Author,
    Category: b.Category,
    Condition: b.Condition,
    ListingType: b.ListingType,
    Price: Number(b.Price) || 0,
    Status: b.Status,
    ImageURL: b.ImageURL,
    SellerID: b.SellerID || b.OwnerID || '',
    SellerDistrict: sellerDistricts[String(b.SellerID || b.OwnerID || '')] || b.District || ''
  };
}

function activeExchangeBookMap_() {
  var cacheKey = 'books_active_exchange_v1_' + booksCacheVersion_();
  try {
    var cache = CacheService.getScriptCache();
    var hit = cache && cache.get(cacheKey);
    if (hit) return JSON.parse(hit);
  } catch (e) { /* cache unavailable; calculate from current sheet rows */ }

  var active = {};
  getSheetData(SHEET.CONNECTIONS).forEach(function (deal) {
    if (deal.ConnectionType !== CONNECTION_TYPE.BOOK_EXCHANGE || !deal.OfferedBookID || !isOwnerConfirmedDeal_(deal.DealStatus)) return;
    active[String(deal.DealBookID || deal.BookID)] = true;
    active[String(deal.OfferedBookID)] = true;
  });
  try {
    var cache2 = CacheService.getScriptCache();
    cache2 && cache2.put(cacheKey, JSON.stringify(active), 60);
  } catch (e2) { /* cache unavailable; correctness is preserved */ }
  return active;
}

function processImage_(img, bookId) {
  img = (img === undefined || img === null) ? '' : String(img).trim();
  if (!img) return '';
  if (/^https?:\/\//i.test(img)) {
    if (img.length > 2000) fail_('Image URL is too long');
    return img;
  }
  var m = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+\/=\s]+)$/.exec(img);
  if (!m) fail_('Image must be an http(s) URL or a base64 PNG/JPEG/WEBP/GIF data URL');
  var bytes = Utilities.base64Decode(m[2].replace(/\s/g, ''));
  if (bytes.length > CONFIG.MAX_IMAGE_BYTES) fail_('Image is too large (max 2 MB). Please compress it.');
  var ext = m[1].replace('jpeg', 'jpg');
  var mime = 'image/' + (ext === 'jpg' ? 'jpeg' : ext);
  var blob = Utilities.newBlob(bytes, mime, bookId + '.' + ext);
  var file = getImageFolder_().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';
}

/** One-book, admin-only image migration. Original URLs are backed up in Script Properties. */
function migrateBookImageToCloudinary(p) {
  checkAdmin(p);
  var bookId = str_(p.bookId, 'BookID', { required: true, max: 100 });
  var book = getBookOrFail_(bookId);
  var originalUrl = String(book.ImageURL || '').trim();
  if (!originalUrl) fail_('This book does not have an image URL to migrate', 400);
  if (/^https?:\/\/res\.cloudinary\.com\//i.test(originalUrl)) {
    return { message: 'This book image is already hosted on Cloudinary', data: { bookId: bookId, imageURL: originalUrl, migrated: false } };
  }

  var props = PropertiesService.getScriptProperties();
  var safeBookId = bookId.replace(/[^A-Za-z0-9_-]/g, '_');
  var backupKey = 'CLOUDINARY_IMAGE_BACKUP_' + safeBookId;
  var existingBackup = null;
  try { existingBackup = JSON.parse(props.getProperty(backupKey) || 'null'); } catch (e) { existingBackup = null; }
  if (existingBackup && existingBackup.originalURL === originalUrl && isCloudinaryImageUrl_(existingBackup.cloudinaryURL)) {
    updateRecord_(SHEET.BOOKS, book._row, { ImageURL: existingBackup.cloudinaryURL });
    return { message: 'Cloudinary migration completed using the previously uploaded image', data: { bookId: bookId, imageURL: existingBackup.cloudinaryURL, originalURL: originalUrl, migrated: true, reusedUpload: true } };
  }

  var cloudinary = getCloudinaryConfig_();
  var source = validateMigrationSourceUrl_(originalUrl);
  var publicId = 'book_' + safeBookId + '_' + cloudinarySha1Hex_(originalUrl).slice(0, 16);
  var cloudinaryFolder = 'swapshelf/books';
  // Cloudinary prepends the folder parameter to public_id in its responses
  // (fixed folder mode, and dynamic mode where folder acts as a public_id
  // prefix), so a confirmed asset is identified by the folder-prefixed ID.
  var expectedPublicId = cloudinaryFolder + '/' + publicId;
  var asset = findCloudinaryAsset_(cloudinary, expectedPublicId);
  if (!asset) {
    var sourceResponse;
    try {
      sourceResponse = UrlFetchApp.fetch(source, { followRedirects: true, muteHttpExceptions: true });
    } catch (downloadError) {
      fail_('The source image could not be downloaded. The existing ImageURL was left unchanged.', 502);
    }
    var sourceCode = sourceResponse.getResponseCode();
    var sourceBlob = sourceResponse.getBlob();
    var mimeType = String(sourceBlob.getContentType() || '').toLowerCase();
    if (sourceCode < 200 || sourceCode >= 300 || mimeType.indexOf('image/') !== 0) {
      fail_('The source URL did not return an accessible image (HTTP ' + sourceCode + '). The existing ImageURL was left unchanged.', 502);
    }
    var imageBytes = sourceBlob.getBytes();
    if (!imageBytes || !imageBytes.length || imageBytes.length > 10 * 1024 * 1024) {
      fail_('The source image is empty or exceeds the 10 MB migration limit. The existing ImageURL was left unchanged.', 413);
    }
    var uploadParams = {
      file: sourceBlob,
      api_key: cloudinary.apiKey,
      timestamp: String(Math.floor(Date.now() / 1000)),
      folder: cloudinaryFolder,
      public_id: publicId,
      overwrite: 'false'
    };
    uploadParams.signature = signCloudinaryParams_(uploadParams, cloudinary.apiSecret);
    var uploadResponse;
    try {
      uploadResponse = UrlFetchApp.fetch('https://api.cloudinary.com/v1_1/' + cloudinary.cloudName + '/image/upload', {
        method: 'post', payload: uploadParams, muteHttpExceptions: true
      });
    } catch (uploadError) {
      var uploadExceptionDetail = cloudinaryDiagnosticMessage_(uploadError && uploadError.message, cloudinary);
      Logger.log('Cloudinary upload diagnostic for ' + bookId + ': HTTP status unavailable (transport failure): ' + uploadExceptionDetail);
      fail_('Cloudinary upload failed before an HTTP response (status unavailable): ' + uploadExceptionDetail + '. The existing ImageURL was left unchanged.', 502);
    }
    var uploadCode = uploadResponse.getResponseCode();
    var parsedUpload = parseCloudinaryResponseWithValidity_(uploadResponse);
    var uploadBody = parsedUpload.body;
    var hasSecureUrl = !!(uploadBody && uploadBody.secure_url);
    var returnedPublicId = uploadBody && uploadBody.public_id ? String(uploadBody.public_id) : '';
    var publicIdMatches = returnedPublicId === expectedPublicId;
    if (uploadCode < 200 || uploadCode >= 300 || !parsedUpload.validJson || !hasSecureUrl || !publicIdMatches) {
      var cloudinaryError = uploadBody && uploadBody.error && uploadBody.error.message
        ? cloudinaryDiagnosticMessage_(uploadBody.error.message, cloudinary) : '';
      var failureReason;
      if (!parsedUpload.validJson) {
        failureReason = 'response was not valid JSON';
      } else if (cloudinaryError) {
        failureReason = cloudinaryError;
      } else if (!hasSecureUrl) {
        failureReason = 'response did not include a secure_url';
      } else {
        failureReason = 'returned public_id did not match the requested asset'
          + ' (expected ' + expectedPublicId + ', returned '
          + (returnedPublicId ? cloudinaryDiagnosticMessage_(returnedPublicId, cloudinary) : 'none') + ')';
      }
      Logger.log('Cloudinary upload diagnostic for ' + bookId
        + ': HTTP ' + uploadCode
        + ', validJson=' + parsedUpload.validJson
        + ', secure_url present=' + hasSecureUrl
        + ', public_id matched=' + publicIdMatches
        + ', Cloudinary error: ' + (cloudinaryError || 'none'));
      fail_('Cloudinary upload was not confirmed (HTTP ' + uploadCode + '): '
        + failureReason
        + ' [validJson=' + parsedUpload.validJson
        + ', secure_url present=' + hasSecureUrl
        + ', public_id matched=' + publicIdMatches + ']'
        + '. The existing ImageURL was left unchanged.', 502);
    }
    asset = uploadBody;
  }

  var cloudinaryUrl = cloudinaryOptimizedUrl_(asset.secure_url);
  if (!isCloudinaryImageUrl_(cloudinaryUrl)) fail_('Cloudinary returned an invalid image URL. The existing ImageURL was left unchanged.', 502);

  // Persist a recovery record before writing Sheets. A retry after an interrupted
  // sheet write can reuse the already-uploaded image rather than upload twice.
  props.setProperty(backupKey, JSON.stringify({ originalURL: originalUrl, cloudinaryURL: cloudinaryUrl, publicId: expectedPublicId, migratedAt: nowStamp_() }));
  updateRecord_(SHEET.BOOKS, book._row, { ImageURL: cloudinaryUrl });
  return { message: 'Book image migrated to Cloudinary', data: { bookId: bookId, imageURL: cloudinaryUrl, originalURL: originalUrl, migrated: true, reusedUpload: !!asset.reused } };
}

function getCloudinaryConfig_() {
  var props = PropertiesService.getScriptProperties();
  var cloudName = String(props.getProperty('CLOUDINARY_CLOUD_NAME') || '').trim();
  var apiKey = String(props.getProperty('CLOUDINARY_API_KEY') || '').trim();
  var apiSecret = String(props.getProperty('CLOUDINARY_API_SECRET') || '').trim();
  if (!cloudName || !apiKey || !apiSecret) fail_('Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to Script Properties.', 503);
  if (!/^[A-Za-z0-9_-]+$/.test(cloudName)) fail_('Cloudinary cloud name in Script Properties is invalid', 503);
  return { cloudName: cloudName, apiKey: apiKey, apiSecret: apiSecret };
}

function validateMigrationSourceUrl_(url) {
  if (!/^https?:\/\//i.test(url)) fail_('The book image must use an HTTP or HTTPS URL', 400);
  var match = /^https?:\/\/([^/:?#]+)/i.exec(url);
  var host = match ? match[1].toLowerCase() : '';
  if (!host || host === 'localhost' || host === '::1' || /\.(local|internal)$/.test(host) || /^(10\.|127\.|0\.|169\.254\.|192\.168\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) {
    fail_('The source image host is not allowed for migration', 400);
  }
  return url;
}

function findCloudinaryAsset_(config, publicId) {
  var url = 'https://api.cloudinary.com/v1_1/' + config.cloudName + '/resources/image/upload/' + encodeURIComponent(publicId);
  var response;
  try {
    response = UrlFetchApp.fetch(url, {
      method: 'get', muteHttpExceptions: true,
      headers: { Authorization: 'Basic ' + Utilities.base64Encode(config.apiKey + ':' + config.apiSecret) }
    });
  } catch (lookupError) {
    var exceptionDetail = cloudinaryDiagnosticMessage_(lookupError && lookupError.message, config);
    fail_('Cloudinary asset lookup failed before an HTTP response (status unavailable): ' + exceptionDetail + '. No sheet changes were made.', 502);
  }
  var code = response.getResponseCode();
  if (code === 404) return null;
  var body = parseCloudinaryResponse_(response);
  if (code < 200 || code >= 300 || !body.secure_url || body.public_id !== publicId) {
    var responseDetail = body.error && body.error.message
      ? cloudinaryDiagnosticMessage_(body.error.message, config)
      : (code >= 200 && code < 300 ? 'response did not include the expected asset details' : 'response did not include a readable Cloudinary error');
    fail_('Cloudinary asset lookup failed (HTTP ' + code + '): ' + responseDetail + '. No sheet changes were made.', 502);
  }
  body.reused = true;
  return body;
}

function cloudinaryDiagnosticMessage_(message, config) {
  var safe = String(message || 'request failed').replace(/[\r\n\t]+/g, ' ').slice(0, 500);
  [config && config.apiKey, config && config.apiSecret].forEach(function (credential) {
    if (!credential) return;
    var escaped = String(credential).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    safe = safe.replace(new RegExp(escaped, 'g'), '[redacted]');
  });
  safe = safe
    .replace(/https?:\/\/[^/\s:@]+:[^@\s/]+@/gi, 'https://[redacted]@')
    .replace(/(authorization\s*[:=]\s*(?:basic|bearer)\s+)[A-Za-z0-9+/_=-]+/gi, '$1[redacted]')
    .replace(/(api[_-]?key|api[_-]?secret|signature|token)\s*[:=]\s*[^&,\s;]+/gi, '$1=[redacted]');
  return safe || 'request failed';
}

function parseCloudinaryResponse_(response) {
  try { return JSON.parse(response.getContentText() || '{}'); } catch (e) { return {}; }
}

/** Like parseCloudinaryResponse_, but reports whether the body was valid JSON. */
function parseCloudinaryResponseWithValidity_(response) {
  var text = '';
  try { text = response.getContentText() || ''; } catch (e) { text = ''; }
  try { return { body: JSON.parse(text), validJson: true }; }
  catch (e) { return { body: {}, validJson: false }; }
}

function signCloudinaryParams_(params, apiSecret) {
  var keys = Object.keys(params).filter(function (key) { return key !== 'file' && key !== 'api_key' && key !== 'signature' && params[key] !== '' && params[key] !== null && params[key] !== undefined; }).sort();
  var canonical = keys.map(function (key) { return key + '=' + params[key]; }).join('&');
  return cloudinarySha1Hex_(canonical + apiSecret);
}

function cloudinarySha1Hex_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_1, String(value)).map(function (byte) {
    var hex = (byte < 0 ? byte + 256 : byte).toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  }).join('');
}

function cloudinaryOptimizedUrl_(secureUrl) {
  return String(secureUrl || '').replace('/image/upload/', '/image/upload/f_auto,q_auto/');
}

function isCloudinaryImageUrl_(url) {
  return /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//i.test(String(url || ''));
}

function getImageFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('IMAGE_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } }
  var folder = DriveApp.createFolder(CONFIG.IMAGE_FOLDER_NAME);
  props.setProperty('IMAGE_FOLDER_ID', folder.getId());
  return folder;
}

function validateBookInput_(p, existing) {
  var isNew = !existing;
  var out = {};
  if (isNew || has_(p, 'title'))    out.Title = str_(p.title, 'Title', { required: true, max: 150 });
  if (isNew || has_(p, 'author'))   out.Author = str_(p.author, 'Author', { required: true, max: 100 });
  if (isNew || has_(p, 'category')) out.Category = str_(p.category, 'Category', { required: true, max: 50 });
  if (isNew || has_(p, 'condition')) out.Condition = oneOf_(p.condition, 'Condition', CONDITIONS, { required: true });
  if (isNew || has_(p, 'listingType')) out.ListingType = oneOf_(p.listingType, 'Listing type', LISTING_TYPES, { required: true });
  if (isNew || has_(p, 'description')) out.Description = str_(p.description, 'About This Book', { required: false, max: 1000 });
  if (has_(p, 'district')) out.District = str_(p.district, 'District', { required: true, max: 50 });

  if (isNew || has_(p, 'price') || has_(p, 'listingType')) {
    var lt = out.ListingType || (existing && existing.ListingType);
    if (isSellable_(lt)) {
      var price = Number(has_(p, 'price') ? p.price : existing && existing.Price);
      if (!isFinite(price) || price <= 0) fail_('Price must be greater than 0 for books listed for sale');
      if (price > 100000) fail_('Price is too high');
      out.Price = Math.round(price * 100) / 100;
    } else {
      out.Price = 0;
    }
  }
  return out;
}

function queryBooks_(p, requireQuery) {
  var perfStart = Date.now();
  var q = str_(has_(p, 'query') ? p.query : p.q, 'Search query', { max: 100 }).toLowerCase();
  if (requireQuery && !q) fail_('Search query is required');

  var same = function (a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); };
  // Marketplace queries are public, but when a valid session is supplied,
  // remove the authenticated user's listings before filtering and paging.
  // The token is the source of identity; never trust a caller-supplied user ID.
  var authStart = Date.now();
  var viewer = tryUser_(p);
  if (p.token && !viewer) validateUser(p);
  var authMs = Date.now() - authStart;
  var viewerId = viewer ? String(viewer.UserID === undefined || viewer.UserID === null ? '' : viewer.UserID).trim() : '';
  var needsExchangeCheck = !p.status; // public marketplace defaults to Available
  var exchangeStart = Date.now();
  var activeExchangeBooks = needsExchangeCheck ? activeExchangeBookMap_() : {};
  var exchangeMs = Date.now() - exchangeStart;
  var booksReadStart = Date.now();
  var allBooks = getSheetData(SHEET.BOOKS);
  var booksReadMs = Date.now() - booksReadStart;
  var processStart = Date.now();
  var books = allBooks.filter(function (b) {
    var ownerId = String(b.SellerID || b.OwnerID || '').trim();
    var available = b.Status === BOOK_STATUS.AVAILABLE && !b.ReservedExchangeID && !activeExchangeBooks[String(b.BookID)];
    return available && (!viewer || ownerId !== viewerId);
  });

  if (q) books = books.filter(function (b) { return [b.Title, b.Author, b.Category].join(' ').toLowerCase().indexOf(q) > -1; });
  if (p.category) {
    var normalizeCategory = function (value) { return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
    var requestedCategory = normalizeCategory(p.category);
    books = books.filter(function (b) { return normalizeCategory(b.Category) === requestedCategory; });
  }
  if (p.condition) books = books.filter(function (b) { return same(b.Condition, p.condition); });
  if (p.district) books = books.filter(function (b) { return same(b.District, p.district); });
  if (p.listingType) {
    var lt = String(p.listingType).toLowerCase();
    books = books.filter(function (b) { return String(b.ListingType).toLowerCase().indexOf(lt) > -1; });
  }
  if (p.minPrice !== undefined && p.minPrice !== '') {
    var min = Number(p.minPrice); if (!isFinite(min)) fail_('minPrice must be a number');
    books = books.filter(function (b) { return Number(b.Price) >= min; });
  }
  if (p.maxPrice !== undefined && p.maxPrice !== '') {
    var max = Number(p.maxPrice); if (!isFinite(max)) fail_('maxPrice must be a number');
    books = books.filter(function (b) { return Number(b.Price) <= max; });
  }

  var sort = String(p.sortBy || 'newest');
  books.sort(function (a, b) {
    if (sort === 'priceLow') return Number(a.Price) - Number(b.Price);
    if (sort === 'priceHigh') return Number(b.Price) - Number(a.Price);
    return b._row - a._row;
  });

  var limit = parseInt(p.limit, 10); if (!isFinite(limit) || limit < 1) limit = CONFIG.DEFAULT_PAGE_SIZE;
  limit = Math.min(limit, CONFIG.MAX_PAGE_SIZE);
  var page = parseInt(p.page, 10); if (!isFinite(page) || page < 1) page = 1;
  var total = books.length;
  var sliceRows = books.slice((page - 1) * limit, page * limit);
  var filterSortMs = Date.now() - processStart;
  var listingView = String(p.view || '').toLowerCase() === 'listing';
  var usersMap = null;
  var sellerReadStart = Date.now();
  var sellerDistricts = listingView ? sellerDistrictsForBooks_(sliceRows) : null;
  if (sliceRows.length && !listingView) {
    var users = getSheetData(SHEET.USERS);
    usersMap = {};
    for (var ui = 0; ui < users.length; ui++) { usersMap[users[ui].UserID] = users[ui]; }
  }
  var sellerReadMs = Date.now() - sellerReadStart;
  var decorationStart = Date.now();
  var slice = sliceRows.map(function (b) { return listingView ? bookListingView_(b, sellerDistricts) : bookView_(b, usersMap); });
  var decorationMs = Date.now() - decorationStart;
  var performanceData = {
    view: listingView ? 'listing' : 'full',
    auth_ms: authMs,
    exchange_check_ms: exchangeMs,
    books_read_ms: booksReadMs,
    filter_sort_ms: filterSortMs,
    seller_lookup_ms: sellerReadMs,
    decorate_ms: decorationMs,
    total_ms: Date.now() - perfStart,
    matched: total,
    returned: slice.length,
    page: page,
    limit: limit
  };
  console.log('[PERF] books_query ' + JSON.stringify(performanceData));
  var response = { books: slice, total: total, page: page, limit: limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  if (p.perf === true) response.performance = performanceData;
  return response;
}

function removeBookCore_(book, byAdmin, actor) {
  if (book.Status === BOOK_STATUS.SOLD || book.Status === BOOK_STATUS.EXCHANGED) {
    fail_('Sold or exchanged books are kept for order history and cannot be deleted');
  }
  if (book.Status === BOOK_STATUS.RESERVED) fail_('Reserved books cannot be deleted until their deal is closed');
  if (activeExchangeDealForBook_(book.BookID)) fail_('This book is part of an active exchange reservation and cannot be deleted');
  if (book.ReservedExchangeID) {
    fail_('This book is reserved for an exchange. Resolve or cancel that exchange first.');
  }
  // Historical order/exchange rows are intentionally not rewritten here.
  deleteRecord_(SHEET.BOOKS, book._row);
}

/* ───────────────────────── BOOK FUNCTIONS ───────────────────────── */

function getBooks(p)    { return { message: 'Books loaded', data: queryBooksCached_(p, false) }; }
function searchBooks(p) { return { message: 'Search results', data: queryBooksCached_(p, true) }; }
function filterBooks(p) { return { message: 'Filtered books', data: queryBooksCached_(p, false) }; }

function booksCacheKey_(p, requireQuery) {
  // Authenticated requests are viewer-specific (own listings excluded) and
  // must be validated by queryBooks_. Never cache them or serve public cache.
  if (p && p.token) return '';
  var norm = function (v) { return String(v || '').trim().toLowerCase(); };
  var q = norm(has_(p, 'query') ? p.query : p.q);
  var ver = booksCacheVersion_();
  var parts = [
    'bv1',
    ver,
    requireQuery ? 's' : 'l',
    'q=' + q,
    'c=' + norm(p.category),
    'co=' + norm(p.condition),
    'd=' + norm(p.district),
    'lt=' + norm(p.listingType),
    'min=' + norm(p.minPrice),
    'max=' + norm(p.maxPrice),
    'so=' + norm(p.sortBy || 'newest'),
    'p=' + String(parseInt(p.page, 10) || 1),
    'l=' + String(parseInt(p.limit, 10) || CONFIG.DEFAULT_PAGE_SIZE),
    'v=' + norm(p.view || 'full'),
    'perf=' + (p.perf === true ? '1' : '0')
  ];
  // Script cache keys max 250 chars.
  return parts.join('|').slice(0, 240);
}

function queryBooksCached_(p, requireQuery) {
  var cacheLookupStart = Date.now();
  var key = booksCacheKey_(p, requireQuery);
  if (key) {
    try {
      var cache = CacheService.getScriptCache();
      var hit = cache && cache.get(key);
      if (hit) {
        var cached = JSON.parse(hit);
        console.log('[PERF] books_cache_hit ' + JSON.stringify({ view: String(p.view || 'full'), duration_ms: Date.now() - cacheLookupStart, returned: cached.books ? cached.books.length : 0, page: cached.page || 1 }));
        return cached;
      }
    } catch (e) { /* ignore cache read issues */ }
  }
  var data = queryBooks_(p, requireQuery);
  if (key) {
    try {
      var cache2 = CacheService.getScriptCache();
      // Short TTL keeps availability/reservation fresh; writes invalidate too.
      cache2 && cache2.put(key, JSON.stringify(data), 60);
    } catch (e) { /* ignore cache write issues */ }
  }
  return data;
}

function getBookById(p) {
  var book = getBookOrFail_(p.bookId);
  var viewer = tryUser_(p);
  var isOwner = viewer && viewer.UserID === book.SellerID;
  var isAdmin = viewer && viewer.Role === ROLE.ADMIN;
  if ((book.Status === BOOK_STATUS.PENDING || book.Status === BOOK_STATUS.REJECTED) && !isOwner && !isAdmin) {
    fail_('Book not found', 404);
  }
  var usersMap = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var out = bookView_(book, usersMap);
  var seller = usersMap[book.SellerID];
  out.SellerDistrict = seller ? seller.District : '';
  // Expose only whether WhatsApp can be opened; never expose the phone number
  // in public book payloads.
  out.OwnerWhatsAppAvailable = !!(seller && normalizeWhatsAppNumber_(seller.Phone));
  return { message: 'Book loaded', data: out };
}

function addBook(p) {
  var user = validateUser(p);
  var fields = validateBookInput_(p, null);
  var bookId = generateID('B');
  var book = Object.assign({
    BookID: bookId,
    SellerID: user.UserID,
    ImageURL: processImage_(p.imageURL, bookId),
    District: user.District,
    Status: BOOK_STATUS.PENDING,
    AddedDate: today_(),
    ReservedExchangeID: ''
  }, fields);
  if (has_(p, 'district')) book.District = fields.District;
  appendRecord_(SHEET.BOOKS, book);
  return { message: 'Book submitted. It will be visible once an admin approves it.', data: book };
}

function updateBook(p) {
  var user = validateUser(p);
  var book = getBookOrFail_(p.bookId);
  if (book.SellerID !== user.UserID) fail_('You can only edit your own listings', 403);
  if (activeExchangeDealForBook_(book.BookID)) fail_('This book is part of an active exchange reservation and cannot be edited');
  if (book.ReservedExchangeID) fail_('This book is reserved for an exchange and cannot be edited right now');
  if ([BOOK_STATUS.PENDING, BOOK_STATUS.AVAILABLE, BOOK_STATUS.UNAVAILABLE, BOOK_STATUS.REJECTED].indexOf(book.Status) === -1) {
    fail_('A ' + String(book.Status).toLowerCase() + ' book cannot be edited');
  }
  var changes = validateBookInput_(p, book);
  if (has_(p, 'imageURL')) changes.ImageURL = processImage_(p.imageURL, book.BookID);
  if (has_(p, 'status')) {
    if ([BOOK_STATUS.AVAILABLE, BOOK_STATUS.UNAVAILABLE].indexOf(book.Status) === -1) {
      fail_('Availability can only be changed for approved listings');
    }
    changes.Status = oneOf_(p.status, 'Availability', [BOOK_STATUS.AVAILABLE, BOOK_STATUS.UNAVAILABLE], { required: true });
  }
  if (Object.keys(changes).length === 0) fail_('Nothing to update');
  if (book.Status === BOOK_STATUS.REJECTED && !changes.Status) changes.Status = BOOK_STATUS.PENDING;
  updateRecord_(SHEET.BOOKS, book._row, changes);
  return { message: 'Book updated', data: stripRow_(Object.assign({}, book, changes)) };
}

function deleteBook(p) {
  var user = validateUser(p);
  var book = getBookOrFail_(p.bookId);
  if (book.SellerID !== user.UserID) fail_('You can only delete your own listings', 403);
  if (book.Status === BOOK_STATUS.SOLD || book.Status === BOOK_STATUS.EXCHANGED) fail_('Completed listings are kept as transaction history and cannot be deleted');
  removeBookCore_(book, false, user);
  return { message: 'Book deleted', data: { BookID: book.BookID } };
}

function getMyBooks(p) {
  var user = validateUser(p);
  var usersMap = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var connections = getSheetData(SHEET.CONNECTIONS);
  var dealsByBook = {};
  connections.forEach(function (deal) {
    if (!isOwnerConfirmedDeal_(deal.DealStatus)) return;
    var ids = [String(deal.DealBookID || deal.BookID || ''), String(deal.OfferedBookID || '')];
    ids.forEach(function (bookId) {
      if (!bookId) return;
      var existing = dealsByBook[bookId];
      var date = String(deal.ReservationDate || '');
      if (!existing || date > existing.date) dealsByBook[bookId] = { deal: deal, date: date };
    });
  });
  var books = getSheetData(SHEET.BOOKS)
    .filter(function (b) { return b.SellerID === user.UserID; })
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (b) {
      var out = bookView_(b, usersMap);
      var indexedDeal = dealsByBook[String(b.BookID)];
      var deal = indexedDeal ? indexedDeal.deal : null;
      if (deal) {
        out.ReservationDate = deal ? (deal.ReservationDate || b.ReservationDate || '') : (b.ReservationDate || '');
        out.FollowUpDate = deal ? (deal.FollowUpDate || b.FollowUpDate || '') : (b.FollowUpDate || '');
        out.DealID = deal.DealID || '';
        out.DealStatus = deal.DealStatus;
        out.DealFollowUpStatus = deal.DealFollowUpStatus || '';
        out.DealConnectionID = deal.ConnectionID || '';
        out.DealType = deal.ConnectionType === CONNECTION_TYPE.BOOK_EXCHANGE ? 'EXCHANGE' : 'BUY';
        out.DealBookID = deal.DealBookID || deal.BookID || '';
        out.OfferedBookID = deal.OfferedBookID || '';
        out.DealBookReleasedAt = deal.DealBookReleasedAt || '';
        out.OfferedBookReleasedAt = deal.OfferedBookReleasedAt || '';
        if (deal.ConnectionType === CONNECTION_TYPE.BOOK_EXCHANGE && deal.OfferedBookID) {
          var thisBookReleased = String(b.BookID) === String(deal.DealBookID || deal.BookID) ? !!deal.DealBookReleasedAt : !!deal.OfferedBookReleasedAt;
          var otherBookReleased = String(b.BookID) === String(deal.DealBookID || deal.BookID) ? !!deal.OfferedBookReleasedAt : !!deal.DealBookReleasedAt;
          out.ThisBookReleased = thisBookReleased;
          if (thisBookReleased && !otherBookReleased) {
            out.ReservationDisplayStatus = 'Waiting for Other User';
            out.WaitingForOtherUser = true;
          }
          out.OtherBookReleased = otherBookReleased;
        }
      }
      return out;
    });
  return { message: 'Your books', data: books };
}

/* ───────────────────────── ORDERS ───────────────────────── */

function ensureWishlistSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET.WISHLIST);
  if (!sheet) sheet = ss.insertSheet(SHEET.WISHLIST);
  var lastCol = sheet.getLastColumn();
  var existing = lastCol > 0
    ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (value) { return String(value).trim(); })
    : [];
  if (!existing.filter(String).length) {
    sheet.getRange(1, 1, 1, HEADERS.WISHLIST.length).setValues([HEADERS.WISHLIST]);
    return sheet;
  }
  HEADERS.WISHLIST.forEach(function (header) {
    if (existing.indexOf(header) >= 0) return;
    lastCol++;
    sheet.getRange(1, lastCol).setValue(header);
    existing.push(header);
  });
  return sheet;
}

function getMyWishlist(p) {
  var user = validateUser(p);
  ensureWishlistSheet_();
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var saved = getSheetData(SHEET.WISHLIST)
    .filter(function (row) { return String(row.UserID) === String(user.UserID); })
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (row) {
      var book = books[String(row.BookID)];
      if (!book) return null;
      var out = bookView_(book, users);
      out.WishlistID = row.WishlistID;
      out.AddedAt = row.AddedAt || '';
      return out;
    }).filter(Boolean);
  return { message: 'Wishlist loaded', data: saved };
}

function addToWishlist(p) {
  var user = validateUser(p);
  var book = getBookOrFail_(p.bookId);
  if (String(book.SellerID) === String(user.UserID)) fail_('You cannot save your own listing.', 400);
  if (book.Status !== BOOK_STATUS.AVAILABLE || book.ReservedExchangeID) fail_('Only available books can be saved.', 409);
  ensureWishlistSheet_();
  var existing = getSheetData(SHEET.WISHLIST).filter(function (row) {
    return String(row.UserID) === String(user.UserID) && String(row.BookID) === String(book.BookID);
  })[0];
  if (existing) return { message: 'Book is already in your wishlist', data: { WishlistID: existing.WishlistID, BookID: book.BookID, AddedAt: existing.AddedAt, IsSaved: true, IsDuplicate: true } };
  var saved = { WishlistID: generateID('WL'), UserID: user.UserID, BookID: book.BookID, AddedAt: nowStamp_() };
  appendRecord_(SHEET.WISHLIST, saved);
  return { message: 'Book added to wishlist', data: { WishlistID: saved.WishlistID, BookID: saved.BookID, AddedAt: saved.AddedAt, IsSaved: true, IsDuplicate: false } };
}

function removeFromWishlist(p) {
  var user = validateUser(p);
  ensureWishlistSheet_();
  var bookId = str_(p.bookId, 'Book ID', { required: true, max: 40 });
  var row = getSheetData(SHEET.WISHLIST).filter(function (saved) {
    return String(saved.UserID) === String(user.UserID) && String(saved.BookID) === bookId;
  })[0];
  if (!row) return { message: 'Book is not in your wishlist', data: { BookID: bookId, IsSaved: false } };
  deleteRecord_(SHEET.WISHLIST, row._row);
  return { message: 'Book removed from wishlist', data: { BookID: bookId, IsSaved: false } };
}

function createOrder(p) {
  var buyer = validateUser(p);
  var book = getBookOrFail_(p.bookId);

  if (book.SellerID === buyer.UserID) fail_('You cannot buy your own book');
  if (book.Status !== BOOK_STATUS.AVAILABLE || book.ReservedExchangeID) fail_('This book is no longer available');
  if (!isSellable_(book.ListingType)) fail_('This book is not listed for sale');

  var duplicate = getSheetData(SHEET.ORDERS).some(function (o) {
    return o.BookID === book.BookID && (o.OrderStatus === ORDER_STATUS.PENDING || o.OrderStatus === ORDER_STATUS.CONFIRMED);
  });
  if (duplicate) fail_('Another order is already in progress for this book', 409);

  var order = {
    OrderID: generateID('O'), BookID: book.BookID, BuyerID: buyer.UserID, SellerID: book.SellerID,
    Date: today_(), Amount: Number(book.Price) || 0,
    PaymentStatus: PAYMENT_STATUS.PENDING, OrderStatus: ORDER_STATUS.PENDING
  };
  appendRecord_(SHEET.ORDERS, order);
  updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.RESERVED, ReservationDate: nowStamp_(), CompletedDate: '', FollowUpDate: '' });
  return { message: 'Order placed successfully', data: order };
}

function cancelOrder(p) {
  var user = validateUser(p);
  var id = str_(p.orderId, 'Order ID', { required: true, max: 30 });
  var order = getSheetData(SHEET.ORDERS).filter(function (o) { return o.OrderID === id; })[0];
  if (!order) fail_('Order not found', 404);
  if (order.BuyerID !== user.UserID && order.SellerID !== user.UserID) fail_('You are not part of this order', 403);
  if (order.OrderStatus !== ORDER_STATUS.PENDING) fail_('Only pending orders can be cancelled');

  updateRecord_(SHEET.ORDERS, order._row, { OrderStatus: ORDER_STATUS.CANCELLED, PaymentStatus: PAYMENT_STATUS.CANCELLED });
  releaseBook_(order.BookID);
  return { message: 'Order cancelled', data: { OrderID: order.OrderID, OrderStatus: ORDER_STATUS.CANCELLED } };
}

function releaseBook_(bookId) {
  var book = getSheetData(SHEET.BOOKS).filter(function (b) { return b.BookID === bookId; })[0];
  // Never release a book that belongs to an exchange reservation.
    if (book && book.Status === BOOK_STATUS.RESERVED && !book.ReservedExchangeID) {
      updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.AVAILABLE, ReservationDate: '', FollowUpDate: '' });
  }
}

function getMyOrders(p) {
  var user = validateUser(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var list = getSheetData(SHEET.ORDERS)
    .filter(function (o) { return o.BuyerID === user.UserID || o.SellerID === user.UserID; })
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (o) {
      var mine = o.BuyerID === user.UserID ? 'Buyer' : 'Seller';
      var other = users[mine === 'Buyer' ? o.SellerID : o.BuyerID];
      var out = enrichOrder_(o, books, users);
      out.MyRole = mine;
      out.CounterpartName = other ? other.Name : 'Unknown';
      out.CounterpartPhone = other ? String(other.Phone || '') : '';
      return out;
    });
  return { message: 'Your orders', data: list };
}

function enrichOrder_(o, books, users) {
  var out = stripRow_(o);
  out.Amount = Number(o.Amount) || 0;
  var b = books[o.BookID], buyer = users[o.BuyerID], seller = users[o.SellerID];
  out.BookTitle = b ? b.Title : '(deleted book)';
  out.BookImage = b ? b.ImageURL : '';
  out.BuyerName = buyer ? buyer.Name : 'Unknown';
  out.SellerName = seller ? seller.Name : 'Unknown';
  return out;
}

/* ───────────────────────── REPORTS ───────────────────────── */

function submitReport(p) {
  var user = validateUser(p);
  var book = getBookOrFail_(p.bookId);
  var reason = str_(p.reason, 'Reason', { required: true, min: 5, max: 500 });
  if (book.SellerID === user.UserID) fail_('You cannot report your own listing');

  var dup = getSheetData(SHEET.REPORTS).some(function (r) {
    return r.BookID === book.BookID && r.ReportedByUserID === user.UserID && r.Status === 'Pending';
  });
  if (dup) fail_('You have already reported this book. It is under review.', 409);

  var report = { ReportID: generateID('R'), ReportedByUserID: user.UserID, BookID: book.BookID, Reason: reason, Date: today_(), Status: 'Pending' };
  appendRecord_(SHEET.REPORTS, report);
  return { message: 'Report submitted. Thank you!', data: report };
}

/* ───────────────────────── ADMIN FUNCTIONS ───────────────────────── */

function adminLogin(p) {
  return { message: 'Admin login successful', data: authenticate_(p, true) };
}

function countBy_(rows, field) {
  var m = {};
  rows.forEach(function (r) { var k = r[field] || 'Unknown'; m[k] = (m[k] || 0) + 1; });
  return m;
}

function getDashboardStats(p) {
  checkAdmin(p);
  var users = getSheetData(SHEET.USERS), books = getSheetData(SHEET.BOOKS);
  var connections = getSheetData(SHEET.CONNECTIONS), reports = getSheetData(SHEET.REPORTS);
  var whatsAppConnections = connections.filter(isWhatsAppConnection_);
  var pendingWhatsAppFollowUps = whatsAppConnections.filter(function (c) { return c.Status === WHATSAPP_CONNECTION.CONTACTED; }).length;
  var historicalOrders = getSheetData(SHEET.ORDERS), historicalExchanges = getSheetData(SHEET.EXCHANGE);
  var now = Date.now(), reservationsByBook = {};
  connections.forEach(function (deal) {
    if (isOwnerConfirmedDeal_(deal.DealStatus) && deal.ReservationDate) reservationsByBook[deal.DealBookID || deal.BookID] = deal.ReservationDate;
  });
  var reservedBooks = books.filter(function (book) { return book.Status === BOOK_STATUS.RESERVED; });
  var overdueReservations = reservedBooks.filter(function (book) {
    var reservationDate = book.ReservationDate || reservationsByBook[book.BookID];
    var reservedAt = typeof reservationDateMillis_ === 'function' ? reservationDateMillis_(reservationDate) : new Date(reservationDate).getTime();
    return isFinite(reservedAt) && now - reservedAt >= 7 * 24 * 3600000;
  });
  var buyerConfirmationDeals = connections.filter(function (c) {
    return ['AWAITING_BUYER_CONFIRMATION', 'CONFIRMED', 'DISPUTED'].indexOf(c.DealStatus) >= 0;
  });
  var usersById = toMap_(users, 'UserID'), booksById = toMap_(books, 'BookID');
  var recentBuyerIssues = buyerConfirmationDeals.filter(function (c) { return c.DealStatus === 'DISPUTED' && c.AdminReviewStatus !== 'RESOLVED'; })
    .sort(function (a, b) { return String(b.BuyerIssueReportedAt || '').localeCompare(String(a.BuyerIssueReportedAt || '')); })
    .slice(0, 10).map(function (c) {
      var buyerId = c.InterestedUserID || c.RequesterID, book = booksById[c.DealBookID || c.BookID];
      return {
        DealID: c.DealID, ConnectionID: c.ConnectionID,
        BookTitle: book ? book.Title : '(book listing)',
        BuyerName: usersById[buyerId] ? usersById[buyerId].Name : 'Buyer',
        BuyerIssueDetails: c.BuyerIssueDetails || '',
        BuyerIssueReportedAt: c.BuyerIssueReportedAt || '',
        AdminReviewStatus: c.AdminReviewStatus || ''
      };
    });

  return {
    message: 'Dashboard stats',
    data: {
      users: { total: users.length, byStatus: countBy_(users, 'Status'), byRole: countBy_(users, 'Role') },
      books: { total: books.length, byStatus: countBy_(books, 'Status') },
      connections: { total: connections.length, byStatus: countBy_(connections, 'Status') },
      whatsapp: {
        total: whatsAppConnections.length,
        pendingFollowUps: pendingWhatsAppFollowUps,
        byStatus: countBy_(whatsAppConnections, 'Status')
      },
      buyerConfirmations: {
        total: buyerConfirmationDeals.length,
        byStatus: countBy_(buyerConfirmationDeals, 'DealStatus'),
        recentDisputes: recentBuyerIssues
      },
      transactionStats: {
        pendingBookApprovals: books.filter(function (book) { return book.Status === BOOK_STATUS.PENDING; }).length,
        activeListings: books.filter(function (book) { return book.Status === BOOK_STATUS.AVAILABLE; }).length,
        reservedBooks: reservedBooks.length,
        completedSales: books.filter(function (book) { return book.Status === BOOK_STATUS.SOLD; }).length,
        completedExchanges: books.filter(function (book) { return book.Status === BOOK_STATUS.EXCHANGED; }).length,
        awaitingBuyerConfirmation: connections.filter(function (deal) { return deal.DealStatus === 'AWAITING_BUYER_CONFIRMATION'; }).length,
        overdueReservations: overdueReservations.length,
        reportedIssues: connections.filter(function (deal) { return deal.DealStatus === 'DISPUTED'; }).length
      },
      historicalTransactions: { orders: historicalOrders.length, exchanges: historicalExchanges.length },
      reports: { total: reports.length, byStatus: countBy_(reports, 'Status') }
    }
  };
}

function getAdminTransactions(p) {
  checkAdmin(p);
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var now = Date.now();
  var transactions = getSheetData(SHEET.CONNECTIONS).filter(function (c) { return !!c.DealID; })
    .map(function (c) {
      var bookId = c.DealBookID || c.BookID, book = books[bookId];
      var ownerId = c.DealOwnerID || c.OwnerID, interestedId = c.InterestedUserID || c.RequesterID;
      var reservationDate = c.ReservationDate || (book && book.ReservationDate) || '';
      var reservedAt = typeof reservationDateMillis_ === 'function' ? reservationDateMillis_(reservationDate) : new Date(reservationDate).getTime();
      var overdue = !!(book && book.Status === BOOK_STATUS.RESERVED && isFinite(reservedAt) && now - reservedAt >= 7 * 24 * 3600000);
      var type = c.DealOutcome === 'EXCHANGED' || c.ConnectionType === CONNECTION_TYPE.BOOK_EXCHANGE ? 'Exchange' : 'Sale';
      return {
        DealID: c.DealID, ConnectionID: c.ConnectionID, BookID: bookId,
        BookTitle: book ? book.Title : '(deleted book)',
        OwnerName: users[ownerId] ? users[ownerId].Name : 'Unknown',
        InterestedUserName: users[interestedId] ? users[interestedId].Name : 'Unknown',
        TransactionType: type,
        ReservationDate: reservationDate,
        CompletionDate: c.DealCompletedAt || '',
        DealStatus: c.DealStatus || '',
        BookStatus: book ? book.Status : '',
        Overdue: overdue,
        DealOutcome: c.DealOutcome || '',
        BuyerConfirmationRequestedAt: c.BuyerConfirmationRequestedAt || '',
        BuyerConfirmedAt: c.BuyerConfirmedAt || '',
        BuyerIssueReportedAt: c.BuyerIssueReportedAt || '',
        BuyerIssueDetails: c.BuyerIssueDetails || '',
        AdminReviewStatus: c.AdminReviewStatus || '',
        AdminReviewNotes: c.AdminReviewNotes || '',
        AdminReviewedAt: c.AdminReviewedAt || ''
      };
    })
    .sort(function (a, b) { return String(b.ReservationDate || '').localeCompare(String(a.ReservationDate || '')); });
  return { message: 'Admin transactions loaded', data: transactions };
}

function adminRestoreListing(p) {
  var admin = checkAdmin(p);
  var book = getBookOrFail_(str_(p.bookId, 'Book ID', { required: true, max: 40 }));
  if ([BOOK_STATUS.RESERVED, BOOK_STATUS.SOLD, BOOK_STATUS.EXCHANGED].indexOf(book.Status) === -1) {
    fail_('Only reserved or completed listings can be restored', 409);
  }
  if (book.ReservedExchangeID) fail_('This book is managed by an active exchange and cannot be restored here', 409);
  var related = getSheetData(SHEET.CONNECTIONS).filter(function (c) {
    return String(c.DealBookID || c.BookID) === String(book.BookID) && !!c.DealID;
  });
  if (related.some(function (c) { return c.DealStatus === 'DISPUTED' && c.AdminReviewStatus !== 'RESOLVED'; })) {
    fail_('Resolve the reported issue before restoring this listing', 409);
  }
  var wasReserved = book.Status === BOOK_STATUS.RESERVED;
  var now = nowStamp_();
  updateRecord_(SHEET.BOOKS, book._row, {
    Status: BOOK_STATUS.AVAILABLE,
    ReservationDate: '',
    FollowUpDate: ''
  });
  related.forEach(function (deal) {
    if (wasReserved && isOwnerConfirmedDeal_(deal.DealStatus)) {
      updateRecord_(SHEET.CONNECTIONS, deal._row, { DealStatus: 'ADMIN_RELEASED', DealFollowUpStatus: 'RESOLVED', UpdatedAt: now });
      auditConnection_(deal, admin.UserID, 'ADMIN_RESTORED_LISTING', deal.DealStatus, 'ADMIN_RELEASED', book.BookID);
    } else {
      auditConnection_(deal, admin.UserID, 'ADMIN_RESTORED_LISTING', deal.DealStatus, deal.DealStatus, book.BookID);
    }
  });
  notifyConnection_(book.SellerID, related.length ? related[0].ConnectionID : '', 'Listing restored',
    'An administrator restored "' + book.Title + '" to Available.', 'INFO');
  return { message: 'Listing restored to Available', data: { BookID: book.BookID, Status: BOOK_STATUS.AVAILABLE, RestoredAt: now } };
}

function adminReviewTransaction(p) {
  var admin = checkAdmin(p);
  var id = str_(p.connectionId, 'Connection ID', { required: true, max: 40 });
  var status = oneOf_(p.reviewStatus, 'Review status', ['IN_REVIEW', 'RESOLVED'], { required: true });
  var notes = str_(p.notes, 'Review notes', { max: 1000 });
  var connection = connectionById_(id);
  if (!connection || connection.DealStatus !== 'DISPUTED') fail_('A disputed deal was not found', 404);
  var now = nowStamp_();
  updateRecord_(SHEET.CONNECTIONS, connection._row, {
    AdminReviewStatus: status,
    AdminReviewNotes: notes,
    AdminReviewedAt: now,
    AdminReviewedByID: admin.UserID,
    UpdatedAt: now
  });
  auditConnection_(connection, admin.UserID, 'ADMIN_DISPUTE_' + status, 'DISPUTED', 'DISPUTED', notes);
  return { message: status === 'RESOLVED' ? 'Dispute review marked resolved' : 'Dispute marked in review', data: { DealID: connection.DealID, AdminReviewStatus: status, AdminReviewedAt: now } };
}

function filterByStatus_(rows, field, status) {
  if (!status) return rows;
  return rows.filter(function (r) { return String(r[field]).toLowerCase() === String(status).toLowerCase(); });
}

function getAllUsers(p) {
  checkAdmin(p);
  var list = filterByStatus_(getSheetData(SHEET.USERS), 'Status', p.status).map(publicUser_);
  return { message: 'All users', data: list };
}

function updateUserStatus(p) {
  var admin = checkAdmin(p);
  var id = str_(p.userId, 'User ID', { required: true, max: 30 });
  var status = oneOf_(p.status, 'Status', USER_STATUS, { required: true });
  var target = getSheetData(SHEET.USERS).filter(function (u) { return u.UserID === id; })[0];
  if (!target) fail_('User not found', 404);
  if (target.UserID === admin.UserID) fail_('You cannot change your own status');
  if (target.Role === ROLE.ADMIN) fail_('Admin accounts cannot be changed here', 403);
  updateRecord_(SHEET.USERS, target._row, { Status: status });
  return { message: 'User ' + status.toLowerCase(), data: publicUser_(Object.assign({}, target, { Status: status })) };
}

function getAllBooks(p) {
  checkAdmin(p);
  var usersMap = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var list = filterByStatus_(getSheetData(SHEET.BOOKS), 'Status', p.status)
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (b) { return bookView_(b, usersMap); });
  return { message: 'All books', data: list };
}

/**
 * Notify a book owner that an administrator approved or rejected their
 * listing. Reuses the NOTIFICATIONS sheet; BookID/BookTitle are snapshotted so
 * the Notifications page can show the cover and link even if the book is
 * rejected (and therefore absent from Browse).
 */
function notifyBookModeration_(book, approved) {
  var ownerId = book && book.SellerID;
  if (!ownerId) return;
  try {
    // A live deployment may not have run the additive migration yet; make sure
    // BookID/BookTitle can be stored instead of silently dropping them.
    if (typeof ensureWhatsAppSchema_ === 'function') ensureWhatsAppSchema_();
    appendRecord_(SHEET.NOTIFICATIONS, {
      NotificationID: generateID('N'),
      UserID: ownerId,
      ConnectionID: '',
      Title: approved ? 'Your book has been approved!' : 'Your book was not approved',
      Message: approved
        ? "Your book '" + book.Title + "' has been approved by the admin and is now available in Browse Books."
        : "Your book '" + book.Title + "' was rejected by the admin. Please check your listing details.",
      Type: approved ? 'SUCCESS' : 'WARNING',
      IsRead: 'No',
      CreatedAt: nowStamp_(),
      ReminderDealID: '',
      ReminderType: approved ? 'BOOK_APPROVAL' : 'BOOK_REJECTION',
      DeliveryStatus: 'DELIVERED',
      BookID: book.BookID,
      BookTitle: book.Title
    });
  } catch (err) {
    console.error('Book moderation notification failed: ' + err);
  }
}

function approveBook(p) {
  checkAdmin(p);
  var book = getBookOrFail_(p.bookId);
  if (book.Status !== BOOK_STATUS.PENDING && book.Status !== BOOK_STATUS.REJECTED) fail_('Only pending or rejected books can be approved');
  updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.AVAILABLE });
  notifyBookModeration_(book, true);
  return { message: 'Book approved', data: { BookID: book.BookID, Status: BOOK_STATUS.AVAILABLE } };
}

function rejectBook(p) {
  checkAdmin(p);
  var book = getBookOrFail_(p.bookId);
  if (book.Status !== BOOK_STATUS.PENDING && book.Status !== BOOK_STATUS.AVAILABLE) fail_('Only pending or available books can be rejected');
  if (book.ReservedExchangeID) fail_('This book is reserved for an exchange. Cancel the exchange first.');
  var reason = str_(p.reason, 'Reason', { required: true, min: 5, max: 500 });
  updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.REJECTED, RejectionReason: reason });
  notifyBookModeration_(book, false);
  return { message: 'Book rejected', data: { BookID: book.BookID, Status: BOOK_STATUS.REJECTED } };
}

function adminDeleteBook(p) {
  var admin = checkAdmin(p);
  var book = getBookOrFail_(p.bookId);
  removeBookCore_(book, true, admin);
  return { message: 'Book deleted', data: { BookID: book.BookID } };
}

function getAllOrders(p) {
  checkAdmin(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var list = filterByStatus_(getSheetData(SHEET.ORDERS), 'OrderStatus', p.status)
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (o) { return enrichOrder_(o, books, users); });
  return { message: 'All orders', data: list };
}

function updateOrderStatus(p) {
  checkAdmin(p);
  var id = str_(p.orderId, 'Order ID', { required: true, max: 30 });
  var status = oneOf_(p.status, 'Order status', Object.keys(ORDER_TRANSITIONS), { required: true });
  var order = getSheetData(SHEET.ORDERS).filter(function (o) { return o.OrderID === id; })[0];
  if (!order) fail_('Order not found', 404);
  if (ORDER_TRANSITIONS[order.OrderStatus].indexOf(status) === -1) {
    fail_('Cannot change order from ' + order.OrderStatus + ' to ' + status);
  }

  var changes = { OrderStatus: status };
  if (status === ORDER_STATUS.COMPLETED) {
    changes.PaymentStatus = PAYMENT_STATUS.PAID;
    var book = getSheetData(SHEET.BOOKS).filter(function (b) { return b.BookID === order.BookID; })[0];
    if (book) updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.SOLD });
  } else if (status === ORDER_STATUS.CANCELLED) {
    changes.PaymentStatus = PAYMENT_STATUS.CANCELLED;
    releaseBook_(order.BookID);
  }
  updateRecord_(SHEET.ORDERS, order._row, changes);
  return { message: 'Order ' + status.toLowerCase(), data: stripRow_(Object.assign({}, order, changes)) };
}

function getAllReports(p) {
  checkAdmin(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var list = filterByStatus_(getSheetData(SHEET.REPORTS), 'Status', p.status)
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (r) {
      var out = stripRow_(r);
      var b = books[r.BookID], u = users[r.ReportedByUserID];
      out.BookTitle = b ? b.Title : '(deleted book)';
      out.BookSellerID = b ? b.SellerID : '';
      out.ReportedByName = u ? u.Name : 'Unknown';
      return out;
    });
  return { message: 'All reports', data: list };
}

function updateReportStatus(p) {
  checkAdmin(p);
  var id = str_(p.reportId, 'Report ID', { required: true, max: 30 });
  var status = oneOf_(p.status, 'Status', REPORT_STATUS, { required: true });
  var report = getSheetData(SHEET.REPORTS).filter(function (r) { return r.ReportID === id; })[0];
  if (!report) fail_('Report not found', 404);
  updateRecord_(SHEET.REPORTS, report._row, { Status: status });
  return { message: 'Report ' + status.toLowerCase(), data: { ReportID: id, Status: status } };
}

/* ───────────────────────── TEST HELPER ───────────────────────── */

function testRouter() {
  var out = doPost({ postData: { contents: JSON.stringify({ action: 'getBooks' }) } });
  Logger.log(out.getContent());
}



