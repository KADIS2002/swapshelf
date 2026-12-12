# SwapShelf WhatsApp connection model

## What changed

SwapShelf no longer runs an internal chat. Readers can choose **BUY** or **EXCHANGE** where the listing supports each. BUY records a WhatsApp contact and opens the owner's number; EXCHANGE first records an offer of 1–3 of the reader's approved, available exchange listings. The owner selects one offered book, then opens WhatsApp with the requester. The transaction itself is arranged on WhatsApp.

Registration, login, profiles, book upload, admin approval, browsing, and auth are unchanged.

## Data preservation

The migration is additive. `migrateConnectionDatabase()` ensures the existing `BOOKS`, `CONNECTIONS`, `MESSAGES`, `NOTIFICATIONS`, `USER_BLOCKS`, `CONVERSATION_REPORTS`, and `CONNECTION_AUDIT` tabs have their required headers, appending only missing columns. It does not alter book statuses or delete/rewrite `USERS`, `BOOKS`, `ORDERS`, `EXCHANGE`, reports, or legacy notification/message records.

WhatsApp contacts reuse the existing `CONNECTIONS` sheet. They are identified by `ConnectionType` = `WHATSAPP_PURCHASE` or `WHATSAPP_EXCHANGE`; the existing deal/chat columns hold the book, owner, interested reader, type, date, and outcome. Owner follow-ups and admin notices reuse `NOTIFICATIONS`. **No new sheet is created.** Older chat/deal rows remain as history and are not imported into the WhatsApp flow.

Multi-book offers use `ConnectionType` = `WHATSAPP_EXCHANGE_OFFER` and the additive `OfferedBookIDs` column, containing a JSON array of 1–3 BookIDs. `SelectedOfferedBookID` stores the owner's single choice. Existing `OfferedBookID` remains populated with the first offered ID and then the owner's selection for compatibility. `migrateConnectionDatabase()` or the live schema guard adds the two columns without changing existing rows. Offer notifications reuse `NOTIFICATIONS` and transition to the existing WhatsApp follow-up after owner selection.

Book moderation notifications also reuse `NOTIFICATIONS`: `ReminderType = BOOK_APPROVAL | BOOK_REJECTION` with `BookID` and `BookTitle` snapshotted so the cover and listing link still work after rejection. The migration appends those two columns when missing.

## WhatsApp contact flow

- `recordWhatsAppConnection` requires a logged-in reader, rejects their own listing, checks the listing type and availability, normalizes the owner's phone to international digits, and returns the `wa.me` URL plus a prefilled message. BUY messages identify the book and ask whether it is still available. It writes one `CONNECTIONS` row and never marks the book Sold or Exchanged.
- `submitWhatsAppExchangeOffer` requires 1–3 unique, available, exchange-listed books owned by the requester, an available exchange listing owned by another user, and a valid owner's WhatsApp number. It stores the offer in one `CONNECTIONS` row, notifies the owner and active admins, and returns a wa.me link containing the requested book and all offered titles. The frontend opens WhatsApp only after the backend confirms the save. No book is reserved.
- `selectWhatsAppExchangeBook` is restricted to the requested book owner, accepts only a book from the stored offer, revalidates both listings and returns a WhatsApp link to the requester's normalized number. The owner can select only one preferred book.
- `confirmWhatsAppDeal` remains the outcome follow-up. Confirming an exchange offer as Exchanged updates both the requested book and the owner's selected offered book. Not completed leaves both available.
- Repeated clicks by the same reader for the same book and same intent reuse the pending row, so the owner/admin are not notified twice. After the owner resolves the follow-up, a later click starts a fresh contact record.
- `getMyConnectionHistory` returns the logged-in reader's contacts (as owner or interested reader), including `MyRole` and `FollowUpPending`.
- `getOwnerContactFollowUps` lists pending owner confirmations.
- `confirmWhatsAppDeal` is restricted to the book owner or an active admin. `SOLD`/`EXCHANGED` update `BOOKS.Status`, remove the book from Browse, keep it in My Listings, and notify the interested reader. `NOT_COMPLETED` keeps the book Available and visible.
- `getAdminConnections` returns the admin connection log and is admin-only.
- The owner can also answer the follow-up from **My Listings** or the **Notifications** page; the admin can answer it from **Admin → WhatsApp connections**.
- `approveBook` and `rejectBook` create a notification for the book owner only (`BOOK_APPROVAL` / `BOOK_REJECTION`). `getMyNotifications` now returns only those two categories plus `WHATSAPP_FOLLOWUP`, newest first, enriched with the current book title, cover, status, and connection status. The interested reader sees the WhatsApp outcome in their Connections history.

Phone normalization accepts a stored Indian 10-digit mobile (`9876543210`), a `+91`/`0091` form, or a deliberately entered international number (8–15 digits). It never guesses a country code for a short/local number, and the owner phone is never exposed in public book payloads — the book detail response only includes `OwnerWhatsAppAvailable`.

## Rollout

The frontend and the backend must be in sync: the Connect via WhatsApp button only works when the deployed Web App contains the WhatsApp actions in this folder.

### Option A - scripted deploy (recommended)

Requires Node 20+ and a Google account that owns the Apps Script project.

1. Enable the Apps Script API once: https://script.google.com/home/usersettings
2. Log in once (opens a browser window):

   ```
   npx --yes @google/clasp@3.4.1 login
   ```

3. Deploy with the script ID of the project behind the Web App URL (Apps Script editor → Project Settings → Script ID):

   ```
   npm run deploy:backend -- -ScriptId <SCRIPT_ID>
   ```

   The first run stores the binding in `.clasp.json` (git-ignored). Later runs only need `npm run deploy:backend`.

   The script pushes `Code.gs`, `Connections.gs`, `WhatsApp.gs`, `Exchange.gs`, and `appsscript.json`, creates a new version, and **updates the existing deployment** so the `/exec` URL in `src/api/client.js` keeps working. It then verifies the live API. The repository `.claspignore` keeps the paste-ready `backend/dist/SwapShelf.gs` bundle out of `clasp push`, so functions are never uploaded twice.

`backend/appsscript.json` declares Web App access “Anyone” and time zone `Asia/Kolkata`. Timestamps are written with the script time zone, so if the existing project uses a different one, change `timeZone` in that file to match (Apps Script editor → Project Settings → Time zone) before deploying.

4. Run `migrateConnectionDatabase()` once from the Apps Script editor if the connection sheets do not exist yet. It only creates missing connection-related sheets and appends missing headers. The WhatsApp write actions also run an additive header guard on first use, so a missed manual migration cannot silently drop `BookTitle`, `ReminderType`, or notification metadata; running the migration is still recommended.

### Option C - paste one file (no tools)

`npm run build:backend` concatenates the four source files (`Exchange.gs`, `Connections.gs`, `WhatsApp.gs`, `Code.gs`) into `backend/dist/SwapShelf.gs` and fails if any function or global is declared twice (Apps Script would silently let the last one win). Paste that whole file over the existing `Code.gs`, keep the separate `.gs` files deleted or unchanged (the bundle already contains them), run `migrateConnectionDatabase()`, then deploy a new version of the existing deployment.

### Tests before deploying

```
npm run test:backend     # 21 checks against real Code.gs/Connections.gs/WhatsApp.gs/Exchange.gs
npm run build:backend    # single-file build
$env:BACKEND_BUNDLE='1'; npm run test:backend   # same suite against the bundle
```

The suite loads the real backend into a VM with an in-memory Google Sheets fake and drives every call through `doPost`. It covers BUY WhatsApp contacts, exchange offers with 1–3 books, stale-book availability checks, owner-only selection, international phone normalization, duplicate prevention, Sold/Exchanged/Not-completed outcomes, approval/rejection owner notifications, notification retrieval, admin connection history, book approval/browse filtering, and the additive migration.

### Option B - manual deploy

1. Copy `Code.gs`, `Connections.gs`, `WhatsApp.gs`, and `Exchange.gs` into the existing Apps Script project (or paste `backend/dist/SwapShelf.gs` from Option C).
2. Run `migrateConnectionDatabase()` once from the editor.
3. Deploy → **Manage deployments** → edit the existing deployment (pencil) → Version: **New version** → Deploy. Do not create a new deployment: a new deployment gets a new URL and the published frontend would still call the old one.
4. Publish the updated Vite frontend (`npm run build`).

## Verify the deployment

Run the checker:

```
npm run check:backend
```

It reads the API URL from `src/api/client.js`, compares the live `CONFIG.VERSION` with `backend/Code.gs`, and probes the WhatsApp connection actions plus the retained legacy transaction actions.

Expected result once the backend is live (version `3.7.0`):

```
  deployed version 3.7.0
  OK       recordWhatsAppConnection  action handled -> Authentication required
  OK       getMyConnectionHistory    action handled -> Authentication required
  OK       confirmWhatsAppDeal       action handled -> Authentication required
  ...
RESULT: all 20 required WhatsApp, chat, and transaction actions are live.
```

While the deployment is stale it reports `Unknown action: ...` for the new actions, which is exactly the condition that makes the UI show that WhatsApp connections are not enabled on the server yet.

### Troubleshooting "WhatsApp connections are not enabled on the server yet"

That message is shown by `src/pages/BookDetail.jsx` only when the live API answers `Unknown action: recordWhatsAppConnection`, meaning the source code has the feature but the **deployment** serving `/exec` does not. It is not an authentication or phone-number error. Fix it by redeploying the existing deployment:

```
npm run test:backend
npm run build:backend
npm run build
npm run deploy:backend
npm run check:backend
```

`deploy:backend` prints the live version and every action it probes. It must end with `RESULT: all 20 required WhatsApp, chat, and transaction actions are live.` Confirm the deployment list shows a new version on the same deployment ID as the URL in `src/api/client.js`; do not create a second deployment.

## Legacy notes

The old chat/deal routes (`startBookConversation`, `sendMessage`, `getMessages`, `initiateBookDeal`, `respondToBookDeal`, `updateReservedDealStatus`, buyer confirmations, and admin transaction review) still exist in the backend so historical `CONNECTIONS`/`MESSAGES` rows remain readable, but no frontend route or navigation entry uses them. `MESSAGES` still stores `MessageID, ConnectionID, SenderID, ReceiverID, Message, CreatedAt, IsRead`; older rows that used `MessageText` remain readable.

Reservation reminders for old reserved deals continue to write to `NOTIFICATIONS` through the existing hourly trigger and never change a book's status. New WhatsApp contacts do not reserve books, and their only follow-up is the owner's Sold / Exchanged / Deal-not-completed answer, which is stored on the same `CONNECTIONS` row and in `CONNECTION_AUDIT`.

Legacy order and central-exchange API routes are no longer exposed. Their sheets and implementation files remain in place for historical preservation. Admin book moderation, user management, reports, and the admin transaction log remain available.
