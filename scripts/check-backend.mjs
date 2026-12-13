#!/usr/bin/env node
/**
 * Backend deployment checker.
 *
 * The Connect via WhatsApp button on the book page can only record the contact
 * (and return a wa.me link) when the deployed Google Apps Script Web App
 * actually contains the WhatsApp connection actions. A stale deployment answers
 * `Unknown action: ...` for every one of them, which looks exactly like a
 * frontend bug.
 *
 * Run this after deploying the backend:
 *
 *   npm run check:backend
 *
 * Exit code 0 means the live deployment understands the required wishlist,
 * WhatsApp, chat, and transaction actions.
 */

import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()

function readFile(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8')
}

function findApiUrl() {
  const source = readFile('src/api/client.js')
  const match = source.match(/https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec/)
  if (!match) {
    throw new Error('Could not find the Apps Script /exec URL in src/api/client.js')
  }
  return match[0]
}

function findRepoVersion() {
  const source = readFile('backend/Code.gs')
  const match = source.match(/VERSION:\s*'([^']+)'/)
  return match ? match[1] : 'unknown'
}

// `body` only needs to be enough for the backend to move past its
// "unknown action" check; the API should then reject the request for auth or
// validation. Keep this list aligned with the implemented transaction routes.
const REQUIRED_ACTIONS = [
  { action: 'getMyWishlist', body: {} },
  { action: 'addToWishlist', body: { bookId: 'CHECK' } },
  { action: 'removeFromWishlist', body: { bookId: 'CHECK' } },
  { action: 'recordWhatsAppConnection', body: { bookId: 'CHECK', connectionType: 'PURCHASE' } },
  { action: 'getMyConnectionHistory', body: {} },
  { action: 'getOwnerContactFollowUps', body: {} },
  { action: 'confirmWhatsAppDeal', body: { connectionId: 'CHECK', decision: 'SOLD' } },
  { action: 'submitWhatsAppExchangeOffer', body: { bookId: 'CHECK', offeredBookIds: ['CHECK'] } },
  { action: 'selectWhatsAppExchangeBook', body: { connectionId: 'CHECK', offeredBookId: 'CHECK' } },
  { action: 'startBookConversation', body: { bookId: 'CHECK', connectionType: 'BUY' } },
  { action: 'getMyConversations', body: {} },
  { action: 'getMessages', body: { connectionId: 'CHECK' } },
  { action: 'sendMessage', body: { connectionId: 'CHECK', message: 'CHECK' } },
  { action: 'getMyConnections', body: {} },
  { action: 'initiateBookDeal', body: { connectionId: 'CHECK' } },
  { action: 'respondToBookDeal', body: { connectionId: 'CHECK', decision: 'ACCEPT' } },
  { action: 'updateReservedDealStatus', body: { bookId: 'CHECK', decision: 'SOLD' } },
  { action: 'getMyBuyerConfirmations', body: {} },
  { action: 'respondToBuyerConfirmation', body: { connectionId: 'CHECK', decision: 'CONFIRM' } },
  { action: 'getAdminTransactions', body: {} },
  { action: 'getAdminConnections', body: {} },
  { action: 'adminRestoreListing', body: { bookId: 'CHECK' } },
  { action: 'adminReviewTransaction', body: { connectionId: 'CHECK', reviewStatus: 'IN_REVIEW' } },
]

async function post(url, payload) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'follow',
  })
  const text = await response.text()
  if (!response.ok) {
    return { httpError: `HTTP ${response.status}` }
  }
  try {
    return JSON.parse(text)
  } catch {
    // A login/consent HTML page instead of JSON usually means the Web App was
    // deployed with restricted access.
    return { httpError: 'Response was not JSON (check the Web App "Who has access" setting)' }
  }
}

function classify(result) {
  if (result.httpError) return { state: 'FAIL', detail: result.httpError }
  if (result.success) return { state: 'OK', detail: `success (${result.message || 'action handled'})` }
  const error = String(result.error || 'Unknown failure')
  if (/unknown action/i.test(error)) {
    return { state: 'MISSING', detail: `${error} - deployed code is out of date` }
  }
  // Any other error means the action exists and ran: it rejected the dummy
  // payload for a real reason (auth, validation, not found).
  return { state: 'OK', detail: `action handled -> ${error}` }
}

async function main() {
  const url = findApiUrl()
  const repoVersion = findRepoVersion()

  console.log('SwapShelf backend deployment check')
  console.log(`  endpoint     ${url}`)
  console.log(`  repo version ${repoVersion}`)
  console.log('')

  let deployedVersion = 'unavailable'
  try {
    const response = await fetch(url, { redirect: 'follow' })
    const text = await response.text()
    try {
      const health = JSON.parse(text)
      deployedVersion = health?.data?.version || 'not reported'
    } catch {
      deployedVersion = 'not JSON (Web App access may be restricted)'
    }
  } catch (err) {
    deployedVersion = `unreachable: ${err.message}`
  }
  console.log(`  deployed version ${deployedVersion}`)

  if (deployedVersion !== repoVersion) {
    console.log(
      `  WARNING: live version differs from the repo (${repoVersion}). The backend has not been redeployed.`,
    )
  }
  console.log('')

  const rows = []
  for (const entry of REQUIRED_ACTIONS) {
    let result
    try {
      result = await post(url, { action: entry.action, ...entry.body })
    } catch (err) {
      result = { httpError: err.message }
    }
    rows.push({ action: entry.action, ...classify(result) })
  }

  const width = Math.max(...rows.map((row) => row.action.length))
  for (const row of rows) {
    const label = row.action.padEnd(width)
    console.log(`  ${row.state.padEnd(8)} ${label}  ${row.detail}`)
  }

  const missing = rows.filter((row) => row.state !== 'OK')
  console.log('')
  if (missing.length) {
    console.log(`RESULT: ${missing.length} of ${rows.length} required actions are not live.`)
    console.log('The affected functionality is unavailable until the Apps Script backend is redeployed.')
    console.log('See backend/MIGRATION.md ("Deploying the backend") for the exact steps.')
    process.exitCode = 1
    return
  }

  console.log(`RESULT: all ${rows.length} required wishlist, WhatsApp, chat, and transaction actions are live.`)
}

main().catch((err) => {
  console.error(`Check failed: ${err.message}`)
  process.exitCode = 1
})
