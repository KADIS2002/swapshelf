/**
 * ============================================================================
 *  BOOK PLATFORM BACKEND  (Buy / Sell / Exchange)  -  Code.gs
 *  Google Sheets = only database.  One Web App URL, action-based routing.
 *
 *  Request  : POST JSON  { action: "loginUser", token: "...", ...params }
 *  Response : { success: true, message, data }  |  { success: false, error, code }
 * ============================================================================
 */

/* ───────────────────────────── CONFIG ───────────────────────────── */

const CONFIG = {
  VERSION: '1.0.0',
  TOKEN_TTL_SECONDS: 7 * 24 * 60 * 60,
  HASH_ITERATIONS: 500,
  MAX_LOGIN_ATTEMPTS: 5,
  LOCKOUT_SECONDS: 15 * 60,
  IMAGE_FOLDER_NAME: 'BookPlatform Images',
  MAX_IMAGE_BYTES: 2 * 1024 * 1024,
  DEFAULT_PAGE_SIZE: 50,
  MAX_PAGE_SIZE: 100
};

const SHEET = {
  USERS: 'USERS',
  BOOKS: 'BOOKS',
  ORDERS: 'ORDERS',
  EXCHANGE: 'EXCHANGE',
  REPORTS: 'REPORTS'
};

const HEADERS = {
  USERS:    ['UserID', 'Name', 'Email', 'Phone', 'District', 'Role', 'Status', 'JoinedDate', 'PasswordHash', 'Salt'],
  BOOKS:    ['BookID', 'SellerID', 'Title', 'Author', 'Category', 'Condition', 'ImageURL', 'ListingType', 'Price', 'Status', 'District', 'AddedDate'],
  ORDERS:   ['OrderID', 'BookID', 'BuyerID', 'SellerID', 'Date', 'Amount', 'PaymentStatus', 'OrderStatus'],
  EXCHANGE: ['ExchangeID', 'OfferedBookID', 'OfferedByUserID', 'WantedBookID', 'WantedFromUserID', 'Date', 'Message', 'Status'],
  REPORTS:  ['ReportID', 'ReportedByUserID', 'BookID', 'Reason', 'Date', 'Status']
};

const NON_TEXT_COLUMNS = { BOOKS: ['Price'], ORDERS: ['Amount'] };

const ID_PREFIX = { U: SHEET.USERS, B: SHEET.BOOKS, O: SHEET.ORDERS, E: SHEET.EXCHANGE, R: SHEET.REPORTS };

const ROLE = { USER: 'User', ADMIN: 'Admin' };
const USER_STATUS = ['Active', 'Blocked'];
const BOOK_STATUS = { PENDING: 'Pending', AVAILABLE: 'Available', RESERVED: 'Reserved', SOLD: 'Sold', EXCHANGED: 'Exchanged', REJECTED: 'Rejected' };
const LISTING_TYPES = ['Sell', 'Exchange', 'Sell & Exchange'];
const CONDITIONS = ['New', 'Like New', 'Good', 'Fair', 'Poor'];
const ORDER_STATUS = { PENDING: 'Pending', CONFIRMED: 'Confirmed', COMPLETED: 'Completed', CANCELLED: 'Cancelled' };
const ORDER_TRANSITIONS = { Pending: ['Confirmed', 'Cancelled'], Confirmed: ['Completed', 'Cancelled'], Completed: [], Cancelled: [] };
const PAYMENT_STATUS = { PENDING: 'Pending', PAID: 'Paid', CANCELLED: 'Cancelled' };
const EXCHANGE_STATUS = { PENDING: 'Pending', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled' };
const REPORT_STATUS = ['Pending', 'Reviewed', 'Resolved', 'Dismissed'];

/* ───────────────────── ROUTING (doGet / doPost) ───────────────────── */

const ROUTES = {
  // user
  registerUser:      { fn: registerUser,      auth: 'public', write: true },
  loginUser:         { fn: loginUser,         auth: 'public' },
  getUserProfile:    { fn: getUserProfile,    auth: 'user' },
  updateUserProfile: { fn: updateUserProfile, auth: 'user', write: true },
  getBooks:          { fn: getBooks,          auth: 'public', get: true },
  getBookById:       { fn: getBookById,       auth: 'public', get: true },
  searchBooks:       { fn: searchBooks,       auth: 'public', get: true },
  filterBooks:       { fn: filterBooks,       auth: 'public', get: true },
  addBook:           { fn: addBook,           auth: 'user', write: true },
  updateBook:        { fn: updateBook,        auth: 'user', write: true },
  deleteBook:        { fn: deleteBook,        auth: 'user', write: true },
  createOrder:       { fn: createOrder,       auth: 'user', write: true },
  createExchange:    { fn: createExchange,    auth: 'user', write: true },
  getMyOrders:       { fn: getMyOrders,       auth: 'user' },
  getMyBooks:        { fn: getMyBooks,        auth: 'user' },
  getMyExchanges:    { fn: getMyExchanges,    auth: 'user' },
  cancelOrder:       { fn: cancelOrder,       auth: 'user', write: true },
  submitReport:      { fn: submitReport,      auth: 'user', write: true },
  // admin
  adminLogin:           { fn: adminLogin,           auth: 'public' },
  getDashboardStats:    { fn: getDashboardStats,    auth: 'admin' },
  getAllUsers:          { fn: getAllUsers,          auth: 'admin' },
  updateUserStatus:     { fn: updateUserStatus,     auth: 'admin', write: true },
  getAllBooks:          { fn: getAllBooks,          auth: 'admin' },
  approveBook:          { fn: approveBook,          auth: 'admin', write: true },
  rejectBook:           { fn: rejectBook,           auth: 'admin', write: true },
  adminDeleteBook:      { fn: adminDeleteBook,      auth: 'admin', write: true },
  getAllOrders:         { fn: getAllOrders,         auth: 'admin' },
  updateOrderStatus:    { fn: updateOrderStatus,    auth: 'admin', write: true },
  getAllExchanges:      { fn: getAllExchanges,      auth: 'admin' },
  approveExchange:      { fn: approveExchange,      auth: 'admin', write: true },
  rejectExchange:       { fn: rejectExchange,       auth: 'admin', write: true },
  getAllReports:        { fn: getAllReports,        auth: 'admin' },
  updateReportStatus:   { fn: updateReportStatus,   auth: 'admin', write: true }
};

function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  if (!params.action) {
    return sendResponse({ success: true, message: 'Book platform API is running', data: { version: CONFIG.VERSION } });
  }
  return route_(params, 'GET');
}

function doPost(e) {
  let body;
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
  let lock = null;
  try {
    const action = String(params.action || '');
    if (!Object.prototype.hasOwnProperty.call(ROUTES, action)) fail_('Unknown action: ' + action, 404);
    const route = ROUTES[action];
    if (method === 'GET' && !route.get) fail_('This action must be called with POST', 405);

    if (route.write) {
      lock = LockService.getScriptLock();
      if (!lock.tryLock(30000)) fail_('Server is busy, please try again', 503);
    }
    const result = route.fn(params) || {};
    return sendResponse({ success: true, message: result.message || 'OK', data: result.data === undefined ? null : result.data });
  } catch (err) {
    if (err && err.isApiError) {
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

/* ───────────────────────── SHEET SETUP ───────────────────────── */

function initializeSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  Object.keys(SHEET).forEach(function (key) {
    const name = SHEET[key];
    const requiredHeaders = HEADERS[key];
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);

    // Read the existing header row. Keep all existing columns and data intact.
    let lastCol = sh.getLastColumn();
    let existing = (sh.getLastRow() >= 1 && lastCol >= 1)
      ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); })
      : [];

    if (existing.filter(String).length === 0) {
      sh.getRange(1, 1, 1, requiredHeaders.length).setValues([requiredHeaders]);
      existing = requiredHeaders.slice();
    } else {
      // Add any missing required columns at the end. This migrates older sheets
      // (for example USERS sheets missing PasswordHash and Salt) without deleting data.
      requiredHeaders.forEach(function (header) {
        if (existing.indexOf(header) === -1) {
          lastCol++;
          sh.getRange(1, lastCol).setValue(header);
          existing.push(header);
        }
      });
    }

    const finalCols = sh.getLastColumn();
    const finalHeaders = sh.getRange(1, 1, 1, finalCols).getValues()[0].map(function (h) { return String(h).trim(); });
    sh.getRange(1, 1, 1, finalCols)
      .setBackground('#1F4E79').setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
    sh.setFrozenRows(1);

    const numeric = NON_TEXT_COLUMNS[key] || [];
    const rows = Math.max(sh.getMaxRows() - 1, 1);
    finalHeaders.forEach(function (header, i) {
      if (numeric.indexOf(header) === -1) sh.getRange(2, i + 1, rows, 1).setNumberFormat('@');
    });
  });

  const blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  return 'Sheets initialized and missing columns added';
}

// Run this from the Apps Script editor after updating the code to migrate old sheets.
function migrateDatabase() {
  const result = initializeSheets();
  Logger.log(result);
  return result;
}

/**
 * ONE-TIME PASSWORD RESET HELPER FOR AN EXISTING USER.
 * Edit the email and temporary password, run this function from the editor,
 * then remove this helper (or at least remove the password) from the project.
 * Never edit PasswordHash or Salt directly in Google Sheets.
 */
function resetExistingUserPasswordOnce() {
  const EMAIL_TO_RESET = 'khadijahrootme@gmail.com';
const TEMPORARY_PASSWORD = 'Khadijahroot2002';

  initializeSheets();
  const email = String(EMAIL_TO_RESET).trim().toLowerCase();
  const password = String(TEMPORARY_PASSWORD);
  if (!isEmail_(email)) throw new Error('Enter a valid email in EMAIL_TO_RESET.');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('Password must be at least 8 characters and contain letters and numbers.');
  }

  const user = getSheetData(SHEET.USERS).filter(function (u) {
    return String(u.Email).trim().toLowerCase() === email;
  })[0];
  if (!user) throw new Error('No user found with email: ' + email);

  const salt = Utilities.getUuid();
  const passwordHash = hashPassword_(password, salt);
  updateRecord_(SHEET.USERS, user._row, {
    PasswordHash: passwordHash,
    Salt: salt,
    Status: 'Active'
  });
  CacheService.getScriptCache().remove(loginFailKey_(email));
  Logger.log('Password reset successfully for ' + email + '. Remove this helper after use.');
}

/**
 * Run ONCE from the editor to create (or promote) an admin account.
 * Edit the values below first, run it, then REMOVE the password from the code.
 */
function createAdminUser() {
  const ADMIN = { name: 'Site Admin', email: 'admin@example.com', password: 'ChangeMe#2026', phone: '9876543210', district: 'Kozhikode' };

  initializeSheets();
  if (!isEmail_(ADMIN.email)) throw new Error('Set a valid admin email first');
  if (ADMIN.password.length < 8) throw new Error('Admin password must be at least 8 characters');

  const salt = Utilities.getUuid();
  const hash = hashPassword_(ADMIN.password, salt);
  const existing = getSheetData(SHEET.USERS).filter(function (u) { return String(u.Email).toLowerCase() === ADMIN.email.toLowerCase(); })[0];

  if (existing) {
    updateRecord_(SHEET.USERS, existing._row, { Role: ROLE.ADMIN, Status: 'Active', PasswordHash: hash, Salt: salt });
  } else {
    appendRecord_(SHEET.USERS, {
      UserID: generateID('U'), Name: ADMIN.name, Email: ADMIN.email.toLowerCase(), Phone: ADMIN.phone,
      District: ADMIN.district, Role: ROLE.ADMIN, Status: 'Active', JoinedDate: today_(),
      PasswordHash: hash, Salt: salt
    });
  }
  Logger.log('Admin ready: ' + ADMIN.email + '  -> now delete the password from this function!');
}

/* ───────────────────── GENERIC SHEET UTILITIES ───────────────────── */

function getSheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { initializeSheets(); sh = ss.getSheetByName(name); }
  if (!sh) fail_('Sheet not found: ' + name, 500);
  return sh;
}

function getSheetData(sheetName) {
  const sh = getSheet_(sheetName);
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  const values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0].map(function (h) { return String(h).trim(); });
  const out = [];
  for (let r = 1; r < values.length; r++) {
    if (values[r][0] === '' || values[r][0] === null) continue;
    const obj = { _row: r + 1 };
    for (let c = 0; c < headers.length; c++) {
      let v = values[r][c];
      if (v instanceof Date) v = Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      obj[headers[c]] = v;
    }
    out.push(obj);
  }
  return out;
}

function appendRecord_(sheetName, obj) {
  const sh = getSheet_(sheetName);
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
  const row = headers.map(function (h) { return obj[h] !== undefined ? obj[h] : ''; });
  sh.getRange(sh.getLastRow() + 1, 1, 1, headers.length).setValues([row]);
}

function updateRecord_(sheetName, rowIndex, changes) {
  const sh = getSheet_(sheetName);
  const n = sh.getLastColumn();
  const headers = sh.getRange(1, 1, 1, n).getValues()[0].map(function (h) { return String(h).trim(); });
  const range = sh.getRange(rowIndex, 1, 1, n);
  const row = range.getValues()[0];
  Object.keys(changes).forEach(function (key) {
    const i = headers.indexOf(key);
    if (i > -1) row[i] = changes[key];
  });
  range.setValues([row]);
}

function deleteRecord_(sheetName, rowIndex) {
  getSheet_(sheetName).deleteRow(rowIndex);
}

function toMap_(rows, key) {
  const m = {};
  rows.forEach(function (r) { m[r[key]] = r; });
  return m;
}

function generateID(prefix) {
  const sheetName = ID_PREFIX[prefix];
  if (!sheetName) throw new Error('Unknown ID prefix: ' + prefix);
  const sh = getSheet_(sheetName);
  const last = sh.getLastRow();
  let max = 0;
  if (last >= 2) {
    const re = new RegExp('^' + prefix + '(\\d+)$');
    sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r) {
      const m = re.exec(String(r[0]).trim());
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
  }
  return prefix + String(max + 1).padStart(3, '0');
}

function today_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/* ───────────────────── VALIDATION & ERRORS ───────────────────── */

function fail_(message, code) {
  const e = new Error(message);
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
  const hit = list.filter(function (x) { return x.toLowerCase() === v.toLowerCase(); })[0];
  if (!hit) fail_(label + ' must be one of: ' + list.join(', '));
  return hit;
}

function isEmail_(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s); }

function cleanPhone_(v, required) {
  let s = str_(v, 'Phone', { required: required });
  if (!s) return '';
  s = s.replace(/[\s\-()]/g, '').replace(/^\+?91/, '');
  if (!/^[6-9]\d{9}$/.test(s)) fail_('Phone must be a valid 10-digit mobile number');
  return s;
}

function has_(p, k) { return p[k] !== undefined && p[k] !== null; }
function isSellable_(lt) { return /sell/i.test(String(lt)); }
function isExchangeable_(lt) { return /exchange/i.test(String(lt)); }
function stripRow_(o) { const c = Object.assign({}, o); delete c._row; return c; }

/* ───────────────────── PASSWORDS, TOKENS, AUTH ───────────────────── */

function hashPassword_(password, salt) {
  const D = Utilities.DigestAlgorithm.SHA_256;
  const saltBytes = Utilities.newBlob(salt).getBytes();
  let digest = Utilities.computeDigest(D, Utilities.newBlob(password).getBytes().concat(saltBytes));
  for (let i = 1; i < CONFIG.HASH_ITERATIONS; i++) {
    digest = Utilities.computeDigest(D, digest.concat(saltBytes));
  }
  return digest.map(function (b) { return ('0' + (b & 0xFF).toString(16)).slice(-2); }).join('');
}

function safeEqual_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function getSecret_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('TOKEN_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('TOKEN_SECRET', s); }
  return s;
}

function sign_(data) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(data, getSecret_()));
}

function createToken_(user) {
  const payload = { uid: user.UserID, exp: Date.now() + CONFIG.TOKEN_TTL_SECONDS * 1000 };
  const body = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  return body + '.' + sign_(body);
}

function verifyToken_(token) {
  if (!token || typeof token !== 'string' || token.indexOf('.') < 0) fail_('Authentication required', 401);
  const parts = token.split('.');
  if (parts.length !== 2 || !safeEqual_(parts[1], sign_(parts[0]))) fail_('Invalid session. Please log in again.', 401);
  let payload;
  try {
    payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  } catch (e) { fail_('Invalid session. Please log in again.', 401); }
  if (!payload.exp || payload.exp < Date.now()) fail_('Session expired. Please log in again.', 401);
  return payload;
}

function validateUser(p) {
  const payload = verifyToken_(p.token);
  const user = getSheetData(SHEET.USERS).filter(function (u) { return u.UserID === payload.uid; })[0];
  if (!user) fail_('Account not found', 401);
  if (user.Status !== 'Active') fail_('Your account is ' + String(user.Status).toLowerCase() + '. Contact support.', 403);
  return user;
}

function checkAdmin(p) {
  const user = validateUser(p);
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
  const email = str_(p.email, 'Email', { required: true, max: 100 }).toLowerCase();
  const password = str_(p.password, 'Password', { required: true, max: 100 });
  const cache = CacheService.getScriptCache();
  const key = loginFailKey_(email);
  if (Number(cache.get(key) || 0) >= CONFIG.MAX_LOGIN_ATTEMPTS) fail_('Too many failed attempts. Try again in 15 minutes.', 429);

  const user = getSheetData(SHEET.USERS).filter(function (u) { return String(u.Email).toLowerCase() === email; })[0];
  const ok = user && user.Salt && user.PasswordHash && safeEqual_(hashPassword_(password, String(user.Salt)), user.PasswordHash);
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
  const name = str_(p.name, 'Name', { required: true, min: 2, max: 60 });
  const email = str_(p.email, 'Email', { required: true, max: 100 }).toLowerCase();
  if (!isEmail_(email)) fail_('Enter a valid email address');
  const phone = cleanPhone_(p.phone, true);
  const district = str_(p.district, 'District', { required: true, max: 50 });
  const password = str_(p.password, 'Password', { required: true, min: 8, max: 100 });
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) fail_('Password must contain letters and numbers');

  const users = getSheetData(SHEET.USERS);
  if (users.some(function (u) { return String(u.Email).toLowerCase() === email; })) fail_('This email is already registered', 409);

  const salt = Utilities.getUuid();
  const user = {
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
  const user = validateUser(p);
  const changes = {};
  if (has_(p, 'name')) changes.Name = str_(p.name, 'Name', { required: true, min: 2, max: 60 });
  if (has_(p, 'phone')) changes.Phone = cleanPhone_(p.phone, true);
  if (has_(p, 'district')) changes.District = str_(p.district, 'District', { required: true, max: 50 });

  if (has_(p, 'newPassword')) {
    const current = str_(p.currentPassword, 'Current password', { required: true });
    if (!safeEqual_(hashPassword_(current, String(user.Salt)), user.PasswordHash)) fail_('Current password is incorrect', 401);
    const np = str_(p.newPassword, 'New password', { required: true, min: 8, max: 100 });
    if (!/[A-Za-z]/.test(np) || !/\d/.test(np)) fail_('Password must contain letters and numbers');
    const salt = Utilities.getUuid();
    changes.Salt = salt;
    changes.PasswordHash = hashPassword_(np, salt);
  }
  if (Object.keys(changes).length === 0) fail_('Nothing to update');
  updateRecord_(SHEET.USERS, user._row, changes);
  return { message: 'Profile updated', data: publicUser_(Object.assign({}, user, changes)) };
}

/* ───────────────────────── BOOK HELPERS ───────────────────────── */

function getBookOrFail_(bookId) {
  const id = str_(bookId, 'Book ID', { required: true, max: 30 });
  const book = getSheetData(SHEET.BOOKS).filter(function (b) { return b.BookID === id; })[0];
  if (!book) fail_('Book not found', 404);
  return book;
}

function bookView_(b, usersMap) {
  const out = stripRow_(b);
  out.Price = Number(b.Price) || 0;
  const seller = usersMap[b.SellerID];
  out.SellerName = seller ? seller.Name : 'Unknown';
  return out;
}

function processImage_(img, bookId) {
  img = (img === undefined || img === null) ? '' : String(img).trim();
  if (!img) return '';
  if (/^https?:\/\//i.test(img)) {
    if (img.length > 2000) fail_('Image URL is too long');
    return img;
  }
  const m = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+\/=\s]+)$/.exec(img);
  if (!m) fail_('Image must be an http(s) URL or a base64 PNG/JPEG/WEBP/GIF data URL');
  const bytes = Utilities.base64Decode(m[2].replace(/\s/g, ''));
  if (bytes.length > CONFIG.MAX_IMAGE_BYTES) fail_('Image is too large (max 2 MB). Please compress it.');
  const ext = m[1].replace('jpeg', 'jpg');
  const mime = 'image/' + (ext === 'jpg' ? 'jpeg' : ext);
  const blob = Utilities.newBlob(bytes, mime, bookId + '.' + ext);
  const file = getImageFolder_().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';
}

function getImageFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('IMAGE_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } }
  const folder = DriveApp.createFolder(CONFIG.IMAGE_FOLDER_NAME);
  props.setProperty('IMAGE_FOLDER_ID', folder.getId());
  return folder;
}

function validateBookInput_(p, existing) {
  const isNew = !existing;
  const out = {};
  if (isNew || has_(p, 'title'))    out.Title = str_(p.title, 'Title', { required: true, max: 150 });
  if (isNew || has_(p, 'author'))   out.Author = str_(p.author, 'Author', { required: true, max: 100 });
  if (isNew || has_(p, 'category')) out.Category = str_(p.category, 'Category', { required: true, max: 50 });
  if (isNew || has_(p, 'condition')) out.Condition = oneOf_(p.condition, 'Condition', CONDITIONS, { required: true });
  if (isNew || has_(p, 'listingType')) out.ListingType = oneOf_(p.listingType, 'Listing type', LISTING_TYPES, { required: true });
  if (has_(p, 'district')) out.District = str_(p.district, 'District', { required: true, max: 50 });

  if (isNew || has_(p, 'price') || has_(p, 'listingType')) {
    const lt = out.ListingType || existing.ListingType;
    if (isSellable_(lt)) {
      const price = Number(has_(p, 'price') ? p.price : existing && existing.Price);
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
  const q = str_(has_(p, 'query') ? p.query : p.q, 'Search query', { max: 100 }).toLowerCase();
  if (requireQuery && !q) fail_('Search query is required');

  const same = function (a, b) { return String(a).toLowerCase() === String(b).toLowerCase(); };
  let books = getSheetData(SHEET.BOOKS).filter(function (b) { return b.Status === BOOK_STATUS.AVAILABLE; });

  if (q) books = books.filter(function (b) { return [b.Title, b.Author, b.Category].join(' ').toLowerCase().indexOf(q) > -1; });
  if (p.category) books = books.filter(function (b) { return same(b.Category, p.category); });
  if (p.condition) books = books.filter(function (b) { return same(b.Condition, p.condition); });
  if (p.district) books = books.filter(function (b) { return same(b.District, p.district); });
  if (p.listingType) {
    const lt = String(p.listingType).toLowerCase();
    books = books.filter(function (b) { return String(b.ListingType).toLowerCase().indexOf(lt) > -1; });
  }
  if (p.minPrice !== undefined && p.minPrice !== '') {
    const min = Number(p.minPrice); if (!isFinite(min)) fail_('minPrice must be a number');
    books = books.filter(function (b) { return Number(b.Price) >= min; });
  }
  if (p.maxPrice !== undefined && p.maxPrice !== '') {
    const max = Number(p.maxPrice); if (!isFinite(max)) fail_('maxPrice must be a number');
    books = books.filter(function (b) { return Number(b.Price) <= max; });
  }

  const sort = String(p.sortBy || 'newest');
  books.sort(function (a, b) {
    if (sort === 'priceLow') return Number(a.Price) - Number(b.Price);
    if (sort === 'priceHigh') return Number(b.Price) - Number(a.Price);
    return b._row - a._row;
  });

  let limit = parseInt(p.limit, 10); if (!isFinite(limit) || limit < 1) limit = CONFIG.DEFAULT_PAGE_SIZE;
  limit = Math.min(limit, CONFIG.MAX_PAGE_SIZE);
  let page = parseInt(p.page, 10); if (!isFinite(page) || page < 1) page = 1;
  const total = books.length;
  const usersMap = toMap_(getSheetData(SHEET.USERS), 'UserID');
  const slice = books.slice((page - 1) * limit, page * limit).map(function (b) { return bookView_(b, usersMap); });
  return { books: slice, total: total, page: page, limit: limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}

function removeBookCore_(book, byAdmin) {
  if (book.Status === BOOK_STATUS.SOLD || book.Status === BOOK_STATUS.EXCHANGED) {
    fail_('Sold or exchanged books are kept for order history and cannot be deleted');
  }
  if (book.Status === BOOK_STATUS.RESERVED) {
    if (!byAdmin) fail_('This book has an order in progress. Cancel the order first.');
    getSheetData(SHEET.ORDERS).forEach(function (o) {
      if (o.BookID === book.BookID && (o.OrderStatus === ORDER_STATUS.PENDING || o.OrderStatus === ORDER_STATUS.CONFIRMED)) {
        updateRecord_(SHEET.ORDERS, o._row, { OrderStatus: ORDER_STATUS.CANCELLED, PaymentStatus: PAYMENT_STATUS.CANCELLED });
      }
    });
  }
  getSheetData(SHEET.EXCHANGE).forEach(function (x) {
    if (x.Status === EXCHANGE_STATUS.PENDING && (x.OfferedBookID === book.BookID || x.WantedBookID === book.BookID)) {
      updateRecord_(SHEET.EXCHANGE, x._row, { Status: EXCHANGE_STATUS.CANCELLED });
    }
  });
  deleteRecord_(SHEET.BOOKS, book._row);
}

/* ───────────────────────── BOOK FUNCTIONS ───────────────────────── */

function getBooks(p)    { return { message: 'Books loaded', data: queryBooks_(p, false) }; }
function searchBooks(p) { return { message: 'Search results', data: queryBooks_(p, true) }; }
function filterBooks(p) { return { message: 'Filtered books', data: queryBooks_(p, false) }; }

function getBookById(p) {
  const book = getBookOrFail_(p.bookId);
  const viewer = tryUser_(p);
  const isOwner = viewer && viewer.UserID === book.SellerID;
  const isAdmin = viewer && viewer.Role === ROLE.ADMIN;
  if ((book.Status === BOOK_STATUS.PENDING || book.Status === BOOK_STATUS.REJECTED) && !isOwner && !isAdmin) {
    fail_('Book not found', 404);
  }
  const usersMap = toMap_(getSheetData(SHEET.USERS), 'UserID');
  const out = bookView_(book, usersMap);
  const seller = usersMap[book.SellerID];
  out.SellerDistrict = seller ? seller.District : '';
  return { message: 'Book loaded', data: out };
}

function addBook(p) {
  const user = validateUser(p);
  const fields = validateBookInput_(p, null);
  const bookId = generateID('B');
  const book = Object.assign({
    BookID: bookId,
    SellerID: user.UserID,
    ImageURL: processImage_(p.imageURL, bookId),
    District: user.District,
    Status: BOOK_STATUS.PENDING,
    AddedDate: today_()
  }, fields);
  if (has_(p, 'district')) book.District = fields.District;
  appendRecord_(SHEET.BOOKS, book);
  return { message: 'Book submitted. It will be visible once an admin approves it.', data: book };
}

function updateBook(p) {
  const user = validateUser(p);
  const book = getBookOrFail_(p.bookId);
  if (book.SellerID !== user.UserID) fail_('You can only edit your own listings', 403);
  if ([BOOK_STATUS.PENDING, BOOK_STATUS.AVAILABLE, BOOK_STATUS.REJECTED].indexOf(book.Status) === -1) {
    fail_('A ' + book.Status.toLowerCase() + ' book cannot be edited');
  }
  const changes = validateBookInput_(p, book);
  if (has_(p, 'imageURL')) changes.ImageURL = processImage_(p.imageURL, book.BookID);
  if (Object.keys(changes).length === 0) fail_('Nothing to update');
  if (book.Status === BOOK_STATUS.REJECTED) changes.Status = BOOK_STATUS.PENDING;
  updateRecord_(SHEET.BOOKS, book._row, changes);
  return { message: 'Book updated', data: stripRow_(Object.assign({}, book, changes)) };
}

function deleteBook(p) {
  const user = validateUser(p);
  const book = getBookOrFail_(p.bookId);
  if (book.SellerID !== user.UserID) fail_('You can only delete your own listings', 403);
  removeBookCore_(book, false);
  return { message: 'Book deleted', data: { BookID: book.BookID } };
}

function getMyBooks(p) {
  const user = validateUser(p);
  const usersMap = toMap_(getSheetData(SHEET.USERS), 'UserID');
  const books = getSheetData(SHEET.BOOKS)
    .filter(function (b) { return b.SellerID === user.UserID; })
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (b) { return bookView_(b, usersMap); });
  return { message: 'Your books', data: books };
}

/* ───────────────────────── ORDERS ───────────────────────── */

function createOrder(p) {
  const buyer = validateUser(p);
  const book = getBookOrFail_(p.bookId);

  if (book.SellerID === buyer.UserID) fail_('You cannot buy your own book');
  if (book.Status !== BOOK_STATUS.AVAILABLE) fail_('This book is no longer available');
  if (!isSellable_(book.ListingType)) fail_('This book is not listed for sale');

  const duplicate = getSheetData(SHEET.ORDERS).some(function (o) {
    return o.BookID === book.BookID && (o.OrderStatus === ORDER_STATUS.PENDING || o.OrderStatus === ORDER_STATUS.CONFIRMED);
  });
  if (duplicate) fail_('Another order is already in progress for this book', 409);

  const order = {
    OrderID: generateID('O'), BookID: book.BookID, BuyerID: buyer.UserID, SellerID: book.SellerID,
    Date: today_(), Amount: Number(book.Price) || 0,
    PaymentStatus: PAYMENT_STATUS.PENDING, OrderStatus: ORDER_STATUS.PENDING
  };
  appendRecord_(SHEET.ORDERS, order);
  updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.RESERVED });
  return { message: 'Order placed successfully', data: order };
}

function cancelOrder(p) {
  const user = validateUser(p);
  const id = str_(p.orderId, 'Order ID', { required: true, max: 30 });
  const order = getSheetData(SHEET.ORDERS).filter(function (o) { return o.OrderID === id; })[0];
  if (!order) fail_('Order not found', 404);
  if (order.BuyerID !== user.UserID && order.SellerID !== user.UserID) fail_('You are not part of this order', 403);
  if (order.OrderStatus !== ORDER_STATUS.PENDING) fail_('Only pending orders can be cancelled');

  updateRecord_(SHEET.ORDERS, order._row, { OrderStatus: ORDER_STATUS.CANCELLED, PaymentStatus: PAYMENT_STATUS.CANCELLED });
  releaseBook_(order.BookID);
  return { message: 'Order cancelled', data: { OrderID: order.OrderID, OrderStatus: ORDER_STATUS.CANCELLED } };
}

function releaseBook_(bookId) {
  const book = getSheetData(SHEET.BOOKS).filter(function (b) { return b.BookID === bookId; })[0];
  if (book && book.Status === BOOK_STATUS.RESERVED) updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.AVAILABLE });
}

function getMyOrders(p) {
  const user = validateUser(p);
  const books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  const users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  const list = getSheetData(SHEET.ORDERS)
    .filter(function (o) { return o.BuyerID === user.UserID || o.SellerID === user.UserID; })
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (o) {
      const mine = o.BuyerID === user.UserID ? 'Buyer' : 'Seller';
      const other = users[mine === 'Buyer' ? o.SellerID : o.BuyerID];
      const out = enrichOrder_(o, books, users);
      out.MyRole = mine;
      out.CounterpartName = other ? other.Name : 'Unknown';
      out.CounterpartPhone = other ? String(other.Phone || '') : '';
      return out;
    });
  return { message: 'Your orders', data: list };
}

function enrichOrder_(o, books, users) {
  const out = stripRow_(o);
  out.Amount = Number(o.Amount) || 0;
  const b = books[o.BookID], buyer = users[o.BuyerID], seller = users[o.SellerID];
  out.BookTitle = b ? b.Title : '(deleted book)';
  out.BookImage = b ? b.ImageURL : '';
  out.BuyerName = buyer ? buyer.Name : 'Unknown';
  out.SellerName = seller ? seller.Name : 'Unknown';
  return out;
}

/* ───────────────────────── EXCHANGES ───────────────────────── */

function createExchange(p) {
  const user = validateUser(p);
  const offeredId = str_(p.offeredBookId, 'Offered book ID', { required: true, max: 30 });
  const wantedId = str_(p.wantedBookId, 'Wanted book ID', { required: true, max: 30 });
  if (offeredId === wantedId) fail_('Choose two different books');
  const message = str_(p.message, 'Message', { max: 300 }) || 'Would you like to exchange?';

  const offered = getBookOrFail_(offeredId);
  const wanted = getBookOrFail_(wantedId);

  if (offered.SellerID !== user.UserID) fail_('You can only offer your own books', 403);
  if (wanted.SellerID === user.UserID) fail_('You cannot request your own book');
  if (offered.Status !== BOOK_STATUS.AVAILABLE) fail_('Your offered book is not available for exchange');
  if (wanted.Status !== BOOK_STATUS.AVAILABLE) fail_('The requested book is not available for exchange');
  if (!isExchangeable_(offered.ListingType)) fail_('Your book is not listed for exchange');
  if (!isExchangeable_(wanted.ListingType)) fail_('The requested book is not listed for exchange');

  const duplicate = getSheetData(SHEET.EXCHANGE).some(function (x) {
    return x.Status === EXCHANGE_STATUS.PENDING && x.OfferedBookID === offeredId && x.WantedBookID === wantedId;
  });
  if (duplicate) fail_('You already have a pending request for this exchange', 409);

  const ex = {
    ExchangeID: generateID('E'), OfferedBookID: offeredId, OfferedByUserID: user.UserID,
    WantedBookID: wantedId, WantedFromUserID: wanted.SellerID, Date: today_(),
    Message: message, Status: EXCHANGE_STATUS.PENDING
  };
  appendRecord_(SHEET.EXCHANGE, ex);
  return { message: 'Exchange request sent', data: ex };
}

function enrichExchange_(x, books, users) {
  const out = stripRow_(x);
  const o = books[x.OfferedBookID], w = books[x.WantedBookID], a = users[x.OfferedByUserID], b = users[x.WantedFromUserID];
  out.OfferedBookTitle = o ? o.Title : '(deleted book)';
  out.WantedBookTitle = w ? w.Title : '(deleted book)';
  out.OfferedByName = a ? a.Name : 'Unknown';
  out.WantedFromName = b ? b.Name : 'Unknown';
  return out;
}

function getMyExchanges(p) {
  const user = validateUser(p);
  const books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  const users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  const list = getSheetData(SHEET.EXCHANGE)
    .filter(function (x) { return x.OfferedByUserID === user.UserID || x.WantedFromUserID === user.UserID; })
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (x) {
      const out = enrichExchange_(x, books, users);
      out.Direction = x.OfferedByUserID === user.UserID ? 'Sent' : 'Received';
      return out;
    });
  return { message: 'Your exchanges', data: list };
}

/* ───────────────────────── REPORTS ───────────────────────── */

function submitReport(p) {
  const user = validateUser(p);
  const book = getBookOrFail_(p.bookId);
  const reason = str_(p.reason, 'Reason', { required: true, min: 5, max: 500 });
  if (book.SellerID === user.UserID) fail_('You cannot report your own listing');

  const dup = getSheetData(SHEET.REPORTS).some(function (r) {
    return r.BookID === book.BookID && r.ReportedByUserID === user.UserID && r.Status === 'Pending';
  });
  if (dup) fail_('You have already reported this book. It is under review.', 409);

  const report = { ReportID: generateID('R'), ReportedByUserID: user.UserID, BookID: book.BookID, Reason: reason, Date: today_(), Status: 'Pending' };
  appendRecord_(SHEET.REPORTS, report);
  return { message: 'Report submitted. Thank you!', data: report };
}

/* ───────────────────────── ADMIN FUNCTIONS ───────────────────────── */

function adminLogin(p) {
  return { message: 'Admin login successful', data: authenticate_(p, true) };
}

function countBy_(rows, field) {
  const m = {};
  rows.forEach(function (r) { const k = r[field] || 'Unknown'; m[k] = (m[k] || 0) + 1; });
  return m;
}

function getDashboardStats(p) {
  checkAdmin(p);
  const users = getSheetData(SHEET.USERS), books = getSheetData(SHEET.BOOKS), orders = getSheetData(SHEET.ORDERS);
  const exchanges = getSheetData(SHEET.EXCHANGE), reports = getSheetData(SHEET.REPORTS);
  const revenue = orders.filter(function (o) { return o.OrderStatus === ORDER_STATUS.COMPLETED; })
    .reduce(function (s, o) { return s + (Number(o.Amount) || 0); }, 0);
  return {
    message: 'Dashboard stats',
    data: {
      users: { total: users.length, byStatus: countBy_(users, 'Status'), byRole: countBy_(users, 'Role') },
      books: { total: books.length, byStatus: countBy_(books, 'Status') },
      orders: { total: orders.length, byStatus: countBy_(orders, 'OrderStatus'), completedRevenue: revenue },
      exchanges: { total: exchanges.length, byStatus: countBy_(exchanges, 'Status') },
      reports: { total: reports.length, byStatus: countBy_(reports, 'Status') }
    }
  };
}

function filterByStatus_(rows, field, status) {
  if (!status) return rows;
  return rows.filter(function (r) { return String(r[field]).toLowerCase() === String(status).toLowerCase(); });
}

function getAllUsers(p) {
  checkAdmin(p);
  const list = filterByStatus_(getSheetData(SHEET.USERS), 'Status', p.status).map(publicUser_);
  return { message: 'All users', data: list };
}

function updateUserStatus(p) {
  const admin = checkAdmin(p);
  const id = str_(p.userId, 'User ID', { required: true, max: 30 });
  const status = oneOf_(p.status, 'Status', USER_STATUS, { required: true });
  const target = getSheetData(SHEET.USERS).filter(function (u) { return u.UserID === id; })[0];
  if (!target) fail_('User not found', 404);
  if (target.UserID === admin.UserID) fail_('You cannot change your own status');
  if (target.Role === ROLE.ADMIN) fail_('Admin accounts cannot be changed here', 403);
  updateRecord_(SHEET.USERS, target._row, { Status: status });
  return { message: 'User ' + status.toLowerCase(), data: publicUser_(Object.assign({}, target, { Status: status })) };
}

function getAllBooks(p) {
  checkAdmin(p);
  const usersMap = toMap_(getSheetData(SHEET.USERS), 'UserID');
  const list = filterByStatus_(getSheetData(SHEET.BOOKS), 'Status', p.status)
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (b) { return bookView_(b, usersMap); });
  return { message: 'All books', data: list };
}

function approveBook(p) {
  checkAdmin(p);
  const book = getBookOrFail_(p.bookId);
  if (book.Status !== BOOK_STATUS.PENDING && book.Status !== BOOK_STATUS.REJECTED) fail_('Only pending or rejected books can be approved');
  updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.AVAILABLE });
  return { message: 'Book approved', data: { BookID: book.BookID, Status: BOOK_STATUS.AVAILABLE } };
}

function rejectBook(p) {
  checkAdmin(p);
  const book = getBookOrFail_(p.bookId);
  if (book.Status !== BOOK_STATUS.PENDING && book.Status !== BOOK_STATUS.AVAILABLE) fail_('Only pending or available books can be rejected');
  updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.REJECTED });
  return { message: 'Book rejected', data: { BookID: book.BookID, Status: BOOK_STATUS.REJECTED } };
}

function adminDeleteBook(p) {
  checkAdmin(p);
  const book = getBookOrFail_(p.bookId);
  removeBookCore_(book, true);
  return { message: 'Book deleted', data: { BookID: book.BookID } };
}

function getAllOrders(p) {
  checkAdmin(p);
  const books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  const users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  const list = filterByStatus_(getSheetData(SHEET.ORDERS), 'OrderStatus', p.status)
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (o) { return enrichOrder_(o, books, users); });
  return { message: 'All orders', data: list };
}

function updateOrderStatus(p) {
  checkAdmin(p);
  const id = str_(p.orderId, 'Order ID', { required: true, max: 30 });
  const status = oneOf_(p.status, 'Order status', Object.keys(ORDER_TRANSITIONS), { required: true });
  const order = getSheetData(SHEET.ORDERS).filter(function (o) { return o.OrderID === id; })[0];
  if (!order) fail_('Order not found', 404);
  if (ORDER_TRANSITIONS[order.OrderStatus].indexOf(status) === -1) {
    fail_('Cannot change order from ' + order.OrderStatus + ' to ' + status);
  }

  const changes = { OrderStatus: status };
  if (status === ORDER_STATUS.COMPLETED) {
    changes.PaymentStatus = PAYMENT_STATUS.PAID;
    const book = getSheetData(SHEET.BOOKS).filter(function (b) { return b.BookID === order.BookID; })[0];
    if (book) updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.SOLD });
  } else if (status === ORDER_STATUS.CANCELLED) {
    changes.PaymentStatus = PAYMENT_STATUS.CANCELLED;
    releaseBook_(order.BookID);
  }
  updateRecord_(SHEET.ORDERS, order._row, changes);
  return { message: 'Order ' + status.toLowerCase(), data: stripRow_(Object.assign({}, order, changes)) };
}

function getAllExchanges(p) {
  checkAdmin(p);
  const books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  const users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  const list = filterByStatus_(getSheetData(SHEET.EXCHANGE), 'Status', p.status)
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (x) { return enrichExchange_(x, books, users); });
  return { message: 'All exchanges', data: list };
}

function getExchangeOrFail_(id) {
  id = str_(id, 'Exchange ID', { required: true, max: 30 });
  const ex = getSheetData(SHEET.EXCHANGE).filter(function (x) { return x.ExchangeID === id; })[0];
  if (!ex) fail_('Exchange not found', 404);
  return ex;
}

function approveExchange(p) {
  checkAdmin(p);
  const ex = getExchangeOrFail_(p.exchangeId);
  if (ex.Status !== EXCHANGE_STATUS.PENDING) fail_('Only pending exchanges can be approved');

  const books = getSheetData(SHEET.BOOKS);
  const offered = books.filter(function (b) { return b.BookID === ex.OfferedBookID; })[0];
  const wanted = books.filter(function (b) { return b.BookID === ex.WantedBookID; })[0];
  if (!offered || !wanted) fail_('One of the books no longer exists. Reject this exchange.');
  if (offered.Status !== BOOK_STATUS.AVAILABLE || wanted.Status !== BOOK_STATUS.AVAILABLE) {
    fail_('One of the books is no longer available. Reject this exchange.');
  }

  updateRecord_(SHEET.BOOKS, offered._row, { Status: BOOK_STATUS.EXCHANGED });
  updateRecord_(SHEET.BOOKS, wanted._row, { Status: BOOK_STATUS.EXCHANGED });
  updateRecord_(SHEET.EXCHANGE, ex._row, { Status: EXCHANGE_STATUS.APPROVED });

  getSheetData(SHEET.EXCHANGE).forEach(function (x) {
    if (x.ExchangeID !== ex.ExchangeID && x.Status === EXCHANGE_STATUS.PENDING &&
        [x.OfferedBookID, x.WantedBookID].some(function (id) { return id === ex.OfferedBookID || id === ex.WantedBookID; })) {
      updateRecord_(SHEET.EXCHANGE, x._row, { Status: EXCHANGE_STATUS.REJECTED });
    }
  });
  return { message: 'Exchange approved', data: { ExchangeID: ex.ExchangeID, Status: EXCHANGE_STATUS.APPROVED } };
}

function rejectExchange(p) {
  checkAdmin(p);
  const ex = getExchangeOrFail_(p.exchangeId);
  if (ex.Status !== EXCHANGE_STATUS.PENDING) fail_('Only pending exchanges can be rejected');
  updateRecord_(SHEET.EXCHANGE, ex._row, { Status: EXCHANGE_STATUS.REJECTED });
  return { message: 'Exchange rejected', data: { ExchangeID: ex.ExchangeID, Status: EXCHANGE_STATUS.REJECTED } };
}

function getAllReports(p) {
  checkAdmin(p);
  const books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  const users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  const list = filterByStatus_(getSheetData(SHEET.REPORTS), 'Status', p.status)
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (r) {
      const out = stripRow_(r);
      const b = books[r.BookID], u = users[r.ReportedByUserID];
      out.BookTitle = b ? b.Title : '(deleted book)';
      out.BookSellerID = b ? b.SellerID : '';
      out.ReportedByName = u ? u.Name : 'Unknown';
      return out;
    });
  return { message: 'All reports', data: list };
}

function updateReportStatus(p) {
  checkAdmin(p);
  const id = str_(p.reportId, 'Report ID', { required: true, max: 30 });
  const status = oneOf_(p.status, 'Status', REPORT_STATUS, { required: true });
  const report = getSheetData(SHEET.REPORTS).filter(function (r) { return r.ReportID === id; })[0];
  if (!report) fail_('Report not found', 404);
  updateRecord_(SHEET.REPORTS, report._row, { Status: status });
  return { message: 'Report ' + status.toLowerCase(), data: { ReportID: id, Status: status } };
}

/* ───────────────────────── TEST HELPER ───────────────────────── */

function testRouter() {
  const out = doPost({ postData: { contents: JSON.stringify({ action: 'getBooks' }) } });
  Logger.log(out.getContent());
}