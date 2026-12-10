# SwapShelf connection model migration

## Data preservation

The connection migration is additive. `migrateConnectionDatabase()` creates the `CONNECTIONS`, `MESSAGES`, `NOTIFICATIONS`, `USER_BLOCKS`, `CONVERSATION_REPORTS`, and `CONNECTION_AUDIT` tabs and appends only missing headers. It does not alter book statuses or delete/rewrite `USERS`, `BOOKS`, `ORDERS`, `EXCHANGE`, reports, or legacy notification/message records. Existing transaction rows remain historical records and are not imported as chat connections. The older `CONNECTION_MESSAGES` and `EXCHANGE_NOTIFICATIONS` tabs are retained as legacy data.

## Rollout

The frontend and the backend must be in sync: the Buy / Exchange buttons only work when the deployed Web App contains the connection actions in this folder.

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

   The script pushes `Code.gs`, `Connections.gs`, `Exchange.gs`, and `appsscript.json`, creates a new version, and **updates the existing deployment** so the `/exec` URL in `src/api/client.js` keeps working. It then verifies the live API.

`backend/appsscript.json` declares Web App access “Anyone” and time zone `Asia/Kolkata`. Timestamps are written with the script time zone, so if the existing project uses a different one, change `timeZone` in that file to match (Apps Script editor → Project Settings → Time zone) before deploying.

4. Run `migrateConnectionDatabase()` once from the Apps Script editor if the connection sheets do not exist yet. It only creates missing connection-related sheets and appends missing headers.

### Option C - paste one file (no tools)

`npm run build:backend` concatenates the three source files into `backend/dist/SwapShelf.gs` and fails if any function or global is declared twice (Apps Script would silently let the last one win). Paste that whole file over the existing `Code.gs`, keep `Connections.gs` / `Exchange.gs` deleted or unchanged (the bundle already contains them), run `migrateConnectionDatabase()`, then deploy a new version of the existing deployment.

### Tests before deploying

```
npm run test:backend     # 41 checks against real Code.gs/Connections.gs/Exchange.gs
npm run build:backend    # single-file build
$env:BACKEND_BUNDLE='1'; npm run test:backend   # same suite against the bundle
```

The suite loads the real backend into a VM with an in-memory Google Sheets fake and drives every call through `doPost`, covering BUY/EXCHANGE creation, reuse, validation, auth, messaging, conversation list fields and cross-user isolation.

### Option B - manual deploy

1. Copy `Code.gs`, `Connections.gs`, and `Exchange.gs` into the existing Apps Script project (or paste `backend/dist/SwapShelf.gs` from Option C).
2. Run `migrateConnectionDatabase()` once from the editor.
3. Deploy → **Manage deployments** → edit the existing deployment (pencil) → Version: **New version** → Deploy. Do not create a new deployment: a new deployment gets a new URL and the published frontend would still call the old one.
4. Publish the updated Vite frontend (`npm run build`).

## Verify the deployment

Run the checker:

```
npm run check:backend
```

It reads the API URL from `src/api/client.js`, compares the live `CONFIG.VERSION` with `backend/Code.gs`, and probes every chat action.

Expected result once the backend is live:

```
  deployed version 3.2.0
  OK       startBookConversation  action handled -> Authentication required
  OK       getMyConversations     action handled -> Authentication required
  ...
RESULT: all 5 chat actions are live. Buy / Exchange can open a chat.
```

While the deployment is stale it reports `deployed version 1.0.0` and `Unknown action: ...` for all five actions, which is exactly the condition that makes the UI show “Chat is not enabled on the server yet”.

New interactions write only to `CONNECTIONS`. Messages write only to `MESSAGES`. Clicking **BUY THIS BOOK** or **REQUEST EXCHANGE** calls `startBookConversation`, which opens an accepted private conversation immediately (creating it on first use and reusing the existing thread between the same two users for the same book, updating its intent to the button clicked). Chat read/write actions recheck that the caller is one of the two participants and the connection is accepted. Book availability is controlled by the owner through the listing editor; contacting an owner never changes it automatically.

`MESSAGES` stores `MessageID, ConnectionID, SenderID, ReceiverID, Message, CreatedAt, IsRead`. Rows from an older sheet that used a `MessageText` column are still read correctly, and the migration appends the `Message` column without deleting the old one. The API returns both `Message` and `MessageText` for older frontend builds.

Legacy order and central-exchange API routes are no longer exposed. Their sheets and implementation files remain in place for historical preservation. Admin book moderation and user management remain available.
