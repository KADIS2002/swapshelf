#!/usr/bin/env node
/**
 * SwapShelf backend test suite.
 *
 * Loads the real backend/*.gs files into a VM and runs them against an
 * in-memory implementation of the Google Sheets surface they use
 * (SpreadsheetApp, getRange/getValues/setValues, Utilities, PropertiesService,
 * LockService, ContentService). Every call goes through the real doPost router,
 * so routing, token auth, validation, locking and persistence are all exercised.
 *
 * Run: npm run test:backend
 */

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

const root = process.cwd()
// Apps Script links all files before evaluating route tables, so handler
// definitions must exist before Code.gs registers them. Setting
// BACKEND_BUNDLE=1 tests the generated single-file build instead.
const BUNDLE_ONLY = process.env.BACKEND_BUNDLE === '1'
const BACKEND_FILES = BUNDLE_ONLY
  ? ['backend/dist/SwapShelf.gs']
  : ['backend/Exchange.gs', 'backend/Connections.gs', 'backend/WhatsApp.gs', 'backend/Code.gs']

/* ───────────────────────── fake Google Sheets ───────────────────────── */

class FakeRange {
  constructor(sheet, row, col, numRows, numCols) {
    this.sheet = sheet
    this.row = row
    this.col = col
    this.numRows = numRows
    this.numCols = numCols
  }

  _grow() {
    const sheet = this.sheet
    while (sheet.grid.length < this.row + this.numRows - 1) sheet.grid.push([])
    for (let r = this.row; r < this.row + this.numRows; r++) {
      const line = sheet.grid[r - 1]
      while (line.length < this.col + this.numCols - 1) line.push('')
    }
  }

  getValues() {
    const out = []
    for (let r = 0; r < this.numRows; r++) {
      const line = this.sheet.grid[this.row + r - 1] || []
      const values = []
      for (let c = 0; c < this.numCols; c++) {
        const value = line[this.col + c - 1]
        values.push(value === undefined || value === null ? '' : value)
      }
      out.push(values)
    }
    return out
  }

  setValues(values) {
    this._grow()
    values.forEach((rowValues, r) => {
      rowValues.forEach((value, c) => {
        this.sheet.grid[this.row + r - 1][this.col + c - 1] = value
      })
    })
    return this
  }

  setValue(value) { return this.setValues([[value]]) }
  setNumberFormat() { return this }
  setBackground() { return this }
  setFontColor() { return this }
  setFontWeight() { return this }
  setHorizontalAlignment() { return this }
}

class FakeSheet {
  constructor(name) {
    this.name = name
    this.grid = []
  }

  getSheetName() { return this.name }

  getLastRow() {
    for (let r = this.grid.length - 1; r >= 0; r--) {
      if ((this.grid[r] || []).some((value) => value !== '' && value !== null && value !== undefined)) {
        return r + 1
      }
    }
    return 0
  }

  getLastColumn() {
    let last = 0
    for (const line of this.grid) {
      for (let c = line.length - 1; c >= 0; c--) {
        if (line[c] !== '' && line[c] !== null && line[c] !== undefined) {
          last = Math.max(last, c + 1)
          break
        }
      }
    }
    return last
  }

  getMaxRows() { return Math.max(1000, this.grid.length) }

  getRange(row, col, numRows = 1, numCols = 1) {
    return new FakeRange(this, row, col, numRows, numCols)
  }

  setFrozenRows() { return this }
  deleteRow(rowIndex) { this.grid.splice(rowIndex - 1, 1) }
}

class FakeSpreadsheet {
  constructor() {
    this.sheets = new Map()
  }

  getSheetByName(name) { return this.sheets.get(name) || null }
  insertSheet(name) {
    const sheet = new FakeSheet(name)
    this.sheets.set(name, sheet)
    return sheet
  }
  getSheets() { return [...this.sheets.values()] }
}

/* ───────────────────────── Utilities / services ───────────────────────── */

const toBytes = (data) => {
  if (Array.isArray(data)) return Buffer.from(data.map((b) => b & 0xff))
  return Buffer.from(String(data), 'utf8')
}

const pad = (text) => text + '='.repeat((4 - (text.length % 4)) % 4)

function formatDate(date, timeZone, pattern) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timeZone || 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date)
  const pick = (type) => (parts.find((part) => part.type === type) || {}).value || ''
  if (/yyyy-MM-dd$/.test(pattern)) return `${pick('year')}-${pick('month')}-${pick('day')}`
  return `${pick('year')}-${pick('month')}-${pick('day')} ${pick('hour')}:${pick('minute')}:${pick('second')}`
}

function makeSandbox() {
  const state = {
    spreadsheet: new FakeSpreadsheet(),
    properties: new Map(),
    cache: new Map(),
    triggers: [],
    cloudinaryAssets: new Map(),
    fetchCalls: [],
    sourceImageResponse: { code: 200, mimeType: 'image/jpeg', bytes: Buffer.from('fake-jpeg') },
    cloudinaryLookupResponse: null,
    cloudinaryLookupException: null,
    cloudinaryUploadResponse: null,
    cloudinaryUploadException: null,
    logs: [],
  }

  const response = (code, body = {}, blob = null) => ({
    getResponseCode: () => code,
    getContentText: () => typeof body === 'string' ? body : JSON.stringify(body),
    getBlob: () => blob,
  })

  const sandbox = {
    console: { log() {}, error() {}, warn() {} },
    Logger: { log: (...args) => state.logs.push(args.map((a) => String(a)).join(' ')) },
    JSON, Math, Date, String, Number, Boolean, Array, Object, RegExp, Error, parseInt, parseFloat, isFinite, isNaN,

    SpreadsheetApp: { getActiveSpreadsheet: () => state.spreadsheet },
    Session: { getScriptTimeZone: () => 'Asia/Kolkata', getActiveUser: () => ({ getEmail: () => '' }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ScriptApp: {
      getProjectTriggers: () => state.triggers.slice(),
      deleteTrigger: (trigger) => { state.triggers = state.triggers.filter((item) => item.getUniqueId() !== trigger.getUniqueId()) },
      newTrigger: (handler) => {
        const builder = {
          timeBased: () => builder,
          everyHours: (hours) => { builder.hours = hours; return builder },
          create: () => {
            const trigger = { handler, hours: builder.hours, id: `TR${state.triggers.length + 1}`, getHandlerFunction() { return this.handler }, getUniqueId() { return this.id } }
            state.triggers.push(trigger)
            return trigger
          },
        }
        return builder
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (state.properties.has(k) ? state.properties.get(k) : null),
        setProperty: (k, v) => { state.properties.set(k, v) },
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (state.cache.has(k) ? state.cache.get(k) : null),
        put: (k, v) => { state.cache.set(k, v) },
        remove: (k) => { state.cache.delete(k) },
      }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({
        text,
        getContent: () => text,
        setMimeType() { return this },
      }),
    },
    DriveApp: {},
    MailApp: {},
    UrlFetchApp: {
      fetch: (url, options = {}) => {
        state.fetchCalls.push({ url, options })
        if (String(url).includes('/resources/image/upload/')) {
          if (state.cloudinaryLookupException) throw new Error(state.cloudinaryLookupException)
          if (state.cloudinaryLookupResponse) return response(state.cloudinaryLookupResponse.code, state.cloudinaryLookupResponse.body)
          const publicId = decodeURIComponent(String(url).split('/').pop())
          return state.cloudinaryAssets.has(publicId)
            ? response(200, state.cloudinaryAssets.get(publicId))
            : response(404, { error: { message: 'Not found' } })
        }
        if (String(url).includes('/image/upload') && options.method === 'post') {
          if (state.cloudinaryUploadException) throw new Error(state.cloudinaryUploadException)
          const params = options.payload
          if (!/^[a-f0-9]{40}$/.test(String(params.signature))) return response(401, { error: { message: 'Invalid signature' } })
          if (state.cloudinaryUploadResponse) return response(state.cloudinaryUploadResponse.code, state.cloudinaryUploadResponse.body)
          // Real Cloudinary prepends the folder parameter to public_id in the
          // returned asset, e.g. folder=a/b + public_id=c -> a/b/c.
          const fullPublicId = `${params.folder}/${params.public_id}`
          const asset = {
            public_id: fullPublicId,
            secure_url: `https://res.cloudinary.com/vw9o7lft/image/upload/v123/${fullPublicId}.jpg`,
          }
          state.cloudinaryAssets.set(fullPublicId, asset)
          return response(200, asset)
        }
        const image = state.sourceImageResponse
        const blob = {
          getBytes: () => [...image.bytes],
          getContentType: () => image.mimeType,
        }
        return response(image.code, {}, blob)
      },
    },
    Utilities: {
      DigestAlgorithm: { SHA_1: 'SHA_1', SHA_256: 'SHA_256' },
      formatDate,
      getUuid: () => crypto.randomUUID(),
      base64Encode: (data) => toBytes(data).toString('base64'),
      base64EncodeWebSafe: (data) => toBytes(data).toString('base64url'),
      base64DecodeWebSafe: (text) => [...Buffer.from(pad(String(text)), 'base64url')],
      computeHmacSha256Signature: (data, key) =>
        [...crypto.createHmac('sha256', toBytes(key)).update(toBytes(data)).digest()],
      computeDigest: (alg, data) =>
        [...crypto.createHash(alg === 'SHA_1' ? 'sha1' : 'sha256').update(toBytes(data)).digest()],
      newBlob: (data, _mime, name) => {
        const buf = toBytes(data)
        return {
          getBytes: () => [...buf],
          getDataAsString: () => buf.toString('utf8'),
          getName: () => name || '',
        }
      },
    },
  }

  const context = vm.createContext(sandbox)
  for (const file of BACKEND_FILES) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file })
  }
  return { context, state }
}

/* ───────────────────────── harness ───────────────────────── */

let passed = 0
const failures = []
const testFilter = process.argv.slice(2).join(' ').toLowerCase()

function test(name, fn) {
  if (testFilter && !name.toLowerCase().includes(testFilter)) return
  try {
    fn()
    passed++
    console.log(`PASS  ${name}`)
  } catch (err) {
    failures.push({ name, message: err && err.message ? err.message : String(err) })
    console.log(`FAIL  ${name}\n      ${err && err.message ? err.message : err}`)
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function assertEqual(actual, expected, message) {
  if (String(actual) !== String(expected)) {
    throw new Error(`${message} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`)
  }
}

function assertIncludes(haystack, needle, message) {
  if (String(haystack).toLowerCase().indexOf(String(needle).toLowerCase()) === -1) {
    throw new Error(`${message} (looked for ${JSON.stringify(needle)} in ${JSON.stringify(haystack)})`)
  }
}

const { context, state } = makeSandbox()

function api(action, params = {}) {
  const response = context.doPost({ postData: { contents: JSON.stringify({ action, ...params }) } })
  return JSON.parse(response.getContent())
}

function ok(action, params) {
  const body = api(action, params)
  if (body.success !== true) throw new Error(`${action} failed: ${body.error} (code ${body.code})`)
  return body.data
}

function denied(action, params, expectedCode, expectedText) {
  const body = api(action, params)
  if (body.success !== false) throw new Error(`${action} unexpectedly succeeded`)
  if (expectedCode && Number(body.code) !== Number(expectedCode)) {
    throw new Error(`${action} returned code ${body.code}, expected ${expectedCode} (${body.error})`)
  }
  if (expectedText) assertIncludes(body.error, expectedText, `${action} error text`)
  return body
}

function rows(sheetName) {
  return context.getSheetData(sheetName)
}

function seed(sheetName, headers, records) {
  const sheet = state.spreadsheet.insertSheet(sheetName)
  sheet.getRange(1, 1, 1, headers.length).setValues([headers])
  records.forEach((record, index) => {
    const row = headers.map((header) => (record[header] === undefined ? '' : record[header]))
    sheet.getRange(2 + index, 1, 1, row.length).setValues([row])
  })
  return sheet
}

/* ───────────────────────── fixture ───────────────────────── */

const USERS = context.HEADERS.USERS
const BOOKS = context.HEADERS.BOOKS

const people = [
  { UserID: 'U001', Name: 'Aarav Menon', Email: 'aarav@example.com', Phone: '9876543210', District: 'Kozhikode', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
  { UserID: 'U002', Name: 'Bhavna Rao', Email: 'bhavna@example.com', Phone: '9876543211', District: 'Kochi', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
  { UserID: 'U003', Name: 'Chetan Das', Email: 'chetan@example.com', Phone: '9876543212', District: 'Thrissur', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
]

const listings = [
  { BookID: 'B001', SellerID: 'U002', Title: 'Clean Code', Author: 'Robert C. Martin', Category: 'Technology', Condition: 'Good', ImageURL: 'https://img.test/clean.jpg', ListingType: 'Sell', Price: 450, Status: 'Available', District: 'Kochi', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B002', SellerID: 'U002', Title: 'The Pragmatic Programmer', Author: 'Andrew Hunt', Category: 'Technology', Condition: 'Like New', ImageURL: 'https://img.test/pragmatic.jpg', ListingType: 'Exchange', Price: 0, Status: 'Available', District: 'Kochi', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B003', SellerID: 'U002', Title: 'Refactoring', Author: 'Martin Fowler', Category: 'Technology', Condition: 'Good', ImageURL: 'https://img.test/refactoring.jpg', ListingType: 'Sell & Exchange', Price: 600, Status: 'Available', District: 'Kochi', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B004', SellerID: 'U001', Title: 'My Own Shelf Copy', Author: 'Aarav Menon', Category: 'Fiction', Condition: 'Fair', ImageURL: '', ListingType: 'Sell', Price: 150, Status: 'Available', District: 'Kozhikode', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B005', SellerID: 'U002', Title: 'Already Sold', Author: 'Someone', Category: 'Fiction', Condition: 'Good', ImageURL: '', ListingType: 'Sell', Price: 200, Status: 'Sold', District: 'Kochi', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
]

seed('USERS', USERS, people)
seed('BOOKS', BOOKS, listings)

const tokenOf = (userId) => context.createToken_(people.find((p) => p.UserID === userId))
const TOKEN = { U001: tokenOf('U001'), U002: tokenOf('U002'), U003: tokenOf('U003') }

/* ───────────────────────── 1. database migration ───────────────────────── */

test('health check reports the new backend version', () => {
  const response = context.doGet({ parameter: {} })
  const body = JSON.parse(response.getContent())
  assertEqual(body.data.version, context.CONFIG.VERSION, 'health version')
  assertEqual(context.CONFIG.VERSION, '3.8.1', 'VERSION constant')
})

test('[external-request] authorizeExternalRequestScope runs the UrlFetchApp consent check', () => {
  assertEqual(typeof context.authorizeExternalRequestScope, 'function', 'authorizeExternalRequestScope is not defined in the backend sources')
  const result = context.authorizeExternalRequestScope()
  assertEqual(result.authorized, true, 'external request authorization check did not succeed')
  assertEqual(result.httpStatus, 200, 'external request authorization check status')
})

test('[manifest] appsscript.json declares the scopes the backend services require', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'backend/appsscript.json'), 'utf8'))
  const scopes = manifest.oauthScopes || []
  for (const required of [
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/drive',
    'https://www.googleapis.com/auth/script.scriptapp',
    'https://www.googleapis.com/auth/script.external_request',
  ]) {
    assert(scopes.includes(required), `appsscript.json is missing OAuth scope ${required}`)
  }
  assertEqual(manifest.timeZone, 'Asia/Kolkata', 'manifest timeZone changed')
  assertEqual(manifest.webapp.executeAs, 'USER_DEPLOYING', 'manifest webapp executeAs changed')
  assertEqual(manifest.webapp.access, 'ANYONE_ANONYMOUS', 'manifest webapp access changed')
})

test('[cloudinary] admin migrates one image, signs upload, and preserves the source URL', () => {
  const scenario = makeSandbox()
  const sc = scenario.context
  sc.initializeSheets()
  const admin = { UserID: 'U901', Name: 'Image Admin', Email: 'image-admin@example.com', Phone: '9876543213', District: 'Kochi', Role: 'Admin', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' }
  const member = { UserID: 'U902', Name: 'Regular User', Email: 'image-user@example.com', Phone: '9876543214', District: 'Kochi', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' }
  sc.appendRecord_('USERS', admin)
  sc.appendRecord_('USERS', member)
  const source = 'https://drive.google.com/thumbnail?id=sourceImage123456789&sz=w1000'
  sc.appendRecord_('BOOKS', { BookID: 'B901', SellerID: member.UserID, Title: 'Migration Test', Author: 'Test Author', Category: 'Fiction', Condition: 'Good', ImageURL: source, ListingType: 'Sell', Price: 100, Status: 'Available', District: 'Kochi' })
  scenario.state.properties.set('CLOUDINARY_CLOUD_NAME', 'vw9o7lft')
  scenario.state.properties.set('CLOUDINARY_API_KEY', 'test-api-key')
  scenario.state.properties.set('CLOUDINARY_API_SECRET', 'test-api-secret')
  const adminToken = sc.createToken_(admin)
  const responseBody = (token) => JSON.parse(sc.doPost({ postData: { contents: JSON.stringify({ action: 'migrateBookImageToCloudinary', token, bookId: 'B901' }) } }).getContent())

  const denied = responseBody(sc.createToken_(member))
  assertEqual(denied.success, false, 'non-admin migration was accepted')
  assertEqual(denied.code, 403, 'non-admin migration status')
  assertEqual(sc.getBookOrFail_('B901').ImageURL, source, 'non-admin changed ImageURL')

  const migrated = responseBody(adminToken)
  assertEqual(migrated.success, true, 'admin image migration')
  assertIncludes(migrated.data.imageURL, '/f_auto,q_auto/', 'automatic image delivery transforms missing')
  assertEqual(sc.getBookOrFail_('B901').ImageURL, migrated.data.imageURL, 'sheet ImageURL was not updated')
  const backup = JSON.parse(scenario.state.properties.get('CLOUDINARY_IMAGE_BACKUP_B901'))
  assertEqual(backup.originalURL, source, 'original URL was not backed up')
  const upload = scenario.state.fetchCalls.find((call) => call.options.method === 'post')
  assertEqual(upload.options.payload.folder, 'swapshelf/books', 'Cloudinary folder')
  assertEqual(upload.options.payload.overwrite, 'false', 'Cloudinary overwrite protection')
  assert(/^[a-f0-9]{40}$/.test(upload.options.payload.signature), 'Cloudinary signature is not SHA-1 hex')
  const signedPayload = { ...upload.options.payload }
  delete signedPayload.file
  delete signedPayload.api_key
  delete signedPayload.signature
  const canonical = Object.keys(signedPayload).sort().map((key) => `${key}=${signedPayload[key]}`).join('&')
  const expectedSignature = crypto.createHash('sha1').update(`${canonical}test-api-secret`).digest('hex')
  assertEqual(upload.options.payload.signature, expectedSignature, 'Cloudinary signature canonicalization')

  sc.updateRecord_('BOOKS', sc.getBookOrFail_('B901')._row, { ImageURL: source })
  const second = responseBody(adminToken)
  assertEqual(second.success, true, 'repeat migration should be safe')
  assertEqual(scenario.state.fetchCalls.filter((call) => call.options.method === 'post').length, 1, 'retry uploaded a duplicate')
  assertEqual(sc.getBookOrFail_('B901').ImageURL, migrated.data.imageURL, 'retry did not restore the successful Cloudinary URL')
})

test('[cloudinary] inaccessible sources never replace the working image URL', () => {
  const scenario = makeSandbox()
  const sc = scenario.context
  sc.initializeSheets()
  const admin = { UserID: 'U911', Name: 'Image Admin', Email: 'image-admin2@example.com', Phone: '9876543213', District: 'Kochi', Role: 'Admin', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' }
  sc.appendRecord_('USERS', admin)
  const source = 'https://drive.google.com/thumbnail?id=unavailable123456789&sz=w1000'
  sc.appendRecord_('BOOKS', { BookID: 'B911', SellerID: 'U911', Title: 'Unavailable Image', Author: 'Test Author', Category: 'Fiction', Condition: 'Good', ImageURL: source, ListingType: 'Sell', Price: 100, Status: 'Available', District: 'Kochi' })
  scenario.state.properties.set('CLOUDINARY_CLOUD_NAME', 'vw9o7lft')
  scenario.state.properties.set('CLOUDINARY_API_KEY', 'test-api-key')
  scenario.state.properties.set('CLOUDINARY_API_SECRET', 'test-api-secret')
  scenario.state.sourceImageResponse = { code: 403, mimeType: 'text/html', bytes: Buffer.from('access denied') }
  const response = JSON.parse(sc.doPost({ postData: { contents: JSON.stringify({ action: 'migrateBookImageToCloudinary', token: sc.createToken_(admin), bookId: 'B911' }) } }).getContent())
  assertEqual(response.success, false, 'inaccessible image migration succeeded')
  assertIncludes(response.error, 'accessible image', 'source failure message')
  assertEqual(sc.getBookOrFail_('B911').ImageURL, source, 'failed migration replaced ImageURL')
  assertEqual(scenario.state.fetchCalls.filter((call) => call.options.method === 'post').length, 0, 'failed source attempted Cloudinary upload')
})

test('[cloudinary] lookup errors include safe HTTP or transport diagnostics', () => {
  const scenario = makeSandbox()
  const sc = scenario.context
  sc.initializeSheets()
  const admin = { UserID: 'U921', Name: 'Image Admin', Email: 'image-admin3@example.com', Phone: '9876543213', District: 'Kochi', Role: 'Admin', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' }
  sc.appendRecord_('USERS', admin)
  const source = 'https://drive.google.com/thumbnail?id=diagnostic123456789&sz=w1000'
  sc.appendRecord_('BOOKS', { BookID: 'B921', SellerID: 'U921', Title: 'Diagnostic Image', Author: 'Test Author', Category: 'Fiction', Condition: 'Good', ImageURL: source, ListingType: 'Sell', Price: 100, Status: 'Available', District: 'Kochi' })
  scenario.state.properties.set('CLOUDINARY_CLOUD_NAME', 'vw9o7lft')
  scenario.state.properties.set('CLOUDINARY_API_KEY', 'test-api-key')
  scenario.state.properties.set('CLOUDINARY_API_SECRET', 'test-api-secret')
  const invoke = () => JSON.parse(sc.doPost({ postData: { contents: JSON.stringify({ action: 'migrateBookImageToCloudinary', token: sc.createToken_(admin), bookId: 'B921' }) } }).getContent())

  scenario.state.cloudinaryLookupResponse = { code: 401, body: { error: { message: 'Invalid api_key=test-api-key token=private-token signature=private-signature' } } }
  const httpFailure = invoke()
  assertEqual(httpFailure.success, false, 'HTTP lookup error unexpectedly succeeded')
  assertIncludes(httpFailure.error, 'HTTP 401', 'lookup HTTP status missing')
  assertIncludes(httpFailure.error, '[redacted]', 'sensitive Cloudinary fields were not redacted')
  assert(!/test-api-key|private-token|private-signature/.test(httpFailure.error), 'lookup error exposed credentials, token, or signature')
  assertEqual(sc.getBookOrFail_('B921').ImageURL, source, 'HTTP lookup error changed ImageURL')

  scenario.state.cloudinaryLookupResponse = null
  scenario.state.cloudinaryLookupException = 'DNS failure api_secret=test-api-secret token=private-token'
  const transportFailure = invoke()
  assertEqual(transportFailure.success, false, 'transport lookup error unexpectedly succeeded')
  assertIncludes(transportFailure.error, 'status unavailable', 'transport failure status was misleading')
  assert(!/test-api-secret|private-token/.test(transportFailure.error), 'transport error exposed credentials or token')
  assertEqual(sc.getBookOrFail_('B921').ImageURL, source, 'transport lookup error changed ImageURL')
})

function cloudinaryUploadScenario(bookId) {
  const scenario = makeSandbox()
  const sc = scenario.context
  sc.initializeSheets()
  const admin = { UserID: 'U93' + bookId.slice(1), Name: 'Image Admin', Email: 'image-admin-' + bookId + '@example.com', Phone: '9876543215', District: 'Kochi', Role: 'Admin', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' }
  sc.appendRecord_('USERS', admin)
  const source = 'https://drive.google.com/thumbnail?id=uploadDiag' + bookId + '12345&sz=w1000'
  sc.appendRecord_('BOOKS', { BookID: bookId, SellerID: admin.UserID, Title: 'Upload Diagnostic', Author: 'Test Author', Category: 'Fiction', Condition: 'Good', ImageURL: source, ListingType: 'Sell', Price: 100, Status: 'Available', District: 'Kochi' })
  scenario.state.properties.set('CLOUDINARY_CLOUD_NAME', 'vw9o7lft')
  scenario.state.properties.set('CLOUDINARY_API_KEY', 'test-api-key')
  scenario.state.properties.set('CLOUDINARY_API_SECRET', 'test-api-secret')
  return {
    scenario, sc, source,
    invoke: () => JSON.parse(sc.doPost({ postData: { contents: JSON.stringify({ action: 'migrateBookImageToCloudinary', token: sc.createToken_(admin), bookId }) } }).getContent()),
    uploads: () => scenario.state.fetchCalls.filter((call) => call.options.method === 'post').length,
  }
}

const SENSITIVE = /test-api-key|test-api-secret|private-token|private-signature/
function assertUploadRejected(fx, failure, bookId, label) {
  assertEqual(failure.success, false, label + ' unexpectedly succeeded')
  assertEqual(failure.code, 502, label + ' status code')
  assert(!SENSITIVE.test(failure.error), label + ' exposed credentials, token, or signature in the error')
  assert(!SENSITIVE.test(fx.scenario.state.logs.join('\n')), label + ' exposed credentials, token, or signature in logs')
  assertEqual(fx.sc.getBookOrFail_(bookId).ImageURL, fx.source, label + ' changed ImageURL')
  assertEqual(fx.scenario.state.properties.get('CLOUDINARY_IMAGE_BACKUP_' + bookId) || null, null, label + ' wrote a recovery backup for an unconfirmed upload')
}

test('[cloudinary] upload HTTP errors report a sanitized status and Cloudinary message', () => {
  const fx = cloudinaryUploadScenario('B931')
  fx.scenario.state.cloudinaryUploadResponse = { code: 400, body: { error: { message: 'Invalid image file api_key=test-api-key signature=private-signature token=private-token api_secret=test-api-secret' } } }
  const failure = fx.invoke()
  assertUploadRejected(fx, failure, 'B931', 'HTTP 400 upload')
  assertIncludes(failure.error, 'HTTP 400', 'upload HTTP status missing')
  assertIncludes(failure.error, 'Invalid image file', 'Cloudinary upload error message missing')
  assertIncludes(failure.error, '[redacted]', 'sensitive Cloudinary fields were not redacted')
  assertIncludes(failure.error, 'validJson=true', 'upload JSON validity missing')
  assertIncludes(failure.error, 'secure_url present=false', 'secure_url presence missing')
  assertIncludes(failure.error, 'public_id matched=false', 'public_id match flag missing')
  assert(fx.scenario.state.logs.some((line) => line.includes('Cloudinary upload diagnostic') && line.includes('HTTP 400')), 'upload diagnostic was not logged')
  assertEqual(fx.uploads(), 1, 'exactly one upload attempt expected')
})

test('[cloudinary] successful HTTP responses with a mismatched public_id are rejected', () => {
  const fx = cloudinaryUploadScenario('B932')
  // A bare (unprefixed) or otherwise different public_id is not the asset that
  // was requested under swapshelf/books, so the upload must not be trusted.
  fx.scenario.state.cloudinaryUploadResponse = {
    code: 200,
    body: { public_id: 'book_B932_deadbeefdeadbeef', secure_url: 'https://res.cloudinary.com/vw9o7lft/image/upload/v1/swapshelf/books/book_B932_deadbeefdeadbeef.jpg' },
  }
  const failure = fx.invoke()
  assertUploadRejected(fx, failure, 'B932', 'public_id mismatch upload')
  assertIncludes(failure.error, 'HTTP 200', 'mismatch HTTP status missing')
  assertIncludes(failure.error, 'public_id did not match', 'public_id mismatch reason missing')
  assertIncludes(failure.error, 'expected swapshelf/books/book_B932_', 'expected folder-prefixed public_id missing')
  assertIncludes(failure.error, 'returned book_B932_deadbeefdeadbeef', 'returned public_id missing')
  assertIncludes(failure.error, 'validJson=true', 'mismatch JSON validity missing')
  assertIncludes(failure.error, 'secure_url present=true', 'mismatch secure_url presence missing')
  assertIncludes(failure.error, 'public_id matched=false', 'mismatch flag missing')
})

test('[cloudinary] non-JSON upload responses are rejected with a JSON diagnostic', () => {
  const fx = cloudinaryUploadScenario('B933')
  fx.scenario.state.cloudinaryUploadResponse = { code: 200, body: '<html>Bad Gateway</html>' }
  const failure = fx.invoke()
  assertUploadRejected(fx, failure, 'B933', 'non-JSON upload')
  assertIncludes(failure.error, 'HTTP 200', 'non-JSON HTTP status missing')
  assertIncludes(failure.error, 'response was not valid JSON', 'JSON validity reason missing')
  assertIncludes(failure.error, 'validJson=false', 'JSON validity flag missing')
})

test('[cloudinary] upload responses without secure_url are rejected even with the right public_id', () => {
  const fx = cloudinaryUploadScenario('B934')
  const leaf = 'book_B934_' + crypto.createHash('sha1').update(fx.source).digest('hex').slice(0, 16)
  fx.scenario.state.cloudinaryUploadResponse = { code: 200, body: { public_id: 'swapshelf/books/' + leaf } }
  const failure = fx.invoke()
  assertUploadRejected(fx, failure, 'B934', 'missing secure_url upload')
  assertIncludes(failure.error, 'secure_url', 'secure_url reason missing')
  assertIncludes(failure.error, 'secure_url present=false', 'secure_url flag missing')
  assertIncludes(failure.error, 'public_id matched=true', 'public_id match flag missing')
})

test('[cloudinary] upload transport failures report sanitized status-unavailable diagnostics', () => {
  const fx = cloudinaryUploadScenario('B935')
  fx.scenario.state.cloudinaryUploadException = 'Connection reset api_secret=test-api-secret Authorization: Basic abc123 token=private-token'
  const failure = fx.invoke()
  assertUploadRejected(fx, failure, 'B935', 'transport upload failure')
  assertIncludes(failure.error, 'status unavailable', 'transport status missing')
  assertIncludes(failure.error, '[redacted]', 'transport detail was not redacted')
  assert(fx.scenario.state.logs.some((line) => line.includes('Cloudinary upload diagnostic') && line.includes('status unavailable')), 'transport diagnostic was not logged')
})

test('[cloudinary] a retry reuses the previously uploaded asset by its folder-prefixed public_id', () => {
  const fx = cloudinaryUploadScenario('B936')
  const first = fx.invoke()
  assertEqual(first.success, true, 'first migration failed')
  assertEqual(fx.uploads(), 1, 'first migration did not upload exactly once')
  // Simulate a lost recovery backup: the sheet still points at the source,
  // but Cloudinary already holds the asset under its folder-prefixed ID.
  fx.sc.updateRecord_('BOOKS', fx.sc.getBookOrFail_('B936')._row, { ImageURL: fx.source })
  fx.scenario.state.properties.delete('CLOUDINARY_IMAGE_BACKUP_B936')
  const retry = fx.invoke()
  assertEqual(retry.success, true, 'retry migration failed: ' + (retry.error || ''))
  assertEqual(retry.data.reusedUpload, true, 'retry did not reuse the existing Cloudinary asset')
  assertEqual(fx.uploads(), 1, 'retry uploaded a duplicate')
  assertEqual(fx.sc.getBookOrFail_('B936').ImageURL, retry.data.imageURL, 'retry did not restore the Cloudinary URL')
})

test('[exchange notifications] outcomes reach the correct participants once and persist', () => {
  const scenario = makeSandbox()
  const sc = scenario.context
  sc.initializeSheets()
  const requester = { UserID: 'U901', Name: 'Exchange Requester', Email: 'requester@example.com', Phone: '9876543210', District: 'Kochi', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' }
  const owner = { UserID: 'U902', Name: 'Exchange Owner', Email: 'owner@example.com', Phone: '9876543211', District: 'Kochi', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' }
  sc.appendRecord_('USERS', requester)
  sc.appendRecord_('USERS', owner)
  sc.appendRecord_('BOOKS', { BookID: 'B901', SellerID: requester.UserID, Title: 'Offered Book', Author: 'Author A', ListingType: 'Exchange', Status: 'Available' })
  sc.appendRecord_('BOOKS', { BookID: 'B902', SellerID: owner.UserID, Title: 'Requested Book', Author: 'Author B', ListingType: 'Exchange', Status: 'Available' })

  const cases = [
    { id: 'E901', from: 'PENDING_OWNER_APPROVAL', to: 'PENDING_ADMIN_APPROVAL', expected: 2, type: 'EXCHANGE_ACCEPTED' },
    { id: 'E902', from: 'PENDING_OWNER_APPROVAL', to: 'REJECTED_BY_OWNER', expected: 1, type: 'EXCHANGE_REJECTED_BY_OWNER' },
    { id: 'E903', from: 'PENDING_ADMIN_APPROVAL', to: 'REJECTED_BY_ADMIN', expected: 2, type: 'EXCHANGE_REJECTED_BY_ADMIN' },
    { id: 'E904', from: 'AWAITING_USER_CONFIRMATION', to: 'COMPLETED', expected: 2, type: 'EXCHANGE_COMPLETED' },
    { id: 'E905', from: 'PENDING_OWNER_APPROVAL', to: 'CANCELLED', expected: 2, type: 'EXCHANGE_CANCELLED' },
    { id: 'E906', from: 'BOTH_RECEIVED_AT_CENTRE', to: 'INSPECTION_REJECTED', expected: 2, type: 'EXCHANGE_INSPECTION_REJECTED' },
    { id: 'E907', from: 'DISPUTED', to: 'RETURN_IN_PROGRESS', expected: 2, type: 'EXCHANGE_RETURN_IN_PROGRESS' },
  ]

  cases.forEach((item) => {
    const exchange = {
      ExchangeID: item.id, OfferedBookID: 'B901', OfferedByUserID: requester.UserID,
      WantedBookID: 'B902', WantedFromUserID: owner.UserID,
      Status: item.from, ExchangeStatus: item.from,
    }
    sc.appendRecord_('EXCHANGE', exchange)
    exchange._row = sc.getSheetData('EXCHANGE').find((row) => row.ExchangeID === item.id)._row
    sc.applyExchangeStatus_(exchange, item.to, owner, 'TEST_STATUS', 'Regression test details')

    let userNotices = sc.getSheetData('NOTIFICATIONS').filter((row) => row.ReminderDealID === item.id)
    assertEqual(userNotices.length, item.expected, `${item.type} recipient count`)
    assert(userNotices.every((row) => [requester.UserID, owner.UserID].includes(row.UserID)), `${item.type} used an unrelated UserID`)
    assert(userNotices.every((row) => row.Message.includes('Requested Book') && row.Message.includes('Offered Book')), `${item.type} omitted book details`)
    assert(userNotices.every((row) => row.ReminderType === item.type), `${item.type} was not saved with its event key`)

    sc.applyExchangeStatus_(exchange, item.to, owner, 'TEST_REPEAT', 'Repeated update')
    userNotices = sc.getSheetData('NOTIFICATIONS').filter((row) => row.ReminderDealID === item.id)
    assertEqual(userNotices.length, item.expected, `${item.type} duplicate count`)

    const requesterToken = sc.createToken_(requester)
    const ownerToken = sc.createToken_(owner)
    const requesterInbox = sc.getMyNotifications({ token: requesterToken }).data.notifications.filter((row) => row.ReminderDealID === item.id)
    const ownerInbox = sc.getMyNotifications({ token: ownerToken }).data.notifications.filter((row) => row.ReminderDealID === item.id)
    assertEqual(requesterInbox.length, 1, `${item.type} requester inbox count`)
    assertEqual(ownerInbox.length, item.expected === 2 ? 1 : 0, `${item.type} owner inbox count`)
  })
})

test('migration creates CONNECTIONS and MESSAGES with the required columns', () => {
  assert(!state.spreadsheet.getSheetByName('CONNECTIONS'), 'CONNECTIONS should not exist before migration')
  assert(!state.spreadsheet.getSheetByName('MESSAGES'), 'MESSAGES should not exist before migration')

  context.migrateConnectionDatabase()

  for (const name of ['CONNECTIONS', 'MESSAGES', 'NOTIFICATIONS', 'USER_BLOCKS', 'CONVERSATION_REPORTS', 'CONNECTION_AUDIT']) {
    assert(state.spreadsheet.getSheetByName(name), `${name} sheet was not created`)
  }

  const connectionHeaders = rows('CONNECTIONS').length ? null : null
  const connSheet = state.spreadsheet.getSheetByName('CONNECTIONS')
  const headers = connSheet.getRange(1, 1, 1, connSheet.getLastColumn()).getValues()[0]
  assertEqual(headers.join(','), context.HEADERS.CONNECTIONS.join(','), 'CONNECTIONS headers')

  const msgSheet = state.spreadsheet.getSheetByName('MESSAGES')
  const msgHeaders = msgSheet.getRange(1, 1, 1, msgSheet.getLastColumn()).getValues()[0]
  assertEqual(msgHeaders.join(','), context.HEADERS.MESSAGES.join(','), 'MESSAGES headers')
  for (const column of ['MessageID', 'ConnectionID', 'SenderID', 'ReceiverID', 'Message', 'CreatedAt', 'IsRead']) {
    assert(msgHeaders.indexOf(column) !== -1, `MESSAGES is missing ${column}`)
  }
  assertEqual(connectionHeaders, null, 'no-op')
})

test('migration is idempotent and never duplicates columns', () => {
  const before = {
    connections: state.spreadsheet.getSheetByName('CONNECTIONS').getLastColumn(),
    messages: state.spreadsheet.getSheetByName('MESSAGES').getLastColumn(),
  }
  context.migrateConnectionDatabase()
  context.migrateConnectionDatabase()
  assertEqual(state.spreadsheet.getSheetByName('CONNECTIONS').getLastColumn(), before.connections, 'CONNECTIONS column count')
  assertEqual(state.spreadsheet.getSheetByName('MESSAGES').getLastColumn(), before.messages, 'MESSAGES column count')
})

test('migration appends missing columns to an existing sheet and keeps its data', () => {
  const previous = state.spreadsheet
  state.spreadsheet = new FakeSpreadsheet()
  try {
    seed('USERS', USERS, people)
    seed('BOOKS', BOOKS, listings)
    const legacy = state.spreadsheet.insertSheet('CONNECTIONS')
    legacy.getRange(1, 1, 1, 3).setValues([['ConnectionID', 'RequesterID', 'BookID']])
    legacy.getRange(2, 1, 1, 3).setValues([['CN999', 'U001', 'B001']])

    context.migrateConnectionDatabase()

    const sheet = state.spreadsheet.getSheetByName('CONNECTIONS')
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    for (const required of context.HEADERS.CONNECTIONS) {
      assert(headers.indexOf(required) !== -1, `legacy CONNECTIONS did not get ${required}`)
    }
    assertEqual(headers[0], 'ConnectionID', 'existing first column preserved')
    assertEqual(sheet.getRange(2, 1, 1, 3).getValues()[0].join(','), 'CN999,U001,B001', 'existing row preserved')
  } finally {
    state.spreadsheet = previous
  }
})

test('a legacy MESSAGES sheet using MessageText still reads and writes', () => {
  const previous = state.spreadsheet
  state.spreadsheet = new FakeSpreadsheet()
  try {
    seed('USERS', USERS, people)
    seed('BOOKS', BOOKS, listings)
    seed('CONNECTIONS', context.HEADERS.CONNECTIONS, [{
      ConnectionID: 'CN500', RequesterID: 'U001', OwnerID: 'U002', BookID: 'B001',
      OfferedBookID: '', ConnectionType: 'SALE_ENQUIRY', InitialMessage: '',
      Status: 'ACCEPTED', CreatedAt: '2026-01-05 10:00:00', UpdatedAt: '2026-01-05 10:00:00',
      AcceptedAt: '2026-01-05 10:00:00', RejectedAt: '', ClosedAt: '',
    }])
    // An older deployment stored the text in a column named MessageText.
    seed('MESSAGES', ['MessageID', 'ConnectionID', 'SenderID', 'ReceiverID', 'MessageText', 'CreatedAt', 'IsRead'], [{
      MessageID: 'MSG001', ConnectionID: 'CN500', SenderID: 'U001', ReceiverID: 'U002',
      MessageText: 'Legacy hello', CreatedAt: '2026-01-05 10:01:00', IsRead: 'No',
    }])

    context.migrateConnectionDatabase()

    const sheet = state.spreadsheet.getSheetByName('MESSAGES')
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    assert(headers.indexOf('Message') !== -1, 'Message column was not added to the legacy sheet')
    assert(headers.indexOf('MessageText') !== -1, 'existing MessageText column was removed')

    const data = ok('getMessages', { token: TOKEN.U001, connectionId: 'CN500' })
    assertEqual(data.messages.length, 1, 'legacy message count')
    assertEqual(data.messages[0].Message, 'Legacy hello', 'legacy Message')
    assertEqual(data.messages[0].MessageText, 'Legacy hello', 'legacy MessageText alias')

    const sent = ok('sendMessage', { token: TOKEN.U002, connectionId: 'CN500', message: 'New reply' })
    assertEqual(sent.Message, 'New reply', 'new message on a legacy sheet')
    const stored = rows('MESSAGES').filter((m) => m.MessageID === sent.MessageID)[0]
    assertEqual(stored.Message, 'New reply', 'new row written to the Message column')
  } finally {
    state.spreadsheet = previous
  }
})

test('existing APIs still work', () => {
  const books = ok('getBooks', {})
  assert(Array.isArray(books.books), 'getBooks shape changed')
  assert(books.books.length > 0, 'getBooks returned nothing')
  const one = ok('getBookById', { bookId: 'B001' })
  assertEqual(one.Title, 'Clean Code', 'getBookById')
  const body = api('loginUser', {})
  assertEqual(body.success, false, 'loginUser responds with a validation error')
  assertIncludes(body.error, 'Email is required', 'login validation')
})

test('listing view returns card fields only and book detail keeps its description', () => {
  const original = rows('BOOKS').find((book) => book.BookID === 'B001')
  context.updateRecord_('BOOKS', original._row, { Description: 'Detail description remains available.' })
  const listing = ok('getBooks', { view: 'listing', page: 1, limit: 12 })
  const card = listing.books.find((book) => book.BookID === 'B001')
  assert(card, 'listing projection omitted an available book')
  assertEqual(card.Title, 'Clean Code', 'listing title')
  assertEqual(card.SellerDistrict, 'Kochi', 'seller district')
  assert(!Object.prototype.hasOwnProperty.call(card, 'Description'), 'listing response included the description')
  const diagnostic = ok('getBooks', { view: 'listing', perf: true, page: 1, limit: 12 })
  assert(Number.isFinite(diagnostic.performance.total_ms), 'opt-in backend timing was not returned')
  const detail = ok('getBookById', { bookId: 'B001' })
  assertEqual(detail.Description, 'Detail description remains available.', 'book detail description')
  context.updateRecord_('BOOKS', original._row, { Description: original.Description || '' })

  const current = rows('BOOKS').find((book) => book.BookID === 'B001')
  context.updateRecord_('BOOKS', current._row, { Category: 'Self-help' })
  const categoryMatch = ok('getBooks', { view: 'listing', category: 'Self Help', limit: 12 })
  assert(categoryMatch.books.some((book) => book.BookID === 'B001'), 'listing category normalization changed')
  context.updateRecord_('BOOKS', current._row, { Category: original.Category })
})

test('active exchange cache is invalidated when connection rows change', () => {
  const before = ok('getBooks', { view: 'listing', limit: 12 })
  assert(before.books.some((book) => book.BookID === 'B002'), 'exchange test fixture is not initially browseable')
  context.appendRecord_('CONNECTIONS', {
    ConnectionID: 'PERF_CACHE_TEST', ConnectionType: 'BOOK_EXCHANGE', DealStatus: 'OWNER_CONFIRMED',
    DealBookID: 'B002', OfferedBookID: 'B003', BookID: 'B002',
  })
  const connection = rows('CONNECTIONS').find((row) => row.ConnectionID === 'PERF_CACHE_TEST')
  const duringDeal = ok('getBooks', { view: 'listing', limit: 12 })
  assert(!duringDeal.books.some((book) => ['B002', 'B003'].includes(book.BookID)), 'active exchange reservation was served from stale cache')
  context.deleteRecord_('CONNECTIONS', connection._row)
  const afterDeal = ok('getBooks', { view: 'listing', limit: 12 })
  assert(afterDeal.books.some((book) => book.BookID === 'B002'), 'listing did not return after exchange cache invalidation')
})

test('authenticated marketplace queries hide the current owner before search, filters, and pagination', () => {
  const asOwner = ok('getBooks', { token: TOKEN.U001, limit: 1, page: 1 })
  assertEqual(asOwner.total, 3, 'owner-visible marketplace count should exclude own listing')
  assert(!asOwner.books.some((book) => book.BookID === 'B004'), 'owner listing appeared on marketplace page')
  const ownerSearch = ok('searchBooks', { token: TOKEN.U001, query: 'My Own Shelf Copy' })
  assertEqual(ownerSearch.total, 0, 'owner listing appeared in search results')
  const otherUserSearch = ok('searchBooks', { token: TOKEN.U002, query: 'My Own Shelf Copy' })
  assertEqual(otherUserSearch.total, 1, 'other user cannot see this listing in search')
  const otherUserBrowse = ok('getBooks', { token: TOKEN.U002 })
  assert(otherUserBrowse.books.some((book) => book.BookID === 'B004'), 'another user cannot browse an available listing')
  const ownerCategory = ok('filterBooks', { token: TOKEN.U001, category: 'Fiction' })
  assert(!ownerCategory.books.some((book) => book.BookID === 'B004'), 'filterBooks endpoint bypassed owner exclusion')
  const myListings = ok('getMyBooks', { token: TOKEN.U001 })
  assert(myListings.some((book) => book.BookID === 'B004'), 'marketplace filtering hid the listing from My Listings')
  const anonymousSearch = ok('searchBooks', { query: 'My Own Shelf Copy' })
  assertEqual(anonymousSearch.total, 1, 'anonymous marketplace access changed')
  const ownerAfterSwitch = ok('getBooks', { token: TOKEN.U001 })
  assert(!ownerAfterSwitch.books.some((book) => book.BookID === 'B004'), 'owner listing appeared after switching back to this account')
  denied('getBooks', { token: 'forged.token' }, 401, 'Invalid session')

  const ownListing = rows('BOOKS').find((book) => book.BookID === 'B004')
  context.updateRecord_('BOOKS', ownListing._row, { SellerID: ' U001 ' })
  const whitespaceOwner = ok('getBooks', { token: TOKEN.U001 })
  assert(!whitespaceOwner.books.some((book) => book.BookID === 'B004'), 'whitespace in SellerID bypassed owner exclusion')
  context.updateRecord_('BOOKS', ownListing._row, { SellerID: 'U001' })
})

test('missing sheets are recreated instead of crashing an existing API', () => {
  // initializeSheets used to throw for REPORTS because HEADERS had no entry.
  state.spreadsheet.sheets.delete('REPORTS')
  const data = ok('submitReport', { token: TOKEN.U003, bookId: 'B003', reason: 'Listing looks suspicious' })
  assert(data.ReportID, 'report id missing')
  assert(state.spreadsheet.getSheetByName('REPORTS'), 'REPORTS sheet not recreated')
})

test('unknown actions still return 404 instead of crashing', () => {
  const body = api('doesNotExist', {})
  assertEqual(body.success, false, 'unknown action success flag')
  assertEqual(body.code, 404, 'unknown action code')
})

/* ───────────────────── whatsapp contact workflow ───────────────────── */

// Isolated environment: WhatsApp contacts must not be contaminated by the
// marketplace compatibility fixtures above.
const whatsapp = makeSandbox()
const wa = whatsapp.context
const waState = whatsapp.state
const waSeed = (name, headers, records = []) => {
  const sheet = waState.spreadsheet.insertSheet(name)
  sheet.getRange(1, 1, 1, headers.length).setValues([headers])
  records.forEach((record, index) => sheet.getRange(index + 2, 1, 1, headers.length)
    .setValues([headers.map((header) => (record[header] === undefined ? '' : record[header]))]))
}
const waApi = (action, params = {}) => JSON.parse(wa.doPost({ postData: { contents: JSON.stringify({ action, ...params }) } }).getContent())
const waOk = (action, params = {}) => {
  const response = waApi(action, params)
  if (!response.success) throw new Error(`${action} failed: ${response.error} (code ${response.code})`)
  return response.data
}
const waDenied = (action, params, code, message) => {
  const response = waApi(action, params)
  if (response.success) throw new Error(`${action} unexpectedly succeeded: ${JSON.stringify(response.data)}`)
  if (code) assertEqual(response.code, code, `${action} code`)
  if (message) assertIncludes(response.error, message, `${action} error`)
  return response
}
const waRows = (name) => wa.getSheetData(name)
const waPeople = [
  { UserID: 'U201', Name: 'Interested Reader', Email: 'reader@example.com', Phone: '9876543210', District: 'Kozhikode', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
  { UserID: 'U202', Name: 'Book Owner', Email: 'waowner@example.com', Phone: '+91 98765 43211', District: 'Kochi', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
  { UserID: 'U203', Name: 'Second Reader', Email: 'second@example.com', Phone: '9876543212', District: 'Thrissur', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
  { UserID: 'U204', Name: 'Admin One', Email: 'waadmin@example.com', Phone: '9876543213', District: 'Kochi', Role: 'Admin', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
  { UserID: 'U205', Name: 'No Phone Owner', Email: 'nophone@example.com', Phone: '12345', District: 'Kannur', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
  { UserID: 'U206', Name: 'Same Number Reader', Email: 'samenumber@example.com', Phone: '9876543211', District: 'Kochi', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
]
const waListings = [
  { BookID: 'B201', SellerID: 'U202', Title: 'Clean Code', Author: 'Robert C. Martin', Category: 'Technology', Condition: 'Good', ImageURL: '', ListingType: 'Sell', Price: 450, Status: 'Available', District: 'Kochi', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B202', SellerID: 'U202', Title: 'The Pragmatic Programmer', Author: 'Andrew Hunt', Category: 'Technology', Condition: 'Like New', ImageURL: '', ListingType: 'Exchange', Price: 0, Status: 'Available', District: 'Kochi', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B203', SellerID: 'U202', Title: 'Refactoring', Author: 'Martin Fowler', Category: 'Technology', Condition: 'Good', ImageURL: '', ListingType: 'Sell & Exchange', Price: 600, Status: 'Available', District: 'Kochi', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B204', SellerID: 'U205', Title: 'No Number Book', Author: 'Nobody', Category: 'Fiction', Condition: 'Good', ImageURL: '', ListingType: 'Sell', Price: 100, Status: 'Available', District: 'Kannur', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B205', SellerID: 'U201', Title: 'Reader Book One', Author: 'Reader Author', Category: 'Fiction', Condition: 'Good', ImageURL: 'https://img.test/one.jpg', ListingType: 'Exchange', Price: 0, Status: 'Available', District: 'Kozhikode', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B206', SellerID: 'U201', Title: 'Reader Book Two', Author: 'Reader Author', Category: 'Fiction', Condition: 'Like New', ImageURL: 'https://img.test/two.jpg', ListingType: 'Sell & Exchange', Price: 100, Status: 'Available', District: 'Kozhikode', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B207', SellerID: 'U201', Title: 'Reader Book Three', Author: 'Reader Author', Category: 'Fiction', Condition: 'Fair', ImageURL: 'https://img.test/three.jpg', ListingType: 'Exchange', Price: 0, Status: 'Available', District: 'Kozhikode', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B208', SellerID: 'U205', Title: 'No WhatsApp Exchange', Author: 'Nobody', Category: 'Fiction', Condition: 'Good', ImageURL: '', ListingType: 'Exchange', Price: 0, Status: 'Available', District: 'Kannur', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B209', SellerID: 'U201', Title: 'Reader Book Four', Author: 'Reader Author', Category: 'Fiction', Condition: 'Good', ImageURL: '', ListingType: 'Exchange', Price: 0, Status: 'Available', District: 'Kozhikode', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
  { BookID: 'B210', SellerID: 'U205', Title: 'No Phone Reader Book', Author: 'Nobody', Category: 'Fiction', Condition: 'Good', ImageURL: '', ListingType: 'Exchange', Price: 0, Status: 'Available', District: 'Kannur', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '' },
]
waSeed('USERS', wa.HEADERS.USERS, waPeople)
waSeed('BOOKS', wa.HEADERS.BOOKS, waListings)
wa.migrateConnectionDatabase()
const waTokens = Object.fromEntries(waPeople.map((person) => [person.UserID, wa.createToken_(person)]))
const waClicks = (bookId, type = 'PURCHASE', token = waTokens.U201) => waRows('CONNECTIONS')
  .filter((row) => row.ConnectionType === `WHATSAPP_${type}` && row.BookID === bookId && row.RequesterID === (token === waTokens.U203 ? 'U203' : 'U201'))

test('[marketplace] new listings stay Pending until an admin approves them', () => {
  const book = waOk('addBook', {
    token: waTokens.U202, title: 'Approval Gate', author: 'Gate Author', category: 'Fiction',
    condition: 'Good', listingType: 'Sell', price: 199, imageURL: '',
  })
  assertEqual(book.Status, 'Pending', 'new book is not Pending')
  assert(!waOk('getBooks', { token: waTokens.U201 }).books.some((row) => row.BookID === book.BookID), 'Pending book appeared in Browse')
  assert(waOk('getMyBooks', { token: waTokens.U202 }).some((row) => row.BookID === book.BookID), 'Pending book missing from My Listings')
  waDenied('approveBook', { token: waTokens.U201, bookId: book.BookID }, 403, 'Admin access required')
  waOk('approveBook', { token: waTokens.U204, bookId: book.BookID })
  assert(waOk('getBooks', { token: waTokens.U201 }).books.some((row) => row.BookID === book.BookID), 'approved book is not in Browse')

  const rejected = waOk('addBook', {
    token: waTokens.U202, title: 'Reject Gate', author: 'Gate Author', category: 'Fiction',
    condition: 'Good', listingType: 'Sell', price: 99, imageURL: '',
  })
  waOk('rejectBook', { token: waTokens.U204, bookId: rejected.BookID, reason: 'Not an acceptable listing' })
  assert(!waOk('getBooks', { token: waTokens.U201 }).books.some((row) => row.BookID === rejected.BookID), 'rejected book appeared in Browse')
  waDenied('getBookById', { bookId: rejected.BookID, token: waTokens.U201 }, 404, 'Book not found')
})

test('[notifications] approval and rejection notify only the book owner', () => {
  const approvedBook = waRows('BOOKS').find((row) => row.Title === 'Approval Gate')
  const rejectedBook = waRows('BOOKS').find((row) => row.Title === 'Reject Gate')
  assert(approvedBook && rejectedBook, 'moderation fixtures are missing')

  const approved = waRows('NOTIFICATIONS').find((row) => row.ReminderType === 'BOOK_APPROVAL' && row.BookID === approvedBook.BookID)
  assert(approved, 'approval notification was not created')
  assertEqual(approved.UserID, 'U202', 'approval notification owner')
  assertEqual(approved.Title, 'Your book has been approved!', 'approval notification title')
  assertEqual(approved.Message, "Your book 'Approval Gate' has been approved by the admin and is now available in Browse Books.", 'approval notification message')
  assertEqual(approved.Type, 'SUCCESS', 'approval notification type')
  assertEqual(approved.BookTitle, 'Approval Gate', 'approval notification book title')
  assertEqual(approved.IsRead, 'No', 'approval notification read state')

  const rejected = waRows('NOTIFICATIONS').find((row) => row.ReminderType === 'BOOK_REJECTION' && row.BookID === rejectedBook.BookID)
  assert(rejected, 'rejection notification was not created')
  assertEqual(rejected.UserID, 'U202', 'rejection notification owner')
  assertEqual(rejected.Title, 'Your book was not approved', 'rejection notification title')
  assertEqual(rejected.Message, "Your book 'Reject Gate' was rejected by the admin. Please check your listing details.", 'rejection notification message')
  assertEqual(rejected.Type, 'WARNING', 'rejection notification type')

  // Other users must not receive the owner's moderation notifications.
  assert(!waRows('NOTIFICATIONS').some((row) => row.UserID !== 'U202' && ['BOOK_APPROVAL', 'BOOK_REJECTION'].includes(row.ReminderType)), 'moderation notification leaked to another user')

  const ownerFeed = waOk('getMyNotifications', { token: waTokens.U202 })
  const approvedCard = ownerFeed.notifications.find((row) => row.BookID === approvedBook.BookID && row.ReminderType === 'BOOK_APPROVAL')
  assert(approvedCard, 'approval notification is not returned by getMyNotifications')
  assertEqual(approvedCard.BookTitle, 'Approval Gate', 'approval payload book title')
  assertEqual(approvedCard.BookStatus, 'Available', 'approval payload book status')
  const rejectedCard = ownerFeed.notifications.find((row) => row.BookID === rejectedBook.BookID && row.ReminderType === 'BOOK_REJECTION')
  assert(rejectedCard, 'rejection notification is not returned by getMyNotifications')
  assertEqual(rejectedCard.BookStatus, 'Rejected', 'rejection payload book status')

  // The feed only contains the two supported categories.
  assert(ownerFeed.notifications.every((row) => ['BOOK_APPROVAL', 'BOOK_REJECTION', 'WHATSAPP_FOLLOWUP'].includes(row.ReminderType)), 'unrelated notification leaked into the feed')

  const readerFeed = waOk('getMyNotifications', { token: waTokens.U201 })
  assert(!readerFeed.notifications.some((row) => ['BOOK_APPROVAL', 'BOOK_REJECTION'].includes(row.ReminderType)), 'moderation notification leaked into the reader feed')
})

test('[whatsapp] phone numbers normalize to international wa.me digits', () => {
  assertEqual(wa.normalizeWhatsAppNumber_('9876543210'), '919876543210', 'plain Indian mobile')
  assertEqual(wa.normalizeWhatsAppNumber_('+91 98765 43210'), '919876543210', 'formatted Indian mobile')
  assertEqual(wa.normalizeWhatsAppNumber_('0091-9876543210'), '919876543210', '00-prefixed Indian mobile')
  assertEqual(wa.normalizeWhatsAppNumber_('+1 (415) 555-2671'), '14155552671', 'international number kept')
  assertEqual(wa.normalizeWhatsAppNumber_('12345'), '', 'short invalid number rejected')
  assertEqual(wa.normalizeWhatsAppNumber_(''), '', 'empty number rejected')
})

test('[whatsapp] connection requires login and always uses the owner number', () => {
  waDenied('recordWhatsAppConnection', { bookId: 'B201', connectionType: 'PURCHASE' }, 401, 'Authentication required')
  waDenied('recordWhatsAppConnection', { token: waTokens.U202, bookId: 'B201', connectionType: 'PURCHASE' }, 400, 'own listing')
  waDenied('recordWhatsAppConnection', { token: waTokens.U206, bookId: 'B201', connectionType: 'PURCHASE' }, 400, 'own WhatsApp number')
  waDenied('recordWhatsAppConnection', { token: waTokens.U201, bookId: 'B201', connectionType: 'EXCHANGE' }, 400, 'not listed for exchange')
  waDenied('recordWhatsAppConnection', { token: waTokens.U201, bookId: 'B204', connectionType: 'PURCHASE' }, 409, 'valid WhatsApp number')

  const data = waOk('recordWhatsAppConnection', { token: waTokens.U201, bookId: 'B201', connectionType: 'PURCHASE' })
  const text = "Hello! I found your book 'Clean Code' on SwapShelf. I am interested in buying it. Is it still available?"
  assertEqual(data.WhatsAppURL, `https://wa.me/919876543211?text=${encodeURIComponent(text)}`, 'wa.me link')
  assertEqual(data.IsDuplicate, false, 'first click is not a duplicate')
  assertEqual(waRows('BOOKS').find((row) => row.BookID === 'B201').Status, 'Available', 'WhatsApp click changed the book status')
  const record = waRows('CONNECTIONS').find((row) => row.ConnectionID === data.ConnectionID)
  assert(record, 'connection row was not written')
  assertEqual(record.OwnerID, 'U202', 'owner id')
  assertEqual(record.BookTitle, 'Clean Code', 'book title snapshot')
  assertEqual(record.InterestedUserID, 'U201', 'interested user id')
  assertEqual(record.DealOutcome || '', '', 'click must not record a completed deal')
  const followUp = waRows('NOTIFICATIONS').find((row) => row.ReminderType === 'WHATSAPP_FOLLOWUP' && row.ConnectionID === data.ConnectionID)
  assert(followUp, 'owner follow-up notification was not created')
  assertEqual(followUp.Message, "Someone has contacted you about your book 'Clean Code' through WhatsApp. Was the deal completed?", 'follow-up wording')
})

test('[whatsapp] repeated clicks do not duplicate the contact or the follow-up', () => {
  const first = waRows('CONNECTIONS').filter((row) => row.ConnectionType === 'WHATSAPP_PURCHASE' && row.BookID === 'B201')
  assertEqual(first.length, 1, 'unexpected initial row count')
  const again = waOk('recordWhatsAppConnection', { token: waTokens.U201, bookId: 'B201', connectionType: 'PURCHASE' })
  assertEqual(again.IsDuplicate, true, 'repeat click was not recognised')
  assertEqual(again.ConnectionID, first[0].ConnectionID, 'repeat click created a new connection')
  assertEqual(waRows('CONNECTIONS').filter((row) => row.ConnectionType === 'WHATSAPP_PURCHASE' && row.BookID === 'B201').length, 1, 'duplicate connection row')
  assertEqual(waRows('NOTIFICATIONS').filter((row) => row.ReminderType === 'WHATSAPP_FOLLOWUP' && row.ConnectionID === first[0].ConnectionID).length, 1, 'duplicate owner follow-up')
  const followUps = waOk('getOwnerContactFollowUps', { token: waTokens.U202 })
  assertEqual(followUps.length, 1, 'owner follow-up missing')
  assertEqual(followUps[0].BookTitle, 'Clean Code', 'follow-up book title')

  const ownerNotifications = waOk('getMyNotifications', { token: waTokens.U202 }).notifications
  const followUpCard = ownerNotifications.find((row) => row.ConnectionID === first[0].ConnectionID)
  assert(followUpCard, 'follow-up notification is not returned by getMyNotifications')
  assertEqual(followUpCard.BookID, 'B201', 'notification book id')
  assertEqual(followUpCard.BookTitle, 'Clean Code', 'notification book title')
  assertEqual(followUpCard.ConnectionStatus, 'CONTACTED', 'notification connection status')
})

test('[whatsapp exchange] 1-3 available user books persist and owner alone selects one', () => {
  waDenied('submitWhatsAppExchangeOffer', { bookId: 'B202', offeredBookIds: ['B205'] }, 401, 'Authentication required')
  waDenied('submitWhatsAppExchangeOffer', { token: waTokens.U202, bookId: 'B202', offeredBookIds: ['B205'] }, 400, 'own book')
  waDenied('submitWhatsAppExchangeOffer', { token: waTokens.U201, bookId: 'B202', offeredBookIds: [] }, 400, 'between 1 and 3')
  waDenied('submitWhatsAppExchangeOffer', { token: waTokens.U201, bookId: 'B202', offeredBookIds: ['B205', 'B206', 'B207', 'B205'] }, 400, 'between 1 and 3')
  waDenied('submitWhatsAppExchangeOffer', { token: waTokens.U201, bookId: 'B202', offeredBookIds: ['B201'] }, 403, 'belong to you')

  const offer = waOk('submitWhatsAppExchangeOffer', { token: waTokens.U201, bookId: 'B202', offeredBookIds: ['B205', 'B206', 'B207'] })
  const row = waRows('CONNECTIONS').find((item) => item.ConnectionID === offer.ConnectionID)
  assert(row, 'exchange connection row missing')
  assertEqual(row.BookID, 'B202', 'requested book id')
  assertEqual(row.RequesterID, 'U201', 'requesting user id')
  assertEqual(row.OwnerID, 'U202', 'owner id')
  assertEqual(JSON.parse(row.OfferedBookIDs).length, 3, 'offered book IDs')
  const exchangeMessage = "Hello! I found your book 'The Pragmatic Programmer' on SwapShelf. I would like to exchange it with one of the following books:\n\n1. Reader Book One\n2. Reader Book Two\n3. Reader Book Three\n\nPlease let me know which book you are interested in. Looking forward to discussing the exchange!"
  assertEqual(offer.WhatsAppURL, `https://wa.me/919876543211?text=${encodeURIComponent(exchangeMessage)}`, 'exchange submit uses the requested owner phone and full offer message')
  assertEqual(waRows('BOOKS').find((book) => book.BookID === 'B202').Status, 'Available', 'request book was reserved')
  assert(waRows('NOTIFICATIONS').some((item) => item.ConnectionID === offer.ConnectionID && item.UserID === 'U202' && item.ReminderType === 'WHATSAPP_EXCHANGE_OFFER'), 'owner notification missing')
  assert(waRows('NOTIFICATIONS').some((item) => item.ConnectionID === offer.ConnectionID && item.UserID === 'U204' && item.Title === 'New WhatsApp exchange offer'), 'admin notification missing')
  waDenied('selectWhatsAppExchangeBook', { token: waTokens.U203, connectionId: offer.ConnectionID, offeredBookId: 'B205' }, 403, 'Only the requested book owner')
  waDenied('selectWhatsAppExchangeBook', { token: waTokens.U202, connectionId: offer.ConnectionID, offeredBookId: 'B201' }, 403, 'not included')

  const selection = waOk('selectWhatsAppExchangeBook', { token: waTokens.U202, connectionId: offer.ConnectionID, offeredBookId: 'B206' })
  const expected = "Hello! I received your exchange offer for 'The Pragmatic Programmer' on SwapShelf. I am interested in your book 'Reader Book Two'. Let's discuss the exchange."
  assertEqual(selection.WhatsAppURL, `https://wa.me/919876543210?text=${encodeURIComponent(expected)}`, 'requester wa.me link/message')
  waDenied('selectWhatsAppExchangeBook', { token: waTokens.U202, connectionId: offer.ConnectionID, offeredBookId: 'B207' }, 409, 'already selected')
  waDenied('submitWhatsAppExchangeOffer', { token: waTokens.U201, bookId: 'B202', offeredBookIds: ['B205'] }, 409, 'already have a pending')
  assertEqual(waRows('BOOKS').find((book) => book.BookID === 'B206').Status, 'Available', 'selected offered book was changed')
  const history = waOk('getMyConnectionHistory', { token: waTokens.U202 })
  const saved = history.find((item) => item.ConnectionID === offer.ConnectionID)
  assertEqual(saved.ConnectionType, 'EXCHANGE', 'connection type label')
  assertEqual(saved.OfferedBooks.length, 3, 'history offered book details')
  assertEqual(saved.SelectedOfferedBookID, 'B206', 'selected book history')
  const completed = waOk('confirmWhatsAppDeal', { token: waTokens.U202, connectionId: offer.ConnectionID, decision: 'EXCHANGED' })
  assertEqual(completed.OfferedBookStatus, 'Exchanged', 'selected offered book completion status')
  assertEqual(waRows('BOOKS').find((book) => book.BookID === 'B202').Status, 'Exchanged', 'requested book completion status')
  assertEqual(waRows('BOOKS').find((book) => book.BookID === 'B206').Status, 'Exchanged', 'offered book completion status')
  wa.updateRecord_('BOOKS', waRows('BOOKS').find((book) => book.BookID === 'B202')._row, { Status: 'Available', CompletedDate: '' })
  wa.updateRecord_('BOOKS', waRows('BOOKS').find((book) => book.BookID === 'B206')._row, { Status: 'Available', CompletedDate: '' })
})

test('[whatsapp exchange] unavailable offered and requested books are rejected', () => {
  const offer = waOk('submitWhatsAppExchangeOffer', { token: waTokens.U201, bookId: 'B203', offeredBookIds: ['B205', 'B206'] })
  const twoBookMessage = "Hello! I found your book 'Refactoring' on SwapShelf. I would like to exchange it with one of the following books:\n\n1. Reader Book One\n2. Reader Book Two\n\nPlease let me know which book you are interested in. Looking forward to discussing the exchange!"
  assertEqual(offer.WhatsAppURL, `https://wa.me/919876543211?text=${encodeURIComponent(twoBookMessage)}`, 'two-book offer message excludes unselected books')
  assertEqual(waRows('CONNECTIONS').filter((item) => item.ConnectionID === offer.ConnectionID).length, 1, 'unavailable fixture connection ID')
  assertEqual(waRows('CONNECTIONS').find((item) => item.ConnectionID === offer.ConnectionID).BookID, 'B203', 'unavailable fixture requested book')
  assertEqual(JSON.parse(waRows('CONNECTIONS').find((item) => item.ConnectionID === offer.ConnectionID).OfferedBookIDs)[0], 'B205', 'unavailable fixture offer id')
  const offered = waRows('BOOKS').find((book) => book.BookID === 'B207')
  wa.updateRecord_('BOOKS', offered._row, { Status: 'Sold' })
  waDenied('submitWhatsAppExchangeOffer', { token: waTokens.U201, bookId: 'B203', offeredBookIds: ['B207'] }, 409, 'no longer available')
  const selected = waRows('BOOKS').find((book) => book.BookID === 'B205')
  wa.updateRecord_('BOOKS', selected._row, { Status: 'Sold' })
  assertEqual(waRows('BOOKS').find((book) => book.BookID === 'B205').Status, 'Sold', 'fixture offered book availability')
  waDenied('selectWhatsAppExchangeBook', { token: waTokens.U202, connectionId: offer.ConnectionID, offeredBookId: 'B205' }, 409, 'no longer available')
  waDenied('submitWhatsAppExchangeOffer', { token: waTokens.U201, bookId: 'B208', offeredBookIds: ['B207'] }, 409, 'no longer available')
  const missingOwnerNumberCount = waRows('CONNECTIONS').length
  waDenied('submitWhatsAppExchangeOffer', { token: waTokens.U201, bookId: 'B208', offeredBookIds: ['B209'] }, 409, 'valid WhatsApp number')
  assertEqual(waRows('CONNECTIONS').length, missingOwnerNumberCount, 'invalid owner number recorded an offer')
  const noPhoneOffer = waOk('submitWhatsAppExchangeOffer', { token: waTokens.U205, bookId: 'B202', offeredBookIds: ['B210'] })
  waDenied('selectWhatsAppExchangeBook', { token: waTokens.U202, connectionId: noPhoneOffer.ConnectionID, offeredBookId: 'B210' }, 409, 'valid WhatsApp number')
  const requested = waRows('BOOKS').find((book) => book.BookID === 'B203')
  wa.updateRecord_('BOOKS', requested._row, { Status: 'Sold' })
  waDenied('submitWhatsAppExchangeOffer', { token: waTokens.U201, bookId: 'B203', offeredBookIds: ['B205'] }, 409, 'not available')
  wa.updateRecord_('BOOKS', requested._row, { Status: 'Available' })
  waOk('confirmWhatsAppDeal', { token: waTokens.U202, connectionId: offer.ConnectionID, decision: 'NOT_COMPLETED' })
  waOk('confirmWhatsAppDeal', { token: waTokens.U202, connectionId: noPhoneOffer.ConnectionID, decision: 'NOT_COMPLETED' })
  ;['B203', 'B205', 'B207'].forEach((id) => {
    const book = waRows('BOOKS').find((item) => item.BookID === id)
    wa.updateRecord_('BOOKS', book._row, { Status: 'Available', CompletedDate: '' })
  })
})

test('[whatsapp] only the owner or an admin can confirm the deal', () => {
  const connectionId = waClicks('B201')[0].ConnectionID
  waDenied('confirmWhatsAppDeal', { token: waTokens.U203, connectionId, decision: 'SOLD' }, 403, 'Only the book owner')
  waDenied('confirmWhatsAppDeal', { token: waTokens.U202, connectionId, decision: 'MAYBE' }, 400, 'Deal outcome')

  const result = waOk('confirmWhatsAppDeal', { token: waTokens.U202, connectionId, decision: 'SOLD' })
  assertEqual(result.BookStatus, 'Sold', 'owner confirmation did not mark the book Sold')
  assertEqual(waRows('BOOKS').find((row) => row.BookID === 'B201').Status, 'Sold', 'book row status')
  assertEqual(waRows('CONNECTIONS').find((row) => row.ConnectionID === connectionId).Status, 'SOLD', 'connection status')
  assert(!waOk('getBooks', { token: waTokens.U201 }).books.some((row) => row.BookID === 'B201'), 'sold book still in Browse')
  assert(waOk('getMyBooks', { token: waTokens.U202 }).some((row) => row.BookID === 'B201'), 'sold book missing from My Listings')
  assert(waRows('NOTIFICATIONS').some((row) => row.UserID === 'U201' && row.Title === 'Book deal update'), 'interested user was not notified')
  assertEqual(waRows('NOTIFICATIONS').filter((row) => row.ReminderType === 'WHATSAPP_FOLLOWUP' && row.ConnectionID === connectionId && row.IsRead === 'Yes').length, 1, 'follow-up was not marked read')
  const ownerCard = waOk('getMyNotifications', { token: waTokens.U202 }).notifications.find((row) => row.ConnectionID === connectionId)
  assert(ownerCard, 'sold follow-up disappeared from notifications')
  assertEqual(ownerCard.ConnectionStatus, 'SOLD', 'sold status missing from the notification payload')
})

test('[whatsapp] a deal that did not complete keeps the book available', () => {
  const connection = waOk('recordWhatsAppConnection', { token: waTokens.U203, bookId: 'B202', connectionType: 'EXCHANGE' })
  const result = waOk('confirmWhatsAppDeal', { token: waTokens.U202, connectionId: connection.ConnectionID, decision: 'NOT_COMPLETED' })
  assertEqual(result.BookStatus, 'Available', 'not completed changed the book status')
  assertEqual(waRows('BOOKS').find((row) => row.BookID === 'B202').Status, 'Available', 'book row changed')
  assert(waOk('getBooks', { token: waTokens.U203 }).books.some((row) => row.BookID === 'B202'), 'book disappeared from Browse')
  assertEqual(waOk('getOwnerContactFollowUps', { token: waTokens.U202 }).length, 0, 'resolved follow-up still pending')

  // A later click starts a fresh record because the previous outcome was resolved.
  const retry = waOk('recordWhatsAppConnection', { token: waTokens.U203, bookId: 'B202', connectionType: 'EXCHANGE' })
  assertEqual(retry.IsDuplicate, false, 'resolved contact blocked a new contact')
  assertEqual(waRows('CONNECTIONS').filter((row) => row.ConnectionType === 'WHATSAPP_EXCHANGE' && row.BookID === 'B202' && row.RequesterID === 'U203').length, 2, 'new contact was not recorded')
})

test('[whatsapp] an administrator can confirm a deal and read the connection log', () => {
  const connection = waOk('recordWhatsAppConnection', { token: waTokens.U201, bookId: 'B203', connectionType: 'PURCHASE' })
  const result = waOk('confirmWhatsAppDeal', { token: waTokens.U204, connectionId: connection.ConnectionID, decision: 'SOLD' })
  assertEqual(result.BookStatus, 'Sold', 'admin confirmation did not update the book')
  assert(waRows('NOTIFICATIONS').some((row) => row.UserID === 'U202' && row.Title === 'Book deal update'), 'owner was not notified of the admin update')

  const log = waOk('getAdminConnections', { token: waTokens.U204 })
  assert(log.some((row) => row.ConnectionID === connection.ConnectionID), 'admin connection log is missing the contact')
  assertEqual(log[0].InterestedUserName, waPeople.find((person) => person.UserID === log[0].InterestedUserID).Name, 'admin log user name')
  waDenied('getAdminConnections', { token: waTokens.U201 }, 403, 'Admin access required')
  const mine = waOk('getMyConnectionHistory', { token: waTokens.U201 })
  assert(mine.some((row) => row.ConnectionID === connection.ConnectionID), 'reader history is missing the contact')
  assert(mine.every((row) => row.MyRole === 'OWNER' || row.MyRole === 'INTERESTED'), 'history role missing')
  const ownerHistory = waOk('getMyConnectionHistory', { token: waTokens.U202 })
  assert(ownerHistory.some((row) => row.ConnectionID === connection.ConnectionID && row.MyRole === 'OWNER'), 'owner history is missing the incoming contact')
  assert(ownerHistory.every((row) => String(row.OwnerID) === 'U202' || String(row.InterestedUserID) === 'U202'), 'owner history contains an unrelated contact')
})

test('[whatsapp] a live deployment adds missing sheet columns before writing', () => {
  const schema = makeSandbox()
  const sc = schema.context
  const scState = schema.state
  scState.spreadsheet.insertSheet('USERS').getRange(1, 1, 1, sc.HEADERS.USERS.length).setValues([sc.HEADERS.USERS])
  scState.spreadsheet.getSheetByName('USERS').getRange(2, 1, 1, sc.HEADERS.USERS.length).setValues([
    sc.HEADERS.USERS.map((header) => ({
      UserID: 'U301', Name: 'Schema Reader', Email: 'schema@example.com', Phone: '9876543210',
      District: 'Kozhikode', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's',
    }[header] || '')),
  ])
  scState.spreadsheet.getSheetByName('USERS').getRange(3, 1, 1, sc.HEADERS.USERS.length).setValues([
    sc.HEADERS.USERS.map((header) => ({
      UserID: 'U302', Name: 'Schema Owner', Email: 'schemaowner@example.com', Phone: '9876543211',
      District: 'Kochi', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's',
    }[header] || '')),
  ])
  scState.spreadsheet.insertSheet('BOOKS').getRange(1, 1, 1, sc.HEADERS.BOOKS.length).setValues([sc.HEADERS.BOOKS])
  scState.spreadsheet.getSheetByName('BOOKS').getRange(2, 1, 1, sc.HEADERS.BOOKS.length).setValues([
    sc.HEADERS.BOOKS.map((header) => ({
      BookID: 'B301', SellerID: 'U302', Title: 'Old Header Book', Author: 'Schema Author',
      Category: 'Fiction', Condition: 'Good', ImageURL: '', ListingType: 'Sell', Price: 100,
      Status: 'Available', District: 'Kochi', AddedDate: '2026-01-02', ReservedExchangeID: '', RejectionReason: '',
    }[header] || '')),
  ])

  // Simulate a pre-WhatsApp CONNECTIONS sheet without BookTitle and no
  // NOTIFICATIONS sheet at all.
  const legacyHeaders = ['ConnectionID', 'RequesterID', 'OwnerID', 'BookID', 'ConnectionType', 'Status', 'CreatedAt']
  const connSheet = scState.spreadsheet.insertSheet('CONNECTIONS')
  connSheet.getRange(1, 1, 1, legacyHeaders.length).setValues([legacyHeaders])
  connSheet.getRange(2, 1, 1, legacyHeaders.length).setValues([['CN999', 'U302', 'U301', 'B999', 'SALE_ENQUIRY', 'CLOSED', '2026-01-01 00:00:00']])

  const token = sc.createToken_(sc.getSheetData('USERS').find((user) => user.UserID === 'U301'))
  const result = sc.doPost({ postData: { contents: JSON.stringify({ action: 'recordWhatsAppConnection', token, bookId: 'B301', connectionType: 'PURCHASE' }) } })
  const body = JSON.parse(result.getContent())
  assertEqual(body.success, true, 'schema guard blocked the WhatsApp click')

  const headers = connSheet.getRange(1, 1, 1, connSheet.getLastColumn()).getValues()[0].map(String)
  assert(headers.includes('BookTitle'), 'BookTitle column was not added to CONNECTIONS')
  const records = sc.getSheetData('CONNECTIONS')
  assert(records.some((row) => row.ConnectionID === 'CN999'), 'existing connection row was lost')
  assertEqual(records.find((row) => row.ConnectionID === body.data.ConnectionID).BookTitle, 'Old Header Book', 'book title snapshot')
  assert(sc.getSheetData('NOTIFICATIONS').some((row) => row.ReminderType === 'WHATSAPP_FOLLOWUP'), 'owner follow-up was not created')
})

test('[whatsapp] admin dashboard counts WhatsApp contacts separately from legacy rows', () => {
  const stats = waOk('getDashboardStats', { token: waTokens.U204 })
  assertEqual(stats.whatsapp.total, 7, 'WhatsApp contact total')
  assertEqual(stats.whatsapp.pendingFollowUps, 1, 'pending WhatsApp follow-up count')
  assertEqual(stats.whatsapp.byStatus.SOLD, 2, 'sold WhatsApp count')
  assert(stats.connections.total >= stats.whatsapp.total, 'legacy connection total was lost')
})

console.log('')
if (failures.length) {
  console.log(`${passed}/${passed + failures.length} checks passed, ${failures.length} failed:`)
  failures.forEach((failure) => console.log(`  - ${failure.name}: ${failure.message}`))
  process.exitCode = 1
} else {
  console.log(`${passed}/${passed} checks passed`)
}
