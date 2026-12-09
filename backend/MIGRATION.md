# SwapShelf connection model migration

## Data preservation

The connection migration is additive. `migrateConnectionDatabase()` creates the `CONNECTIONS`, `MESSAGES`, `NOTIFICATIONS`, `USER_BLOCKS`, `CONVERSATION_REPORTS`, and `CONNECTION_AUDIT` tabs and appends only missing headers. It does not alter book statuses or delete/rewrite `USERS`, `BOOKS`, `ORDERS`, `EXCHANGE`, reports, or legacy notification/message records. Existing transaction rows remain historical records and are not imported as chat connections. The older `CONNECTION_MESSAGES` and `EXCHANGE_NOTIFICATIONS` tabs are retained as legacy data.

## Rollout

1. Copy `Connections.gs` into the existing Apps Script project alongside `Code.gs` and `Exchange.gs`.
2. Run `migrateConnectionDatabase()` once from the Apps Script editor. It only creates missing connection-related sheets and appends missing headers.
3. Deploy a new version of the existing Apps Script web app. Keep the existing spreadsheet and deployment URL.
4. Publish the updated Vite frontend using the existing API URL.

New sale enquiries and exchange requests write only to `CONNECTIONS`. Messages write only to `MESSAGES`. Only the current owner of the requested book can accept or reject a pending request. Chat read/write actions recheck that the caller is one of the two participants and the connection is accepted.

Legacy order and central-exchange API routes are no longer exposed. Their sheets and implementation files remain in place for historical preservation. Admin book moderation and user management remain available.
