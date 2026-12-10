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
  : ['backend/Exchange.gs', 'backend/Connections.gs', 'backend/Code.gs']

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
  }

  const sandbox = {
    console: { log() {}, error() {}, warn() {} },
    Logger: { log() {} },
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
    UrlFetchApp: {},
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      formatDate,
      getUuid: () => crypto.randomUUID(),
      base64EncodeWebSafe: (data) => toBytes(data).toString('base64url'),
      base64DecodeWebSafe: (text) => [...Buffer.from(pad(String(text)), 'base64url')],
      computeHmacSha256Signature: (data, key) =>
        [...crypto.createHmac('sha256', toBytes(key)).update(toBytes(data)).digest()],
      computeDigest: (_alg, data) =>
        [...crypto.createHash('sha256').update(toBytes(data)).digest()],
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
  assertEqual(context.CONFIG.VERSION, '3.3.0', 'VERSION constant')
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

/* ───────────────────────── 2. BUY / EXCHANGE flow ───────────────────────── */
let buyConversationId = null
let intentConversationId = null

test('BUY button creates an accepted conversation and returns ConversationID', () => {
  const data = ok('startBookConversation', {
    token: TOKEN.U001, bookId: 'B001', ownerId: 'U002', connectionType: 'SALE_ENQUIRY',
  })
  buyConversationId = data.ConnectionID
  assert(buyConversationId, 'no ConnectionID returned')
  assertEqual(data.ConversationID, buyConversationId, 'ConversationID alias')
  assertEqual(data.IsNew, true, 'IsNew')
  assertEqual(data.Status, 'ACCEPTED', 'Status')
  assertEqual(data.ConnectionType, 'SALE_ENQUIRY', 'ConnectionType')
  assertEqual(data.ConnectionIntent, 'BUY', 'ConnectionIntent')
  assertEqual(data.RequesterID, 'U001', 'RequesterID')
  assertEqual(data.OwnerID, 'U002', 'OwnerID')
  assertEqual(data.BookID, 'B001', 'BookID')
  assertEqual(data.BookTitle, 'Clean Code', 'BookTitle')

  const stored = rows('CONNECTIONS')
  assertEqual(stored.length, 1, 'stored conversation count')
  assertEqual(stored[0].Status, 'ACCEPTED', 'stored status')
  assertEqual(stored[0].RequesterID, 'U001', 'stored requester')
  assertEqual(stored[0].OwnerID, 'U002', 'stored owner')

  const notes = rows('NOTIFICATIONS').filter((n) => n.UserID === 'U002')
  assertEqual(notes.length, 1, 'owner notification count')
  assertEqual(notes[0].Title, 'New buying enquiry', 'notification title')
  assert(rows('CONNECTION_AUDIT').some((a) => a.Action === 'CONVERSATION_STARTED'), 'audit entry missing')
})

test('BUY accepts the short BUY intent name too', () => {
  const data = ok('startBookConversation', { token: TOKEN.U001, bookId: 'B003', connectionType: 'BUY' })
  assertEqual(data.ConnectionType, 'SALE_ENQUIRY', 'BUY maps to SALE_ENQUIRY')
  assertEqual(data.BookID, 'B003', 'book id')
  intentConversationId = data.ConnectionID
})

test('EXCHANGE reuses the same conversation and updates the intent', () => {
  const data = ok('startBookConversation', {
    token: TOKEN.U001, bookId: 'B003', ownerId: 'U002', connectionType: 'BOOK_EXCHANGE',
  })
  assertEqual(data.IsNew, false, 'IsNew')
  assertEqual(data.ConnectionID, intentConversationId, 'conversation id must not change')
  assertEqual(data.ConnectionType, 'BOOK_EXCHANGE', 'ConnectionType')
  assertEqual(data.ConnectionIntent, 'EXCHANGE', 'ConnectionIntent')
  assertEqual(rows('CONNECTIONS').filter((c) => c.BookID === 'B003').length, 1, 'duplicate conversation created')
  assert(rows('CONNECTION_AUDIT').some((a) => a.Action === 'CONVERSATION_INTENT_UPDATED'), 'intent update not audited')
})

test('EXCHANGE is rejected on a sell-only listing (B001)', () => {
  denied('startBookConversation', { token: TOKEN.U001, bookId: 'B001', connectionType: 'EXCHANGE' }, 400, 'not listed for exchange')
})

test('EXCHANGE on an exchange-only listing is allowed', () => {
  const data = ok('startBookConversation', { token: TOKEN.U001, bookId: 'B002', connectionType: 'BOOK_EXCHANGE' })
  assertEqual(data.IsNew, true, 'new exchange conversation')
  assertEqual(data.ConnectionType, 'BOOK_EXCHANGE', 'type')
})

test('a different requester gets their own conversation for the same book', () => {
  const data = ok('startBookConversation', { token: TOKEN.U003, bookId: 'B001', connectionType: 'BUY' })
  assertEqual(data.IsNew, true, 'second requester should create a new thread')
  assert(data.ConnectionID !== buyConversationId, 'conversation id must differ per requester')
  assertEqual(rows('CONNECTIONS').filter((c) => c.BookID === 'B001').length, 2, 'threads per book')
  assertEqual(data.RequesterID, 'U003', 'requester')
})

test('repeated clicks never create duplicates (5 calls, 1 row)', () => {
  ok('startBookConversation', { token: TOKEN.U003, bookId: 'B003', connectionType: 'BUY' })
  const before = rows('CONNECTIONS').length
  for (let i = 0; i < 5; i++) {
    ok('startBookConversation', { token: TOKEN.U003, bookId: 'B003', connectionType: i % 2 ? 'EXCHANGE' : 'BUY' })
  }
  assertEqual(rows('CONNECTIONS').length, before, 'duplicate rows created')
  assertEqual(rows('CONNECTIONS').filter((c) => c.RequesterID === 'U003' && c.BookID === 'B003').length, 1, 'thread count for U003/B003')
})

test('a closed conversation is reopened instead of duplicated', () => {
  const thread = rows('CONNECTIONS').filter((c) => c.RequesterID === 'U003' && c.BookID === 'B001')[0]
  ok('closeConnection', { token: TOKEN.U002, connectionId: thread.ConnectionID })
  assertEqual(rows('CONNECTIONS').filter((c) => c.ConnectionID === thread.ConnectionID)[0].Status, 'CLOSED', 'closed status')

  const reopened = ok('startBookConversation', { token: TOKEN.U003, bookId: 'B001', connectionType: 'BUY' })
  assertEqual(reopened.IsNew, false, 'reopen must reuse the thread')
  assertEqual(reopened.ConnectionID, thread.ConnectionID, 'reopen must keep the id')
  assertEqual(rows('CONNECTIONS').filter((c) => c.BookID === 'B001').length, 2, 'reopen created a duplicate')
  assertEqual(rows('CONNECTIONS').filter((c) => c.ConnectionID === thread.ConnectionID)[0].Status, 'ACCEPTED', 'reopen status')
})

/* ───────────────────────── 3. validation & security ───────────────────────── */

test('unauthenticated calls are rejected', () => {
  denied('startBookConversation', { bookId: 'B001', connectionType: 'BUY' }, 401, 'Authentication required')
  denied('sendMessage', { connectionId: buyConversationId, message: 'hi' }, 401, 'Authentication required')
  denied('getMessages', { connectionId: buyConversationId }, 401, 'Authentication required')
  denied('getMyConversations', {}, 401, 'Authentication required')
})

test('a forged token is rejected', () => {
  denied('startBookConversation', { token: 'abc.def', bookId: 'B001', connectionType: 'BUY' }, 401)
})

test('you cannot start a conversation on your own listing', () => {
  denied('startBookConversation', { token: TOKEN.U001, bookId: 'B004', connectionType: 'BUY' }, 400, 'own listing')
})

test('a tampered owner ID is rejected', () => {
  denied('startBookConversation', {
    token: TOKEN.U003, bookId: 'B001', ownerId: 'U003', connectionType: 'BUY',
  }, 403, 'owner does not match')
})

test('a tampered user ID is rejected', () => {
  denied('startBookConversation', {
    token: TOKEN.U003, bookId: 'B003', connectionType: 'BUY', requesterId: 'U001',
  }, 403, 'authenticated user')
})

test('unknown books are rejected', () => {
  denied('startBookConversation', { token: TOKEN.U001, bookId: 'B999', connectionType: 'BUY' }, 404, 'Book not found')
})

test('sold books cannot open a new conversation', () => {
  denied('startBookConversation', { token: TOKEN.U001, bookId: 'B005', connectionType: 'BUY' }, 409, 'not available')
})

test('BUY is rejected on an exchange-only listing', () => {
  denied('startBookConversation', { token: TOKEN.U003, bookId: 'B002', connectionType: 'BUY' }, 400, 'not listed for sale')
})

test('invalid connection types are rejected', () => {
  denied('startBookConversation', { token: TOKEN.U001, bookId: 'B003', connectionType: 'TRADE' }, 400, 'BUY or EXCHANGE')
})

test('blocked users cannot open or read a conversation', () => {
  ok('blockUser', { token: TOKEN.U002, connectionId: buyConversationId })
  denied('startBookConversation', { token: TOKEN.U001, bookId: 'B001', connectionType: 'BUY' }, 403)
  denied('getMessages', { token: TOKEN.U001, connectionId: buyConversationId }, 403)
  // Unblock for the remaining tests by restoring the row (there is no unblock API).
  const thread = rows('CONNECTIONS').filter((c) => c.ConnectionID === buyConversationId)[0]
  context.updateRecord_('CONNECTIONS', thread._row, { Status: 'ACCEPTED' })
  rows('USER_BLOCKS').forEach((block) => context.deleteRecord_('USER_BLOCKS', block._row))
})

/* ───────────────────────── 4. messages ───────────────────────── */

test('sendMessage stores every required field (Message API field)', () => {
  const data = ok('sendMessage', {
    token: TOKEN.U001, connectionId: buyConversationId, message: 'Is this still available?',
  })
  for (const field of ['MessageID', 'ConversationID', 'SenderID', 'ReceiverID', 'Message', 'CreatedAt', 'IsRead']) {
    assert(data[field] !== undefined, `response missing ${field}`)
  }
  assertEqual(data.SenderID, 'U001', 'sender')
  assertEqual(data.ReceiverID, 'U002', 'receiver')
  assertEqual(data.ConversationID, buyConversationId, 'conversation')
  assertEqual(data.Message, 'Is this still available?', 'message text')
  assertEqual(data.IsRead, false, 'isRead')

  const stored = rows('MESSAGES').filter((m) => m.MessageID === data.MessageID)[0]
  assert(stored, 'message row not persisted')
  assertEqual(stored.Message, 'Is this still available?', 'stored Message')
  assertEqual(stored.IsRead, 'No', 'stored IsRead')
  assertEqual(stored.ReceiverID, 'U002', 'stored ReceiverID')
})

test('sendMessage accepts the frontend messageText field', () => {
  const data = ok('sendMessage', {
    token: TOKEN.U002, connectionId: buyConversationId, messageText: 'Yes, it is available.',
  })
  assertEqual(data.Message, 'Yes, it is available.', 'message')
  assertEqual(data.SenderID, 'U002', 'sender')
  assertEqual(data.ReceiverID, 'U001', 'receiver')
})

test('empty messages are rejected', () => {
  denied('sendMessage', { token: TOKEN.U001, connectionId: buyConversationId, message: '   ' }, 400, 'Message is required')
})

test('users cannot spoof the sender', () => {
  denied('sendMessage', {
    token: TOKEN.U003, connectionId: buyConversationId, message: 'hi', senderId: 'U001',
  }, 403)
})

test('getMessages returns the thread in chronological order with the Message field', () => {
  const data = ok('getMessages', { token: TOKEN.U001, connectionId: buyConversationId })
  const list = data.messages
  assertEqual(list.length, 2, 'message count')
  assert(list[0].CreatedAt <= list[1].CreatedAt, 'messages are not chronological')
  assertEqual(list[0].Message, 'Is this still available?', 'first message')
  assertEqual(list[1].Message, 'Yes, it is available.', 'second message')
  assertEqual(list[0].SenderName, 'Aarav Menon', 'sender name')
  assertEqual(list[1].SenderName, 'Bhavna Rao', 'sender name')
  list.forEach((m) => {
    for (const field of ['MessageID', 'ConversationID', 'SenderID', 'ReceiverID', 'Message', 'CreatedAt', 'IsRead']) {
      assert(m[field] !== undefined, `getMessages item missing ${field}`)
    }
  })
})

test('getMessages only returns messages from the requested conversation', () => {
  const other = rows('CONNECTIONS').filter((c) => c.RequesterID === 'U003' && c.BookID === 'B001')[0]
  ok('sendMessage', { token: TOKEN.U003, connectionId: other.ConnectionID, message: 'Different thread' })
  const data = ok('getMessages', { token: TOKEN.U001, connectionId: buyConversationId })
  assertEqual(data.messages.length, 2, 'leaked messages from another conversation')
  assert(!data.messages.some((m) => m.Message === 'Different thread'), 'cross-conversation leak')
})

test('a third user cannot read or write someone else\'s conversation', () => {
  denied('getMessages', { token: TOKEN.U003, connectionId: buyConversationId }, 403, 'not a participant')
  denied('sendMessage', { token: TOKEN.U003, connectionId: buyConversationId, message: 'intruder' }, 403, 'not a participant')
  denied('markMessagesRead', { token: TOKEN.U003, connectionId: buyConversationId }, 403)
})

test('users cannot message themselves', () => {
  // Self-conversations cannot be created through the API; inject one directly
  // to prove the message guard is not just relying on that.
  context.appendRecord_('CONNECTIONS', {
    ConnectionID: 'CN900', RequesterID: 'U001', OwnerID: 'U001', BookID: 'B004',
    OfferedBookID: '', ConnectionType: 'SALE_ENQUIRY', InitialMessage: '',
    Status: 'ACCEPTED', CreatedAt: '2026-01-01 00:00:00', UpdatedAt: '2026-01-01 00:00:00',
    AcceptedAt: '2026-01-01 00:00:00', RejectedAt: '', ClosedAt: '',
  })
  try {
    denied('sendMessage', { token: TOKEN.U001, connectionId: 'CN900', message: 'hello me' }, 400, 'cannot message yourself')
  } finally {
    const row = rows('CONNECTIONS').filter((c) => c.ConnectionID === 'CN900')[0]
    context.deleteRecord_('CONNECTIONS', row._row)
  }
})

test('closed conversations reject new messages', () => {
  const thread = rows('CONNECTIONS').filter((c) => c.RequesterID === 'U003' && c.BookID === 'B001')[0]
  ok('closeConnection', { token: TOKEN.U003, connectionId: thread.ConnectionID })
  denied('sendMessage', { token: TOKEN.U003, connectionId: thread.ConnectionID, message: 'after close' }, 403)
})

/* ───────────────────────── 5. conversation list ───────────────────────── */

test('getMyConversations returns the required fields for the requester', () => {
  const list = ok('getMyConversations', { token: TOKEN.U001 })
  const thread = list.find((c) => c.ConversationID === buyConversationId)
  assert(thread, 'owned conversation missing from list')
  assertEqual(thread.BookID, 'B001', 'BookID')
  assertEqual(thread.BookTitle, 'Clean Code', 'BookTitle')
  assertEqual(thread.BookImage, 'https://img.test/clean.jpg', 'BookImage')
  assertEqual(thread.ConnectionType, 'SALE_ENQUIRY', 'ConnectionType')
  assertEqual(thread.OtherParticipantID, 'U002', 'OtherParticipantID')
  assertEqual(thread.OtherParticipantName, 'Bhavna Rao', 'OtherParticipantName')
  assertEqual(thread.LastMessage, 'Yes, it is available.', 'LastMessage')
  assert(thread.LastMessageTime, 'LastMessageTime missing')
  assertEqual(thread.LastMessageTime, thread.LastMessageTimestamp, 'LastMessageTime alias')
  assertEqual(thread.UnreadCount, 1, 'UnreadCount for requester')

  const exchangeThread = list.find((c) => c.ConversationID === intentConversationId)
  assertEqual(exchangeThread.ConnectionType, 'BOOK_EXCHANGE', 'exchange intent in list')
  assertEqual(exchangeThread.ConnectionIntent, 'EXCHANGE', 'ConnectionIntent in list')
})

test('the owner sees the same thread from their side', () => {
  const list = ok('getMyConversations', { token: TOKEN.U002 })
  const thread = list.find((c) => c.ConversationID === buyConversationId)
  assert(thread, 'owner cannot see the conversation')
  assertEqual(thread.OtherParticipantID, 'U001', 'other participant')
  assertEqual(thread.OtherParticipantName, 'Aarav Menon', 'other participant name')
  assertEqual(thread.BookTitle, 'Clean Code', 'book')
})

test('a user only sees their own conversations', () => {
  ok('startBookConversation', { token: TOKEN.U003, bookId: 'B002', connectionType: 'EXCHANGE' })
  const list = ok('getMyConversations', { token: TOKEN.U003 })
  assert(!list.some((c) => c.ConnectionID === buyConversationId), 'leaked a conversation to a third user')
  assert(list.length > 0, 'third user should still see their own threads')
})

test('markMessagesRead clears the unread count', () => {
  ok('markMessagesRead', { token: TOKEN.U001, connectionId: buyConversationId })
  const list = ok('getMyConversations', { token: TOKEN.U001 })
  assertEqual(list.find((c) => c.ConversationID === buyConversationId).UnreadCount, 0, 'unread after read')
})

test('closed conversations leave the active chat list', () => {
  const list = ok('getMyConversations', { token: TOKEN.U003 })
  assert(!list.some((c) => c.Status === 'CLOSED'), 'closed thread still listed as active')
})

/* ───────────────────────── 6. no side effects / regressions ───────────────────────── */

test('chatting never changes book status or creates orders', () => {
  assertEqual(rows('BOOKS').filter((b) => b.BookID === 'B001')[0].Status, 'Available', 'book status changed')
  assertEqual(rows('BOOKS').filter((b) => b.BookID === 'B002')[0].Status, 'Available', 'book status changed')
  assertEqual(rows('ORDERS').length, 0, 'orders were created')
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

/* ───────────────────────── summary ───────────────────────── */

// Exercise complete workflows in an isolated Sheets/auth environment so the
// legacy compatibility checks above cannot contaminate transaction state.
const workflow = makeSandbox()
const wf = workflow.context
const wfState = workflow.state
const wfSeed = (name, headers, records = []) => {
  const sheet = wfState.spreadsheet.insertSheet(name)
  sheet.getRange(1, 1, 1, headers.length).setValues([headers])
  records.forEach((record, index) => sheet.getRange(index + 2, 1, 1, headers.length).setValues([headers.map((header) => record[header] === undefined ? '' : record[header])]))
}
const wfApi = (action, params = {}) => JSON.parse(wf.doPost({ postData: { contents: JSON.stringify({ action, ...params }) } }).getContent())
const wfOk = (action, params = {}) => {
  const response = wfApi(action, params)
  if (!response.success) throw new Error(`${action} failed: ${response.error} (code ${response.code})`)
  return response.data
}
const wfDenied = (action, params, code, message) => {
  const response = wfApi(action, params)
  if (response.success) throw new Error(`${action} unexpectedly succeeded`)
  if (code) assertEqual(response.code, code, `${action} code`)
  if (message) assertIncludes(response.error, message, `${action} error`)
  return response
}
const wfRows = (name) => wf.getSheetData(name)
const wfPeople = [
  { UserID: 'U101', Name: 'Buyer One', Email: 'buyer1@example.com', Phone: '9876543210', District: 'Kochi', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
  { UserID: 'U102', Name: 'Book Owner', Email: 'owner@example.com', Phone: '9876543211', District: 'Kozhikode', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
  { UserID: 'U103', Name: 'Buyer Two', Email: 'buyer2@example.com', Phone: '9876543212', District: 'Thrissur', Role: 'User', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
  { UserID: 'U104', Name: 'Admin One', Email: 'admin@example.com', Phone: '9876543213', District: 'Kochi', Role: 'Admin', Status: 'Active', JoinedDate: '2026-01-01', PasswordHash: 'x', Salt: 's' },
]
wfSeed('USERS', wf.HEADERS.USERS, wfPeople)
wfSeed('BOOKS', wf.HEADERS.BOOKS)
wf.migrateConnectionDatabase()
const wfTokens = Object.fromEntries(wfPeople.map((person) => [person.UserID, wf.createToken_(person)]))
const wfAgeStamp = (hours) => wf.Utilities.formatDate(new Date(Date.now() - hours * 3600000), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss')
const wfUpload = (title, listingType = 'Sell') => wfOk('addBook', {
  token: wfTokens.U102, title, author: 'Workflow Author', category: 'Fiction', condition: 'Good', listingType,
  price: listingType === 'Exchange' ? 0 : 250,
})
const wfApprove = (bookId) => wfOk('approveBook', { token: wfTokens.U104, bookId })
const wfOpen = (bookId, buyer = 'U101', intent = 'BUY') => wfOk('startBookConversation', { token: wfTokens[buyer], bookId, ownerId: 'U102', connectionType: intent })
const wfStartDeal = (connectionId, buyer = 'U101') => wfOk('initiateBookDeal', { token: wfTokens[buyer], connectionId })
const wfOwnerDecision = (connectionId, decision = 'ACCEPT') => wfOk('respondToBookDeal', { token: wfTokens.U102, connectionId, decision })

let saleBook, saleChat, exchangeBook, exchangeChat, issueBook, issueChat
let declinedBook, declinedChat, releasedBook, releasedChat, raceBook, raceChatA, raceChatB
let overdueBook, overdueChat, buyerReminderBook, buyerReminderChat

test('integration: upload, approval, public marketplace visibility, and Contact Owner chat', () => {
  saleBook = wfUpload('Integration Sale Book')
  assertEqual(saleBook.Status, 'Pending', 'new upload status')
  assert(!wfOk('getBooks').books.some((book) => book.BookID === saleBook.BookID), 'pending upload became public')
  wfApprove(saleBook.BookID)
  assert(wfOk('getBooks').books.some((book) => book.BookID === saleBook.BookID), 'approved listing is not public')
  saleChat = wfOpen(saleBook.BookID)
  const message = wfOk('sendMessage', { token: wfTokens.U101, connectionId: saleChat.ConnectionID, messageText: 'Interested in this copy.' })
  assertEqual(message.SenderID, 'U101', 'existing chat sender')
  assertEqual(wfOk('getMessages', { token: wfTokens.U102, connectionId: saleChat.ConnectionID }).messages.length, 1, 'owner cannot read existing chat')
})

test('integration: deal initiation, owner acceptance, single reservation, and owner-only changes', () => {
  const messageCount = wfRows('MESSAGES').length
  const deal = wfStartDeal(saleChat.ConnectionID)
  assert(deal.DealID, 'DealID was not assigned')
  assertEqual(deal.DealStatus, 'PENDING', 'deal status after initiation')
  assertEqual(wfRows('MESSAGES').length, messageCount, 'system deal request was stored as an editable user message')
  const initiatedDeal = wfRows('CONNECTIONS').find((row) => row.ConnectionID === saleChat.ConnectionID)
  assertEqual(initiatedDeal.DealBookID, saleBook.BookID, 'deal book ID')
  assertEqual(initiatedDeal.InterestedUserID, 'U101', 'deal buyer ID')
  assertEqual(initiatedDeal.DealOwnerID, 'U102', 'deal seller ID')
  assert(initiatedDeal.DealInitiatedAt, 'deal creation timestamp missing')
  assert(wfRows('NOTIFICATIONS').some((row) => row.UserID === 'U102' && row.ConnectionID === saleChat.ConnectionID && row.Title === 'Book deal requested'), 'owner notification missing')
  wfDenied('initiateBookDeal', { token: wfTokens.U101, connectionId: saleChat.ConnectionID }, 409, 'already been recorded')
  wfDenied('respondToBookDeal', { token: wfTokens.U101, connectionId: saleChat.ConnectionID, decision: 'YES' }, 403, 'Only the book owner')
  wfDenied('initiateBookDeal', { token: wfTokens.U102, connectionId: saleChat.ConnectionID }, 403, 'Only the interested user')
  const ownerResponse = wfOwnerDecision(saleChat.ConnectionID, 'YES')
  assertEqual(ownerResponse.OwnerResponse, 'YES', 'owner response value')
  assertEqual(ownerResponse.DealStatus, 'OWNER_CONFIRMED', 'deal status after owner YES')
  assert(ownerResponse.OwnerResponseAt, 'owner response timestamp missing')
  assertEqual(wfRows('MESSAGES').length, messageCount, 'system owner response was stored as an editable user message')
  assertEqual(wfRows('BOOKS').find((book) => book.BookID === saleBook.BookID).Status, 'Reserved', 'owner acceptance did not reserve book')
  assert(!wfOk('getBooks').books.some((book) => book.BookID === saleBook.BookID), 'reserved book remained visible in marketplace')
  assertEqual(wfOk('getMyBooks', { token: wfTokens.U102 }).find((book) => book.BookID === saleBook.BookID).Status, 'Reserved', 'owner My Listings did not show Reserved')
  assert(wfRows('CONNECTIONS').find((row) => row.ConnectionID === saleChat.ConnectionID).ReservationDate, 'reservation timestamp missing')
  wfDenied('updateReservedDealStatus', { token: wfTokens.U101, bookId: saleBook.BookID, decision: 'SOLD' }, 403, 'Only the current book owner')
  const negotiating = wfOk('updateReservedDealStatus', { token: wfTokens.U102, bookId: saleBook.BookID, decision: 'NEGOTIATING' })
  assertEqual(negotiating.BookStatus, 'Reserved', 'Still Negotiating changed book status')
  assert(negotiating.FollowUpDate, 'follow-up timestamp missing')
})

test('integration: sale completion, buyer confirmation, and marketplace removal', () => {
  wfOk('updateReservedDealStatus', { token: wfTokens.U102, bookId: saleBook.BookID, decision: 'SOLD' })
  const deal = wfRows('CONNECTIONS').find((row) => row.ConnectionID === saleChat.ConnectionID)
  const book = wfRows('BOOKS').find((row) => row.BookID === saleBook.BookID)
  assertEqual(book.Status, 'Sold', 'sale book status')
  assert(book.CompletedDate && deal.DealCompletedAt, 'sale completion dates missing')
  assertEqual(deal.DealStatus, 'AWAITING_BUYER_CONFIRMATION', 'sale should await buyer')
  assert(!wfOk('getBooks').books.some((item) => item.BookID === saleBook.BookID), 'sold book remained in marketplace')
  const buyerCard = wfOk('getMyBuyerConfirmations', { token: wfTokens.U101 }).find((item) => item.ConnectionID === saleChat.ConnectionID)
  assertEqual(buyerCard.BuyerPrompt, 'Did you receive this book?', 'sale confirmation prompt')
  wfDenied('respondToBuyerConfirmation', { token: wfTokens.U103, connectionId: saleChat.ConnectionID, decision: 'CONFIRM' }, 403, 'Only the buyer associated')
  const response = wfOk('respondToBuyerConfirmation', { token: wfTokens.U101, connectionId: saleChat.ConnectionID, decision: 'CONFIRM' })
  assertEqual(response.DealStatus, 'CONFIRMED', 'buyer confirm status')
  assert(wfRows('CONNECTIONS').find((row) => row.ConnectionID === saleChat.ConnectionID).BuyerConfirmedAt, 'buyer confirmation date missing')
})

test('integration: exchange completion and buyer confirmation', () => {
  exchangeBook = wfUpload('Integration Exchange Book', 'Exchange')
  wfApprove(exchangeBook.BookID)
  exchangeChat = wfOpen(exchangeBook.BookID, 'U101', 'EXCHANGE')
  wfStartDeal(exchangeChat.ConnectionID)
  wfOwnerDecision(exchangeChat.ConnectionID)
  wfOk('updateReservedDealStatus', { token: wfTokens.U102, bookId: exchangeBook.BookID, decision: 'EXCHANGED' })
  const deal = wfRows('CONNECTIONS').find((row) => row.ConnectionID === exchangeChat.ConnectionID)
  assertEqual(deal.DealOutcome, 'EXCHANGED', 'exchange outcome')
  assertEqual(deal.DealStatus, 'AWAITING_BUYER_CONFIRMATION', 'exchange awaits buyer')
  const buyerCard = wfOk('getMyBuyerConfirmations', { token: wfTokens.U101 }).find((item) => item.ConnectionID === exchangeChat.ConnectionID)
  assertEqual(buyerCard.BuyerPrompt, 'Did you successfully complete this book exchange?', 'exchange confirmation prompt')
  wfOk('respondToBuyerConfirmation', { token: wfTokens.U101, connectionId: exchangeChat.ConnectionID, decision: 'CONFIRM' })
  assertEqual(wfRows('BOOKS').find((item) => item.BookID === exchangeBook.BookID).Status, 'Exchanged', 'exchange status')
  assert(!wfOk('getBooks').books.some((item) => item.BookID === exchangeBook.BookID), 'exchanged book remained in marketplace')
})

test('integration: owner NO marks the listing unavailable and notifies buyer; release remains contactable', () => {
  declinedBook = wfUpload('Integration Declined Book'); wfApprove(declinedBook.BookID)
  declinedChat = wfOpen(declinedBook.BookID); wfStartDeal(declinedChat.ConnectionID)
  wfOwnerDecision(declinedChat.ConnectionID, 'NO')
  const declinedRecord = wfRows('CONNECTIONS').find((item) => item.ConnectionID === declinedChat.ConnectionID)
  assertEqual(declinedRecord.DealStatus, 'DECLINED', 'declined deal status')
  assertEqual(declinedRecord.OwnerResponse, 'NO', 'owner NO response was not recorded')
  assert(declinedRecord.OwnerResponseAt, 'owner NO timestamp missing')
  assertEqual(wfRows('BOOKS').find((item) => item.BookID === declinedBook.BookID).Status, 'Unavailable', 'owner NO did not mark listing unavailable')
  assert(!wfOk('getBooks').books.some((item) => item.BookID === declinedBook.BookID), 'unavailable listing remained in marketplace')
  assert(wfRows('NOTIFICATIONS').some((row) => row.UserID === 'U101' && row.ConnectionID === declinedChat.ConnectionID && row.Title === 'Book unavailable'), 'buyer unavailable notification missing')
  wfDenied('initiateBookDeal', { token: wfTokens.U101, connectionId: declinedChat.ConnectionID }, 409, 'already been recorded')

  wfOk('updateBook', { token: wfTokens.U102, bookId: declinedBook.BookID, status: 'Available' })
  const laterBuyerChat = wfOpen(declinedBook.BookID, 'U103')
  wfStartDeal(laterBuyerChat.ConnectionID, 'U103')
  assertEqual(wfRows('CONNECTIONS').find((item) => item.ConnectionID === laterBuyerChat.ConnectionID).DealStatus, 'PENDING', 'owner could not reopen listing separately')
  assertEqual(wfRows('CONNECTIONS').find((item) => item.ConnectionID === declinedChat.ConnectionID).DealStatus, 'DECLINED', 'declined deal status')

  releasedBook = wfUpload('Integration Released Book'); wfApprove(releasedBook.BookID)
  releasedChat = wfOpen(releasedBook.BookID); wfStartDeal(releasedChat.ConnectionID); wfOwnerDecision(releasedChat.ConnectionID)
  wfOk('updateReservedDealStatus', { token: wfTokens.U102, bookId: releasedBook.BookID, decision: 'RELEASE' })
  assertEqual(wfRows('CONNECTIONS').find((item) => item.ConnectionID === releasedChat.ConnectionID).DealStatus, 'RELEASED', 'cancelled deal status')
  assert(wfOk('getBooks').books.some((item) => item.BookID === releasedBook.BookID), 'released book unavailable in marketplace')
})

test('integration: duplicate reservation attempts cannot create two accepted deals', () => {
  raceBook = wfUpload('Integration Reservation Race Book'); wfApprove(raceBook.BookID)
  raceChatA = wfOpen(raceBook.BookID, 'U101'); raceChatB = wfOpen(raceBook.BookID, 'U103')
  wfStartDeal(raceChatA.ConnectionID); wfStartDeal(raceChatB.ConnectionID, 'U103')
  const raceDealIds = wfRows('CONNECTIONS').filter((row) => row.DealBookID === raceBook.BookID).map((row) => row.DealID)
  assert(new Set(raceDealIds).size === 2, 'deal IDs are not unique')
  wfOwnerDecision(raceChatA.ConnectionID)
  wfDenied('respondToBookDeal', { token: wfTokens.U102, connectionId: raceChatB.ConnectionID, decision: 'YES' }, 409, 'Only pending deals')
  assertEqual(wfRows('CONNECTIONS').find((row) => row.ConnectionID === raceChatB.ConnectionID).DealStatus, 'UNAVAILABLE', 'competing deal stayed actionable')
  assertEqual(wfRows('CONNECTIONS').filter((row) => row.DealBookID === raceBook.BookID && row.DealStatus === 'OWNER_CONFIRMED').length, 1, 'multiple accepted reservations')
})

test('integration: overdue reservation reminders are once per period and do not alter reservation', () => {
  overdueBook = wfUpload('Integration Overdue Book'); wfApprove(overdueBook.BookID)
  overdueChat = wfOpen(overdueBook.BookID); const started = wfStartDeal(overdueChat.ConnectionID); wfOwnerDecision(overdueChat.ConnectionID)
  const oldDate = wfAgeStamp(8 * 24)
  const connection = wfRows('CONNECTIONS').find((row) => row.ConnectionID === overdueChat.ConnectionID)
  const book = wfRows('BOOKS').find((row) => row.BookID === overdueBook.BookID)
  wf.updateRecord_('CONNECTIONS', connection._row, { ReservationDate: oldDate })
  wf.updateRecord_('BOOKS', book._row, { ReservationDate: oldDate })
  assertEqual(wf.runReservationReminderSweep().delivered, 4, '24h/3d/5d/7d reminders not all delivered')
  const reminders = () => wfRows('NOTIFICATIONS').filter((item) => item.ReminderDealID === started.DealID)
  assertEqual(reminders().length, 4, 'reminder history count')
  assert(reminders().every((item) => item.CreatedAt && item.ReminderType && item.DeliveryStatus === 'DELIVERED'), 'reminder history fields incomplete')
  assertEqual(wfRows('CONNECTIONS').find((row) => row.ConnectionID === overdueChat.ConnectionID).DealFollowUpStatus, 'URGENT_UPDATE_REQUIRED', 'urgent follow-up flag')
  assertEqual(wfRows('BOOKS').find((row) => row.BookID === overdueBook.BookID).Status, 'Reserved', 'reminders changed book status')
  assertEqual(wf.runReservationReminderSweep().delivered, 0, 'duplicate owner reminders delivered')
  assertEqual(wfOk('getAdminTransactions', { token: wfTokens.U104 }).find((item) => item.DealID === started.DealID).Overdue, true, 'admin overdue flag')
})

test('integration: buyer confirmation reminder fires once after 48 hours and leaves deal awaiting', () => {
  buyerReminderBook = wfUpload('Integration Buyer Reminder Book'); wfApprove(buyerReminderBook.BookID)
  buyerReminderChat = wfOpen(buyerReminderBook.BookID); const started = wfStartDeal(buyerReminderChat.ConnectionID); wfOwnerDecision(buyerReminderChat.ConnectionID)
  wfOk('updateReservedDealStatus', { token: wfTokens.U102, bookId: buyerReminderBook.BookID, decision: 'SOLD' })
  const deal = wfRows('CONNECTIONS').find((row) => row.ConnectionID === buyerReminderChat.ConnectionID)
  wf.updateRecord_('CONNECTIONS', deal._row, { BuyerConfirmationRequestedAt: wfAgeStamp(49) })
  wf.runReservationReminderSweep()
  const findReminder = () => wfRows('NOTIFICATIONS').filter((row) => row.ReminderDealID === started.DealID && row.ReminderType === 'BUYER_CONFIRMATION_48H')
  assertEqual(findReminder().length, 1, '48-hour buyer reminder missing')
  wf.runReservationReminderSweep()
  assertEqual(findReminder().length, 1, 'duplicate 48-hour buyer reminder')
  assertEqual(wfRows('CONNECTIONS').find((row) => row.ConnectionID === buyerReminderChat.ConnectionID).DealStatus, 'AWAITING_BUYER_CONFIRMATION', 'no-response deal status changed')
})

test('integration: admin authorization, dispute review, dashboard statistics, and history retention', () => {
  issueBook = wfUpload('Integration Issue Book'); wfApprove(issueBook.BookID)
  issueChat = wfOpen(issueBook.BookID); const started = wfStartDeal(issueChat.ConnectionID); wfOwnerDecision(issueChat.ConnectionID)
  wfOk('updateReservedDealStatus', { token: wfTokens.U102, bookId: issueBook.BookID, decision: 'SOLD' })
  wfOk('respondToBuyerConfirmation', { token: wfTokens.U101, connectionId: issueChat.ConnectionID, decision: 'DISPUTE', issueDetails: 'Book was not received.' })
  assert(wfRows('NOTIFICATIONS').some((row) => row.UserID === 'U104' && row.Title === 'Buyer reported a deal issue'), 'admin dispute notification missing')
  wfDenied('getAdminTransactions', { token: wfTokens.U101 }, 403, 'Admin access required')
  wfDenied('adminReviewTransaction', { token: wfTokens.U101, connectionId: issueChat.ConnectionID, reviewStatus: 'IN_REVIEW' }, 403, 'Admin access required')
  wfOk('adminReviewTransaction', { token: wfTokens.U104, connectionId: issueChat.ConnectionID, reviewStatus: 'IN_REVIEW', notes: 'Investigating buyer report.' })
  wfOk('adminReviewTransaction', { token: wfTokens.U104, connectionId: issueChat.ConnectionID, reviewStatus: 'RESOLVED', notes: 'Review completed.' })
  const beforeRestore = wfOk('getAdminTransactions', { token: wfTokens.U104 })
  assert(beforeRestore.some((row) => row.DealID === started.DealID && row.DealStatus === 'DISPUTED' && row.AdminReviewNotes === 'Review completed.'), 'admin transaction history/review missing')
  wfOk('adminRestoreListing', { token: wfTokens.U104, bookId: issueBook.BookID })
  const afterRestore = wfOk('getAdminTransactions', { token: wfTokens.U104 })
  assert(afterRestore.some((row) => row.DealID === started.DealID), 'restoring listing deleted transaction history')
  assertEqual(wfRows('BOOKS').find((row) => row.BookID === issueBook.BookID).Status, 'Available', 'admin restore did not publish listing')
  const stats = wfOk('getDashboardStats', { token: wfTokens.U104 }).transactionStats
  for (const key of ['pendingBookApprovals', 'activeListings', 'reservedBooks', 'completedSales', 'completedExchanges', 'awaitingBuyerConfirmation', 'overdueReservations', 'reportedIssues']) assert(stats[key] !== undefined, `dashboard missing ${key}`)
  assert(stats.completedSales >= 2 && stats.completedExchanges >= 1 && stats.awaitingBuyerConfirmation >= 1 && stats.reportedIssues >= 1, 'dashboard transaction counts are incorrect')
  const schedulerTest = wf.testReservationReminderScheduling()
  assert(schedulerTest.passed && schedulerTest.triggerInstalled, 'trigger scheduling verification failed')
  assertEqual(wfState.triggers.filter((trigger) => trigger.getHandlerFunction() === 'runReservationReminderSweep').length, 1, 'duplicate reminder trigger')
})

const reservationWorkflowBook = (userId, title, listingType) => {
  const created = wfOk('addBook', {
    token: wfTokens[userId], title, author: 'Workflow Author', category: 'Fiction', condition: 'Good',
    listingType, price: listingType.toLowerCase().includes('sell') ? 250 : 0,
  })
  wfOk('approveBook', { token: wfTokens.U104, bookId: created.BookID })
  return created
}

test('[reservation-workflow] purchase YES reserves, hides, chats, and owner releases', () => {
  const book = reservationWorkflowBook('U102', 'Purchase Reservation Test', 'Sell')
  const chat = wfOk('startBookConversation', { token: wfTokens.U101, bookId: book.BookID, connectionType: 'BUY' })
  assert(chat.ConnectionID && chat.DealID, 'purchase did not open a deal conversation')
  assertEqual(chat.DealStatus, 'PENDING', 'purchase should await owner response')
  assertEqual(wfOk('getMessages', { token: wfTokens.U101, connectionId: chat.ConnectionID }).messages.length, 0, 'system text was stored as an ordinary message')
  wfDenied('sendMessage', { token: wfTokens.U101, connectionId: chat.ConnectionID, messageText: 'before acceptance' }, 409, 'after the owner confirms')
  wfDenied('respondToBookDeal', { token: wfTokens.U101, connectionId: chat.ConnectionID, decision: 'YES' }, 403, 'Only the book owner')
  wfOk('respondToBookDeal', { token: wfTokens.U102, connectionId: chat.ConnectionID, decision: 'YES' })
  assertEqual(wfRows('BOOKS').find((row) => row.BookID === book.BookID).Status, 'Reserved', 'purchase book not Reserved')
  assert(!wfOk('getBooks', { token: wfTokens.U101 }).books.some((row) => row.BookID === book.BookID), 'reserved purchase is in Browse')
  assertEqual(wfOk('getMyBooks', { token: wfTokens.U102 }).find((row) => row.BookID === book.BookID).Status, 'Reserved', 'owner listing did not show Reserved')
  wfOk('sendMessage', { token: wfTokens.U101, connectionId: chat.ConnectionID, messageText: 'After acceptance' })
  const reservationAt = wfRows('CONNECTIONS').find((row) => row.ConnectionID === chat.ConnectionID).ReservationDate
  wfDenied('updateReservedDealStatus', { token: wfTokens.U101, bookId: book.BookID, decision: 'RELEASE' }, 403, 'Only the current book owner')
  wfDenied('updateReservedDealStatus', { token: wfTokens.U103, bookId: book.BookID, decision: 'RELEASE' }, 403, 'Only the current book owner')
  wfOk('updateReservedDealStatus', { token: wfTokens.U102, bookId: book.BookID, decision: 'RELEASE' })
  assertEqual(wfRows('BOOKS').find((row) => row.BookID === book.BookID).Status, 'Available', 'purchase owner could not release book')
  assert(wfOk('getBooks', { token: wfTokens.U101 }).books.some((row) => row.BookID === book.BookID), 'released purchase did not return to Browse')
  assertEqual(wfRows('CONNECTIONS').find((row) => row.ConnectionID === chat.ConnectionID).ReservationDate, reservationAt, 'purchase reservation timestamp was lost')
  assertEqual(wfOk('getMessages', { token: wfTokens.U102, connectionId: chat.ConnectionID }).messages.length, 1, 'release deleted chat history')
})

test('[reservation-workflow] purchase NO keeps listing available and messaging disabled', () => {
  const book = reservationWorkflowBook('U102', 'Purchase Decline Test', 'Sell')
  const chat = wfOk('startBookConversation', { token: wfTokens.U101, bookId: book.BookID, connectionType: 'BUY' })
  wfOk('respondToBookDeal', { token: wfTokens.U102, connectionId: chat.ConnectionID, decision: 'NO' })
  assertEqual(wfRows('BOOKS').find((row) => row.BookID === book.BookID).Status, 'Available', 'NO changed purchase book status')
  assert(wfOk('getBooks', { token: wfTokens.U101 }).books.some((row) => row.BookID === book.BookID), 'declined purchase disappeared from Browse')
  wfDenied('sendMessage', { token: wfTokens.U101, connectionId: chat.ConnectionID, messageText: 'after decline' }, 409, 'after the owner confirms')
  wfDenied('respondToBookDeal', { token: wfTokens.U102, connectionId: chat.ConnectionID, decision: 'NO' }, 409, 'Only pending deals')
})

test('[reservation-workflow] exchange offer reserves both books and waits for both owners to release', () => {
  const requested = reservationWorkflowBook('U102', 'Exchange Requested Test', 'Exchange')
  const offered = reservationWorkflowBook('U101', 'Exchange Offered Test', 'Exchange')
  const chat = wfOk('startBookConversation', {
    token: wfTokens.U101, bookId: requested.BookID, connectionType: 'EXCHANGE',
    offeredBookId: offered.BookID, offerDescription: 'My offer details',
  })
  assert(chat.DealID, 'exchange did not create a deal id')
  const ownerView = wfOk('getMyConversations', { token: wfTokens.U102 }).find((row) => row.ConnectionID === chat.ConnectionID)
  assertEqual(ownerView.OfferedBookTitle, offered.Title, 'owner chat omitted offered book')
  assertEqual(ownerView.OfferedBookImage, offered.ImageURL, 'owner chat omitted offered image')
  assertEqual(ownerView.OfferDescription, 'My offer details', 'owner chat omitted offer description')
  wfOk('respondToBookDeal', { token: wfTokens.U102, connectionId: chat.ConnectionID, decision: 'YES' })
  for (const book of [requested, offered]) {
    assertEqual(wfRows('BOOKS').find((row) => row.BookID === book.BookID).Status, 'Reserved', `${book.Title} not Reserved`)
    assert(!wfOk('getBooks', { token: wfTokens.U103 }).books.some((row) => row.BookID === book.BookID), `${book.Title} still in Browse`)
  }
  wfOk('sendMessage', { token: wfTokens.U101, connectionId: chat.ConnectionID, messageText: 'Exchange chat enabled' })
  const reservationAt = wfRows('CONNECTIONS').find((row) => row.ConnectionID === chat.ConnectionID).ReservationDate
  wfDenied('updateReservedDealStatus', { token: wfTokens.U101, bookId: requested.BookID, decision: 'RELEASE' }, 403, 'Only an owner of an exchange book')
  wfDenied('updateReservedDealStatus', { token: wfTokens.U102, bookId: offered.BookID, decision: 'RELEASE' }, 403, 'Only an owner of an exchange book')
  const firstRelease = wfOk('updateReservedDealStatus', { token: wfTokens.U102, bookId: requested.BookID, decision: 'RELEASE' })
  assertEqual(firstRelease.DealStatus, 'WAITING_FOR_OTHER_USER', 'deal did not enter waiting state')
  assertEqual(wfRows('BOOKS').find((row) => row.BookID === requested.BookID).Status, 'Available', 'first book release was not recorded')
  assertEqual(wfRows('BOOKS').find((row) => row.BookID === offered.BookID).Status, 'Reserved', 'first release also made the other book available')
  for (const book of [requested, offered]) assert(!wfOk('getBooks', { token: wfTokens.U103 }).books.some((row) => row.BookID === book.BookID), `${book.Title} returned to Browse before both releases`)
  const ownerListing = wfOk('getMyBooks', { token: wfTokens.U102 }).find((row) => row.BookID === requested.BookID)
  assertEqual(ownerListing.ReservationDisplayStatus, 'Waiting for Other User', 'first owner missing waiting status')
  assertEqual(ownerListing.ReservationDate, reservationAt, 'first release lost reservation date')
  const otherListing = wfOk('getMyBooks', { token: wfTokens.U101 }).find((row) => row.BookID === offered.BookID)
  assertEqual(otherListing.Status, 'Reserved', 'other owner listing lost Reserved status')
  assertEqual(otherListing.OtherBookReleased, true, 'other owner not told first book was released')
  const secondRelease = wfOk('updateReservedDealStatus', { token: wfTokens.U101, bookId: offered.BookID, decision: 'RELEASE' })
  assertEqual(secondRelease.DealStatus, 'RELEASED', 'deal did not close after both releases')
  for (const book of [requested, offered]) {
    assertEqual(wfRows('BOOKS').find((row) => row.BookID === book.BookID).Status, 'Available', `${book.Title} not available after both releases`)
    assert(wfOk('getBooks', { token: wfTokens.U103 }).books.some((row) => row.BookID === book.BookID), `${book.Title} did not return to Browse`)
  }
  assertEqual(wfRows('CONNECTIONS').find((row) => row.ConnectionID === chat.ConnectionID).ReservationDate, reservationAt, 'exchange reservation timestamp was lost')
  assertEqual(wfOk('getMessages', { token: wfTokens.U102, connectionId: chat.ConnectionID }).messages.length, 1, 'exchange release deleted chat history')
})

test('[reservation-workflow] exchange NO preserves both available books and rejects ordinary messages', () => {
  const requested = reservationWorkflowBook('U102', 'Exchange Decline Requested', 'Exchange')
  const offered = reservationWorkflowBook('U101', 'Exchange Decline Offered', 'Exchange')
  const chat = wfOk('startBookConversation', {
    token: wfTokens.U101, bookId: requested.BookID, connectionType: 'EXCHANGE', offeredBookId: offered.BookID, offerDescription: 'Declined offer',
  })
  wfOk('respondToBookDeal', { token: wfTokens.U102, connectionId: chat.ConnectionID, decision: 'NO' })
  for (const book of [requested, offered]) {
    assertEqual(wfRows('BOOKS').find((row) => row.BookID === book.BookID).Status, 'Available', `${book.Title} changed after NO`)
    assert(wfOk('getBooks', { token: wfTokens.U103 }).books.some((row) => row.BookID === book.BookID), `${book.Title} disappeared after NO`)
  }
  wfDenied('sendMessage', { token: wfTokens.U101, connectionId: chat.ConnectionID, messageText: 'after declined exchange' }, 409, 'after the owner confirms')
})

test('[reservation-workflow] duplicate requests, responses, and cross-owner exchange offers are rejected', () => {
  const requested = reservationWorkflowBook('U102', 'Reservation Race Test', 'Sell')
  const buyerOne = wfOk('startBookConversation', { token: wfTokens.U101, bookId: requested.BookID, connectionType: 'BUY' })
  const duplicate = wfOk('startBookConversation', { token: wfTokens.U101, bookId: requested.BookID, connectionType: 'BUY' })
  assertEqual(duplicate.DealID, buyerOne.DealID, 'repeated buyer request created another deal')
  const buyerTwo = wfOk('startBookConversation', { token: wfTokens.U103, bookId: requested.BookID, connectionType: 'BUY' })
  wfOk('respondToBookDeal', { token: wfTokens.U102, connectionId: buyerOne.ConnectionID, decision: 'YES' })
  wfDenied('respondToBookDeal', { token: wfTokens.U102, connectionId: buyerOne.ConnectionID, decision: 'YES' }, 409, 'Only pending deals')
  wfDenied('respondToBookDeal', { token: wfTokens.U102, connectionId: buyerTwo.ConnectionID, decision: 'YES' }, 409, 'Only pending deals')
  assertEqual(wfRows('CONNECTIONS').filter((row) => row.DealBookID === requested.BookID && row.DealStatus === 'ACCEPTED').length, 1, 'multiple buyers reserved one book')
  wfDenied('startBookConversation', { token: wfTokens.U102, bookId: requested.BookID, connectionType: 'BUY' }, 400, 'own listing')
  const target = reservationWorkflowBook('U102', 'Ownership Validation Target', 'Exchange')
  wfDenied('startBookConversation', { token: wfTokens.U101, bookId: target.BookID, connectionType: 'EXCHANGE', offeredBookId: target.BookID, offerDescription: 'forged' }, 400, 'different book')
  const someoneElsesOffer = reservationWorkflowBook('U103', 'Another User Offer Book', 'Exchange')
  wfDenied('startBookConversation', { token: wfTokens.U101, bookId: target.BookID, connectionType: 'EXCHANGE', offeredBookId: someoneElsesOffer.BookID, offerDescription: 'forged ownership' }, 403, 'belongs to you')
})

test('[reservation-workflow] chat system cards are separate from the composer', () => {
  const source = fs.readFileSync(path.join(root, 'src/pages/ConnectionChat.jsx'), 'utf8')
  assert(source.includes('I&apos;m interested, start deal.'), 'fixed buyer system card is missing')
  assert(source.includes('Is this book available for purchase?'), 'fixed purchase confirmation is missing')
  assert(source.includes('Would you like to accept this book exchange offer?'), 'fixed exchange confirmation is missing')
  assert(source.includes("displayed?.DealStatus === 'PENDING' && (displayed.OwnerID === user?.UserID"), 'YES/NO controls are not gated to the pending owner')
  assert(source.includes('{canMessage ? <form onSubmit={submit}'), 'normal composer is not gated by deal acceptance')
  assert(source.includes('value={text} onChange='), 'normal composer state binding is missing')
  assert(!source.match(/<textarea[^>]*>[^<]*(?:interested|available)/i), 'system text appears inside the composer textarea')
})

console.log('')
if (failures.length) {
  console.log(`${passed}/${passed + failures.length} checks passed, ${failures.length} failed:`)
  failures.forEach((failure) => console.log(`  - ${failure.name}: ${failure.message}`))
  process.exitCode = 1
} else {
  console.log(`${passed}/${passed} checks passed`)
}
