/**
 * ============================================================================
 *  SWAP SHELF - CENTRAL EXCHANGE SYSTEM  -  Exchange.gs
 *
 *  Workflow:
 *    PENDING_OWNER_APPROVAL -> PENDING_ADMIN_APPROVAL -> APPROVED_AWAITING_INBOUND_PICKUP
 *    -> incoming couriers -> centre receipt -> inspection -> READY_FOR_OUTBOUND_DISPATCH
 *    -> outbound couriers -> delivery -> both users confirm -> COMPLETED
 *
 *  Rules enforced here:
 *    - no direct user-to-user exchange, no meetings
 *    - users never see each other's addresses
 *    - only admins book/record couriers and inspections
 *    - every transition is validated server-side
 *    - books are reserved per exchange (BOOKS.ReservedExchangeID)
 * ============================================================================
 */

/* ───────────────────── STATUS MODEL ───────────────────── */

var EXCHANGE_TRANSITIONS = {
  PENDING_OWNER_APPROVAL: ['PENDING_ADMIN_APPROVAL', 'REJECTED_BY_OWNER', 'CANCELLED'],
  PENDING_ADMIN_APPROVAL: ['APPROVED_AWAITING_INBOUND_PICKUP', 'REJECTED_BY_ADMIN', 'CANCELLED'],
  APPROVED_AWAITING_INBOUND_PICKUP: [
    'INBOUND_PARTIALLY_COLLECTED', 'INBOUND_IN_TRANSIT', 'INBOUND_PARTIALLY_RECEIVED',
    'BOTH_RECEIVED_AT_CENTRE', 'DISPUTED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  INBOUND_PARTIALLY_COLLECTED: [
    'INBOUND_IN_TRANSIT', 'INBOUND_PARTIALLY_RECEIVED', 'BOTH_RECEIVED_AT_CENTRE',
    'DISPUTED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  INBOUND_IN_TRANSIT: [
    'INBOUND_PARTIALLY_RECEIVED', 'BOTH_RECEIVED_AT_CENTRE',
    'DISPUTED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  INBOUND_PARTIALLY_RECEIVED: [
    'BOTH_RECEIVED_AT_CENTRE', 'UNDER_INSPECTION', 'DISPUTED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  BOTH_RECEIVED_AT_CENTRE: [
    'UNDER_INSPECTION', 'INSPECTION_HOLD', 'INSPECTION_REJECTED',
    'READY_FOR_OUTBOUND_DISPATCH', 'DISPUTED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  UNDER_INSPECTION: [
    'BOTH_RECEIVED_AT_CENTRE', 'INSPECTION_HOLD', 'INSPECTION_REJECTED',
    'READY_FOR_OUTBOUND_DISPATCH', 'DISPUTED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  INSPECTION_HOLD: [
    'UNDER_INSPECTION', 'INSPECTION_REJECTED', 'READY_FOR_OUTBOUND_DISPATCH',
    'DISPUTED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  INSPECTION_REJECTED: [
    'UNDER_INSPECTION', 'RETURN_IN_PROGRESS', 'DISPUTED', 'CANCELLED'
  ],
  READY_FOR_OUTBOUND_DISPATCH: [
    'OUTBOUND_PARTIALLY_DISPATCHED', 'OUTBOUND_BOTH_DISPATCHED',
    'PARTIALLY_DELIVERED', 'AWAITING_USER_CONFIRMATION',
    'DISPUTED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  OUTBOUND_PARTIALLY_DISPATCHED: [
    'OUTBOUND_BOTH_DISPATCHED', 'PARTIALLY_DELIVERED', 'AWAITING_USER_CONFIRMATION',
    'DISPUTED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  OUTBOUND_BOTH_DISPATCHED: [
    'PARTIALLY_DELIVERED', 'AWAITING_USER_CONFIRMATION', 'DISPUTED', 'RETURN_IN_PROGRESS'
  ],
  PARTIALLY_DELIVERED: [
    'AWAITING_USER_CONFIRMATION', 'DISPUTED', 'UNDER_INVESTIGATION', 'RETURN_IN_PROGRESS'
  ],
  AWAITING_USER_CONFIRMATION: [
    'COMPLETED', 'DISPUTED', 'UNDER_INVESTIGATION', 'RETURN_IN_PROGRESS'
  ],
  DISPUTED: [
    'UNDER_INVESTIGATION', 'RESOLVED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  UNDER_INVESTIGATION: [
    'DISPUTED', 'RESOLVED', 'CANCELLED', 'RETURN_IN_PROGRESS'
  ],
  RETURN_IN_PROGRESS: ['RESOLVED', 'CANCELLED', 'COMPLETED'],
  RESOLVED: ['COMPLETED', 'CANCELLED'],
  REJECTED_BY_OWNER: [],
  REJECTED_BY_ADMIN: [],
  CANCELLED: [],
  COMPLETED: []
};

function isTerminalExchangeStatus_(status) {
  return [
    EXCHANGE_STATUS.REJECTED_BY_OWNER,
    EXCHANGE_STATUS.REJECTED_BY_ADMIN,
    EXCHANGE_STATUS.CANCELLED,
    EXCHANGE_STATUS.COMPLETED
  ].indexOf(status) > -1;
}

function normalizeExchangeStatus_(x) {
  var raw = (x && typeof x === 'object') ? (x.ExchangeStatus || x.Status) : x;
  var s = String(raw || '').trim();
  if (!s) return EXCHANGE_STATUS.PENDING_OWNER_APPROVAL;

  var legacy = {
    'pending': EXCHANGE_STATUS.PENDING_OWNER_APPROVAL,
    'approved': EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
    'rejected': EXCHANGE_STATUS.REJECTED_BY_ADMIN,
    'cancelled': EXCHANGE_STATUS.CANCELLED
  };
  var lower = s.toLowerCase();
  if (legacy[lower]) return legacy[lower];

  var upper = s.toUpperCase();
  return Object.prototype.hasOwnProperty.call(EXCHANGE_STATUS, upper) ? upper : s;
}

function exchangeStatus_(x) {
  return normalizeExchangeStatus_(x.ExchangeStatus || x.Status);
}

function assertExchangeTransition_(from, to) {
  if (from === to) return;
  if (to === EXCHANGE_STATUS.CANCELLED && !isTerminalExchangeStatus_(from)) return;
  if (to === EXCHANGE_STATUS.DISPUTED && !isTerminalExchangeStatus_(from) && from !== EXCHANGE_STATUS.DISPUTED) return;
  var allowed = EXCHANGE_TRANSITIONS[from] || [];
  if (allowed.indexOf(to) === -1) {
    fail_('Cannot change exchange from ' + from + ' to ' + to, 409);
  }
}

function logExchange_(exchangeId, actor, action, previousStatus, newStatus, details) {
  try {
    appendRecord_(SHEET.AUDIT, {
      LogID: generateID('LG'),
      ExchangeID: exchangeId || '',
      ActorID: actor && actor.UserID ? actor.UserID : 'SYSTEM',
      ActorRole: actor && actor.Role ? actor.Role : 'System',
      Action: action || '',
      PreviousStatus: previousStatus || '',
      NewStatus: newStatus || '',
      Details: details ? (typeof details === 'string' ? details : JSON.stringify(details)) : '',
      Timestamp: nowStamp_()
    });
  } catch (e) {
    console.error('Audit log failed: ' + e);
  }
}

function applyExchangeStatus_(ex, next, actor, action, details, extra) {
  var from = exchangeStatus_(ex);
  assertExchangeTransition_(from, next);

  var changes = {};
  Object.keys(extra || {}).forEach(function (k) { changes[k] = extra[k]; });
  changes.Status = next;
  changes.ExchangeStatus = next;
  changes.UpdatedAt = nowStamp_();

  updateRecord_(SHEET.EXCHANGE, ex._row, changes);
  Object.keys(changes).forEach(function (k) { ex[k] = changes[k]; });

  if (from !== next) {
    logExchange_(ex.ExchangeID, actor, action || 'STATUS_CHANGE', from, next, details);
    try { notifyExchangeStatusChange_(ex, from, next, details); }
    catch (notificationError) { console.error('Exchange outcome notification failed: ' + notificationError); }
  }
  return next;
}

function getExchangeOrFail_(id) {
  id = str_(id, 'Exchange ID', { required: true, max: 30 });
  var ex = getSheetData(SHEET.EXCHANGE).filter(function (x) { return sameExchangeId_(x.ExchangeID, id); })[0];
  if (!ex) fail_('Exchange not found', 404);
  return ex;
}

// IDs are text in the sheets, but older sheets and Apps Script value coercion
// can return mixed primitive types. Compare canonical strings at every
// participant/ownership boundary so a valid record is never hidden by type.
function sameExchangeId_(a, b) {
  return String(a === undefined || a === null ? '' : a).trim() ===
    String(b === undefined || b === null ? '' : b).trim();
}

function isParticipant_(ex, userId) {
  return sameExchangeId_(ex.OfferedByUserID, userId) || sameExchangeId_(ex.WantedFromUserID, userId);
}

function exchangeRole_(ex, userId) {
  if (sameExchangeId_(ex.OfferedByUserID, userId)) return 'Requester';
  if (sameExchangeId_(ex.WantedFromUserID, userId)) return 'Owner';
  return null;
}

function otherPartyId_(ex, userId) {
  return ex.OfferedByUserID === userId ? ex.WantedFromUserID : ex.OfferedByUserID;
}

function hasActiveOrder_(bookId) {
  return getSheetData(SHEET.ORDERS).some(function (o) {
    return o.BookID === bookId &&
      (o.OrderStatus === ORDER_STATUS.PENDING || o.OrderStatus === ORDER_STATUS.CONFIRMED);
  });
}

function isExchangeActive_(x) {
  return !isTerminalExchangeStatus_(exchangeStatus_(x));
}

function sharesExchangeBooks_(a, b) {
  return [a.OfferedBookID, a.WantedBookID].some(function (id) {
    return id === b.OfferedBookID || id === b.WantedBookID;
  });
}

/* ───────────────────── NOTIFICATIONS ───────────────────── */

// Legacy exchange notifications remain in their original sheet. New connection
// notifications are written to NOTIFICATIONS by notifyConnection_().
function notify_(userId, exchangeId, title, message, type, connectionId) {
  if (!userId) return;
  try {
    appendRecord_(SHEET.LEGACY_NOTIFICATIONS, {
      NotificationID: generateID('NT'),
      UserID: userId,
      ExchangeID: exchangeId || '',
      ConnectionID: connectionId || '',
      Title: String(title || '').slice(0, 140),
      Message: String(message || '').slice(0, 600),
      Type: type || 'INFO',
      IsRead: 'No',
      CreatedAt: nowStamp_()
    });
  } catch (e) {
    console.error('Notification failed: ' + e);
  }
}

function notifyAdmins_(exchangeId, title, message, type) {
  var admins = getSheetData(SHEET.USERS).filter(function (u) {
    return u.Role === ROLE.ADMIN && u.Status === 'Active';
  });
  admins.forEach(function (a) { notify_(a.UserID, exchangeId, title, message, type || 'ACTION'); });
}

function notifyBoth_(ex, title, message, type) {
  notify_(ex.OfferedByUserID, ex.ExchangeID, title, message, type);
  notify_(ex.WantedFromUserID, ex.ExchangeID, title, message, type);
}

// Deliver key exchange outcomes through the active notifications API as well
// as the legacy exchange sheet. The event key is stable per exchange/status,
// so repeated status writes cannot create duplicate user-facing notices.
function notifyExchangeStatusChange_(ex, from, next, details) {
  var event = '', title = '', type = 'INFO', recipients = [];
  if (from === EXCHANGE_STATUS.PENDING_OWNER_APPROVAL && next === EXCHANGE_STATUS.PENDING_ADMIN_APPROVAL) {
    event = 'EXCHANGE_ACCEPTED';
    title = 'Exchange request accepted';
    type = 'SUCCESS';
    recipients = [ex.OfferedByUserID, ex.WantedFromUserID];
  } else if (next === EXCHANGE_STATUS.REJECTED_BY_OWNER) {
    event = 'EXCHANGE_REJECTED_BY_OWNER';
    title = 'Exchange request rejected';
    type = 'WARNING';
    recipients = [ex.OfferedByUserID];
  } else if (next === EXCHANGE_STATUS.REJECTED_BY_ADMIN) {
    event = 'EXCHANGE_REJECTED_BY_ADMIN';
    title = 'Exchange request rejected';
    type = 'WARNING';
    recipients = [ex.OfferedByUserID, ex.WantedFromUserID];
  } else if (next === EXCHANGE_STATUS.COMPLETED) {
    event = 'EXCHANGE_COMPLETED';
    title = 'Exchange completed';
    type = 'SUCCESS';
    recipients = [ex.OfferedByUserID, ex.WantedFromUserID];
  } else if (next === EXCHANGE_STATUS.CANCELLED) {
    event = 'EXCHANGE_CANCELLED';
    title = 'Exchange cancelled';
    type = 'WARNING';
    recipients = [ex.OfferedByUserID, ex.WantedFromUserID];
  } else if (next === EXCHANGE_STATUS.INSPECTION_REJECTED) {
    event = 'EXCHANGE_INSPECTION_REJECTED';
    title = 'Exchange inspection rejected';
    type = 'WARNING';
    recipients = [ex.OfferedByUserID, ex.WantedFromUserID];
  } else if (next === EXCHANGE_STATUS.RETURN_IN_PROGRESS) {
    event = 'EXCHANGE_RETURN_IN_PROGRESS';
    title = 'Exchange return started';
    type = 'WARNING';
    recipients = [ex.OfferedByUserID, ex.WantedFromUserID];
  }
  if (!event) return;

  ensureWhatsAppSchema_();
  var offered = getSheetData(SHEET.BOOKS).filter(function (b) { return sameExchangeId_(b.BookID, ex.OfferedBookID); })[0];
  var wanted = getSheetData(SHEET.BOOKS).filter(function (b) { return sameExchangeId_(b.BookID, ex.WantedBookID); })[0];
  var offeredTitle = offered ? offered.Title : ex.OfferedBookID;
  var wantedTitle = wanted ? wanted.Title : ex.WantedBookID;
  var message = 'Exchange ' + ex.ExchangeID + ' status: ' + next + '. Requested book: "' + wantedTitle + '" (' + ex.WantedBookID + '); offered book: "' + offeredTitle + '" (' + ex.OfferedBookID + ').';
  if (details) message += ' Details: ' + String(details);

  recipients.forEach(function (userId) {
    if (!userId) return;
    var duplicate = getSheetData(SHEET.NOTIFICATIONS).some(function (n) {
      return sameExchangeId_(n.UserID, userId) &&
        sameExchangeId_(n.ReminderDealID, ex.ExchangeID) &&
        String(n.ReminderType || '') === event;
    });
    if (duplicate) return;
    appendRecord_(SHEET.NOTIFICATIONS, {
      NotificationID: generateID('N'), UserID: userId, ConnectionID: '',
      Title: title, Message: message, Type: type, IsRead: 'No', CreatedAt: nowStamp_(),
      ReminderDealID: ex.ExchangeID, ReminderType: event, DeliveryStatus: 'DELIVERED',
      BookID: ex.WantedBookID || '', BookTitle: wantedTitle || ''
    });
  });
}

/* ───────────────────── BOOK ELIGIBILITY / RESERVATION ───────────────────── */

function assertExchangeBookEligible_(book, label) {
  if (!book) fail_(label + ' no longer exists');
  if (book.ReservedExchangeID) fail_(label + ' is already reserved for another exchange');
  if (book.Status !== BOOK_STATUS.AVAILABLE) fail_(label + ' is not available for exchange');
  if (!isExchangeable_(book.ListingType)) fail_(label + ' is not listed for exchange');
  if (hasActiveOrder_(book.BookID)) fail_(label + ' has an order in progress');
}

function reserveExchangeBooks_(ex) {
  var offered = getBookOrFail_(ex.OfferedBookID);
  var wanted = getBookOrFail_(ex.WantedBookID);

  assertExchangeBookEligible_(offered, 'Offered book');
  assertExchangeBookEligible_(wanted, 'Requested book');

  updateRecord_(SHEET.BOOKS, offered._row, {
    Status: BOOK_STATUS.EXCHANGE_RESERVED,
    ReservedExchangeID: ex.ExchangeID
  });
  updateRecord_(SHEET.BOOKS, wanted._row, {
    Status: BOOK_STATUS.EXCHANGE_RESERVED,
    ReservedExchangeID: ex.ExchangeID
  });
}

function releaseExchangeReservations_(exchangeId) {
  getSheetData(SHEET.BOOKS).forEach(function (b) {
    if (b.ReservedExchangeID && b.ReservedExchangeID === exchangeId) {
      updateRecord_(SHEET.BOOKS, b._row, {
        Status: BOOK_STATUS.AVAILABLE,
        ReservedExchangeID: ''
      });
    }
  });
}

function cancelConflictingExchanges_(ex, actor) {
  getSheetData(SHEET.EXCHANGE).forEach(function (other) {
    if (other.ExchangeID === ex.ExchangeID) return;
    if (!isExchangeActive_(other)) return;
    if (!sharesExchangeBooks_(other, ex)) return;

    var from = exchangeStatus_(other);
    try {
      applyExchangeStatus_(other, EXCHANGE_STATUS.CANCELLED, actor, 'AUTO_CANCELLED_CONFLICT',
        'Another exchange reserved one of these books', { AdminReason: 'Automatically cancelled: book reserved by another exchange.' });
      notifyBoth_(other, 'Exchange cancelled',
        'Exchange ' + other.ExchangeID + ' was cancelled because one of the books was reserved by another exchange.', 'WARNING');
    } catch (e) {
      console.error('Could not cancel conflicting exchange ' + other.ExchangeID + ' (' + from + '): ' + e);
    }
  });
}

function cancelExchangesForBook_(bookId, actor, reason) {
  getSheetData(SHEET.EXCHANGE).forEach(function (x) {
    if (!isExchangeActive_(x)) return;
    if (x.OfferedBookID !== bookId && x.WantedBookID !== bookId) return;
    if (x.ReservedExchangeID === x.ExchangeID) { /* no-op, kept for clarity */ }
    try {
      releaseExchangeReservations_(x.ExchangeID);
      applyExchangeStatus_(x, EXCHANGE_STATUS.CANCELLED, actor, 'CANCELLED_BOOK_REMOVED', reason || 'A book in this exchange was removed');
      notifyBoth_(x, 'Exchange cancelled',
        'Exchange ' + x.ExchangeID + ' was cancelled because one of the books was removed from SwapShelf.', 'WARNING');
    } catch (e) {
      console.error('Could not cancel exchange ' + x.ExchangeID + ': ' + e);
    }
  });
}

/* ───────────────────── CREATE / LIST / OWNER APPROVAL ───────────────────── */

function createExchange(p) {
  var user = validateUser(p);
  var offeredId = str_(p.offeredBookId, 'Offered book ID', { required: true, max: 30 });
  var wantedId = str_(p.wantedBookId, 'Wanted book ID', { required: true, max: 30 });
  if (offeredId === wantedId) fail_('Choose two different books');
  var message = str_(p.message, 'Message', { max: 300 }) || 'Would you like to exchange?';

  var offered = getBookOrFail_(offeredId);
  var wanted = getBookOrFail_(wantedId);

  if (!sameExchangeId_(offered.SellerID, user.UserID)) fail_('You can only offer your own books', 403);
  if (sameExchangeId_(wanted.SellerID, user.UserID)) fail_('You cannot request your own book');
  assertExchangeBookEligible_(offered, 'Your offered book');
  assertExchangeBookEligible_(wanted, 'The requested book');

  var duplicate = getSheetData(SHEET.EXCHANGE).some(function (x) {
    if (!isExchangeActive_(x)) return false;
    var pair = [x.OfferedBookID, x.WantedBookID];
    return pair.indexOf(offeredId) > -1 && pair.indexOf(wantedId) > -1;
  });
  if (duplicate) fail_('You already have an active request for this exchange', 409);

  var ex = {
    ExchangeID: generateID('E'),
    OfferedBookID: offeredId,
    OfferedByUserID: user.UserID,
    WantedBookID: wantedId,
    WantedFromUserID: wanted.SellerID,
    Date: today_(),
    Message: message,
    Status: EXCHANGE_STATUS.PENDING_OWNER_APPROVAL,
    ExchangeStatus: EXCHANGE_STATUS.PENDING_OWNER_APPROVAL,
    OwnerResponse: 'PENDING',
    AdminResponse: 'PENDING',
    RequesterConfirmed: 'No',
    OwnerConfirmed: 'No',
    UpdatedAt: nowStamp_()
  };
  console.log('[Exchange] createExchange received', JSON.stringify({
    authenticatedUserId: user.UserID,
    offeredBookId: offeredId,
    offeredOwnerId: offered.SellerID,
    wantedBookId: wantedId,
    wantedOwnerId: wanted.SellerID
  }));
  appendRecord_(SHEET.EXCHANGE, ex);
  var persisted = getSheetData(SHEET.EXCHANGE).filter(function (row) {
    return sameExchangeId_(row.ExchangeID, ex.ExchangeID);
  })[0];
  if (!persisted || !sameExchangeId_(persisted.OfferedByUserID, user.UserID) ||
      !sameExchangeId_(persisted.WantedFromUserID, wanted.SellerID)) {
    fail_('Exchange request could not be verified in the EXCHANGE sheet', 500);
  }
  console.log('[Exchange] createExchange persisted', JSON.stringify({
    exchangeId: ex.ExchangeID,
    offeredBookId: ex.OfferedBookID,
    wantedBookId: ex.WantedBookID,
    offeredByUserId: ex.OfferedByUserID,
    wantedFromUserId: ex.WantedFromUserID,
    status: ex.Status
  }));
  logExchange_(ex.ExchangeID, user, 'CREATED', '', EXCHANGE_STATUS.PENDING_OWNER_APPROVAL,
    'Requested ' + wanted.Title + ' by offering ' + offered.Title);

  notify_(ex.WantedFromUserID, ex.ExchangeID, 'New exchange request',
    user.Name + ' requested "' + wanted.Title + '" for "' + offered.Title +
      '" (Exchange ' + ex.ExchangeID + '). Review it in My Exchanges under Received Requests.', 'ACTION');
  notify_(ex.OfferedByUserID, ex.ExchangeID, 'Exchange request sent',
    'Your request to exchange "' + wanted.Title + '" was sent to the owner. No direct meeting is needed - SwapShelf handles courier delivery.', 'SUCCESS');

  return { message: 'Exchange request sent. The book owner will review it.', data: stripRow_(ex) };
}

function enrichExchange_(x, books, users) {
  var out = stripRow_(x);
  var status = exchangeStatus_(x);
  out.Status = status;
  out.ExchangeStatus = status;

  var o = books[x.OfferedBookID], w = books[x.WantedBookID];
  var a = users[x.OfferedByUserID], b = users[x.WantedFromUserID];

  out.OfferedBookTitle = o ? o.Title : '(deleted book)';
  out.OfferedBookAuthor = o ? o.Author : '';
  out.OfferedBookImage = o ? o.ImageURL : '';
  out.OfferedBookCondition = o ? o.Condition : '';
  out.OfferedBookCategory = o ? o.Category : '';
  out.OfferedBookStatus = o ? o.Status : '';
  out.OfferedBookListingType = o ? o.ListingType : '';
  out.OfferedBookPrice = o ? (Number(o.Price) || 0) : 0;

  out.WantedBookTitle = w ? w.Title : '(deleted book)';
  out.WantedBookAuthor = w ? w.Author : '';
  out.WantedBookImage = w ? w.ImageURL : '';
  out.WantedBookCondition = w ? w.Condition : '';
  out.WantedBookCategory = w ? w.Category : '';
  out.WantedBookStatus = w ? w.Status : '';
  out.WantedBookListingType = w ? w.ListingType : '';
  out.WantedBookPrice = w ? (Number(w.Price) || 0) : 0;

  out.OfferedByName = a ? a.Name : 'Unknown';
  out.WantedFromName = b ? b.Name : 'Unknown';
  out.OfferedByDistrict = a ? a.District : '';
  out.WantedFromDistrict = b ? b.District : '';
  out.RequesterName = a ? a.Name : 'Unknown';
  out.OwnerName = b ? b.Name : 'Unknown';
  return out;
}

function myInboundLeg_(ex, userId) {
  if (ex.OfferedByUserID === userId) return 'OUTBOUND_A'; // requester receives the wanted book
  if (ex.WantedFromUserID === userId) return 'OUTBOUND_B'; // owner receives the offered book
  return '';
}

function myOutboundLeg_(ex, userId) {
  if (ex.OfferedByUserID === userId) return 'INBOUND_A';
  if (ex.WantedFromUserID === userId) return 'INBOUND_B';
  return '';
}

function enrichExchangeForUser_(x, user, books, users, shipments, addressRows, inspections) {
  var out = enrichExchange_(x, books, users);
  var status = out.Status;
  var role = exchangeRole_(x, user.UserID);

  out.Direction = role === 'Requester' ? 'Sent' : 'Received';
  out.MyRole = role;
  out.CounterpartName = role === 'Requester' ? out.OwnerName : out.RequesterName;
  out.CounterpartDistrict = role === 'Requester' ? out.WantedFromDistrict : out.OfferedByDistrict;

  out.RequesterConfirmedFlag = isYes_(x.RequesterConfirmed);
  out.OwnerConfirmedFlag = isYes_(x.OwnerConfirmed);
  out.BothConfirmedFlag = out.RequesterConfirmedFlag && out.OwnerConfirmedFlag;
  out.MyConfirmedFlag = role === 'Requester' ? out.RequesterConfirmedFlag : out.OwnerConfirmedFlag;

  var safe = (shipments || []).map(safeShipment_);
  out.Shipments = safe;

  var myInbound = safe.filter(function (s) { return s.ShipmentLeg === myInboundLeg_(ex, user.UserID); })[0] || null;
  var myOutbound = safe.filter(function (s) { return s.ShipmentLeg === myOutboundLeg_(ex, user.UserID); })[0] || null;
  out.MyInboundShipment = myInbound;
  out.MyOutboundShipment = myOutbound;

  var address = (addressRows || []).filter(function (a) { return a.UserID === user.UserID; })[0] || null;
  out.AddressSubmitted = !!address;
  var inboundBooked = !!(myOutbound && (
    myOutbound.BookingReference || myOutbound.TrackingNumber ||
    (myOutbound.ShipmentStatus && myOutbound.ShipmentStatus !== 'Booked')
  ));
  out.AddressLocked = inboundBooked;

  var canTakePart = role && !isTerminalExchangeStatus_(status);
  out.CanRespondAsOwner = role === 'Owner' && status === EXCHANGE_STATUS.PENDING_OWNER_APPROVAL;

  var confirmable = [
    EXCHANGE_STATUS.OUTBOUND_BOTH_DISPATCHED,
    EXCHANGE_STATUS.PARTIALLY_DELIVERED,
    EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION
  ].indexOf(status) > -1;
  out.CanConfirmReceipt = !!(
    canTakePart && !out.MyConfirmedFlag && confirmable &&
    myInbound && (myInbound.DeliveredAt || myInbound.ShipmentStatus === 'Delivered')
  );

  var reportable = [
    EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
    EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED,
    EXCHANGE_STATUS.BOTH_RECEIVED_AT_CENTRE,
    EXCHANGE_STATUS.UNDER_INSPECTION,
    EXCHANGE_STATUS.INSPECTION_HOLD,
    EXCHANGE_STATUS.INSPECTION_REJECTED,
    EXCHANGE_STATUS.READY_FOR_OUTBOUND_DISPATCH,
    EXCHANGE_STATUS.OUTBOUND_PARTIALLY_DISPATCHED,
    EXCHANGE_STATUS.OUTBOUND_BOTH_DISPATCHED,
    EXCHANGE_STATUS.PARTIALLY_DELIVERED,
    EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION
  ].indexOf(status) > -1;
  out.CanReportProblem = !!(canTakePart && reportable);

  var addressOpen = [
    EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
    EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED
  ].indexOf(status) > -1;
  out.CanSaveAddress = !!(canTakePart && addressOpen && !out.AddressLocked);

  var insp = inspections || {};
  out.OfferedInspectionResult = insp[x.OfferedBookID] || '';
  out.WantedInspectionResult = insp[x.WantedBookID] || '';

  return out;
}

function safeShipment_(s) {
  return {
    ShipmentID: s.ShipmentID,
    ExchangeID: s.ExchangeID,
    ShipmentLeg: s.ShipmentLeg,
    CourierCompany: s.CourierCompany || '',
    BookingReference: s.BookingReference || '',
    TrackingNumber: s.TrackingNumber || '',
    TrackingURL: s.TrackingURL || '',
    ShipmentStatus: s.ShipmentStatus || '',
    BookedAt: s.BookedAt || '',
    PickupDate: s.PickupDate || '',
    DispatchDate: s.DispatchDate || '',
    ExpectedDeliveryDate: s.ExpectedDeliveryDate || '',
    DeliveredAt: s.DeliveredAt || '',
    ReceivedAtCentre: s.ReceivedAtCentre || '',
    UpdatedAt: s.UpdatedAt || ''
  };
}

function getMyExchanges(p) {
  var user = validateUser(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');

  var shipmentsByExchange = {};
  getSheetData(SHEET.SHIPMENTS).forEach(function (s) {
    if (!shipmentsByExchange[s.ExchangeID]) shipmentsByExchange[s.ExchangeID] = [];
    shipmentsByExchange[s.ExchangeID].push(s);
  });

  var addressesByExchange = {};
  getSheetData(SHEET.ADDRESSES).forEach(function (a) {
    if (!addressesByExchange[a.ExchangeID]) addressesByExchange[a.ExchangeID] = [];
    addressesByExchange[a.ExchangeID].push(a);
  });

  var inspectionByExchange = {};
  getSheetData(SHEET.INSPECTIONS).forEach(function (i) {
    if (!inspectionByExchange[i.ExchangeID]) inspectionByExchange[i.ExchangeID] = {};
    inspectionByExchange[i.ExchangeID][i.BookID] = i.InspectionResult || '';
  });

  var list = getSheetData(SHEET.EXCHANGE)
    .filter(function (x) {
      var requested = books[String(x.WantedBookID)] || {};
      var actualOwnerId = requested.SellerID || x.WantedFromUserID;
      return sameExchangeId_(x.OfferedByUserID, user.UserID) ||
        sameExchangeId_(actualOwnerId, user.UserID);
    })
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (x) {
      var requested = books[String(x.WantedBookID)] || {};
      var actualOwnerId = requested.SellerID || x.WantedFromUserID;
      var canonicalRow = Object.assign({}, x, { WantedFromUserID: actualOwnerId });
      var enriched = enrichExchangeForUser_(
        canonicalRow, user, books, users,
        shipmentsByExchange[x.ExchangeID] || [],
        addressesByExchange[x.ExchangeID] || [],
        inspectionByExchange[x.ExchangeID] || {}
      );
      // Preserve the original eight-column schema fields in every API record.
      enriched.Direction = sameExchangeId_(x.OfferedByUserID, user.UserID) ? 'Sent' : 'Received';
      enriched.WantedFromUserID = actualOwnerId;
      return enriched;
    });

  console.log('[Exchange] getMyExchanges', JSON.stringify({
    authenticatedUserId: user.UserID,
    count: list.length,
    records: list.map(function (x) {
      return { exchangeId: x.ExchangeID, direction: x.Direction, status: x.Status };
    })
  }));

  return { message: 'Your exchanges', data: list };
}

function ownerApproveExchange(p) {
  var user = validateUser(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var status = exchangeStatus_(ex);
  if (status !== EXCHANGE_STATUS.PENDING_OWNER_APPROVAL) {
    fail_('This request is no longer waiting for the owner', 409);
  }
  var offered = getBookOrFail_(ex.OfferedBookID);
  var wanted = getBookOrFail_(ex.WantedBookID);
  if (!wanted || !sameExchangeId_(wanted.SellerID, user.UserID)) fail_('You are not the owner of the requested book', 403);
  if (!sameExchangeId_(ex.WantedFromUserID, wanted.SellerID)) {
    updateRecord_(SHEET.EXCHANGE, ex._row, { WantedFromUserID: wanted.SellerID });
    ex.WantedFromUserID = wanted.SellerID;
  }

  // Revalidate immediately before reserving.
  assertExchangeBookEligible_(offered, 'Offered book');
  assertExchangeBookEligible_(wanted, 'Requested book');

  reserveExchangeBooks_(ex);
  cancelConflictingExchanges_(ex, user);

  applyExchangeStatus_(ex, EXCHANGE_STATUS.PENDING_ADMIN_APPROVAL, user, 'OWNER_ACCEPTED',
    'Both books reserved for this exchange',
    { OwnerResponse: 'ACCEPTED', OwnerResponseAt: nowStamp_() });

  notifyBoth_(ex, 'Exchange accepted by the owner',
    user.Name + ' accepted exchange ' + ex.ExchangeID + '. Both books are reserved while SwapShelf admin reviews it. Do not send either book until admin approval.', 'SUCCESS');
  notifyAdmins_(ex.ExchangeID, 'Exchange awaiting admin approval',
    'Exchange ' + ex.ExchangeID + ' was accepted by the owner and needs admin approval.', 'ACTION');

  console.log('[Exchange] owner approval completed', JSON.stringify({
    exchangeId: ex.ExchangeID,
    authenticatedUserId: user.UserID,
    status: ex.Status
  }));

  return { message: 'Exchange accepted. It is now waiting for admin approval.', data: stripRow_(ex) };
}

function ownerRejectExchange(p) {
  var user = validateUser(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var status = exchangeStatus_(ex);
  if (status !== EXCHANGE_STATUS.PENDING_OWNER_APPROVAL) {
    fail_('This request is no longer waiting for the owner', 409);
  }
  var wanted = getBookOrFail_(ex.WantedBookID);
  if (!sameExchangeId_(wanted.SellerID, user.UserID)) {
    fail_('You are not the owner of the requested book', 403);
  }
  if (!sameExchangeId_(ex.WantedFromUserID, wanted.SellerID)) {
    updateRecord_(SHEET.EXCHANGE, ex._row, { WantedFromUserID: wanted.SellerID });
    ex.WantedFromUserID = wanted.SellerID;
  }

  var reason = str_(p.reason, 'Reason', { max: 300 });
  applyExchangeStatus_(ex, EXCHANGE_STATUS.REJECTED_BY_OWNER, user, 'OWNER_REJECTED', reason || 'No reason provided',
    { OwnerResponse: 'REJECTED', OwnerReason: reason, OwnerResponseAt: nowStamp_() });

  notify_(ex.OfferedByUserID, ex.ExchangeID, 'Exchange request declined',
    user.Name + ' declined your exchange request.' + (reason ? ' Reason: ' + reason : ''), 'WARNING');

  console.log('[Exchange] owner rejection completed', JSON.stringify({
    exchangeId: ex.ExchangeID,
    authenticatedUserId: user.UserID,
    status: ex.Status
  }));

  return { message: 'Exchange request declined.', data: stripRow_(ex) };
}

/* ───────────────────── ADMIN APPROVAL / LISTS ───────────────────── */

function approveExchange(p) {
  var admin = checkAdmin(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var status = exchangeStatus_(ex);

  if (status !== EXCHANGE_STATUS.PENDING_ADMIN_APPROVAL) {
    fail_('Only exchanges accepted by the owner can be approved by admin', 409);
  }

  var books = getSheetData(SHEET.BOOKS);
  var offered = books.filter(function (b) { return b.BookID === ex.OfferedBookID; })[0];
  var wanted = books.filter(function (b) { return b.BookID === ex.WantedBookID; })[0];
  if (!offered || !wanted) fail_('One of the books no longer exists. Reject this exchange.');

  // The reservation must belong to this exact exchange. Legacy rows without a
  // reservation are reserved here, but only if both books are still available.
  if (offered.ReservedExchangeID === ex.ExchangeID && wanted.ReservedExchangeID === ex.ExchangeID) {
    if (offered.Status !== BOOK_STATUS.EXCHANGE_RESERVED || wanted.Status !== BOOK_STATUS.EXCHANGE_RESERVED) {
      fail_('Book reservation is inconsistent. Reject this exchange and investigate.');
    }
  } else if (!offered.ReservedExchangeID && !wanted.ReservedExchangeID) {
    reserveExchangeBooks_(ex);
  } else {
    fail_('One of the books is reserved by another exchange. Reject this exchange.', 409);
  }

  applyExchangeStatus_(ex, EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP, admin, 'ADMIN_APPROVED',
    'Awaiting both books at the SwapShelf exchange centre',
    { AdminResponse: 'APPROVED', AdminResponseAt: nowStamp_() });

  notifyBoth_(ex, 'Exchange approved by SwapShelf',
    'Exchange ' + ex.ExchangeID + ' was approved. Both books stay reserved. Next: send your book to the SwapShelf exchange centre when the courier is arranged. Do not contact the other reader directly.', 'SUCCESS');
  notify_(ex.OfferedByUserID, ex.ExchangeID, 'Courier arrangement started',
    'SwapShelf admin will arrange collection of your book. You will receive tracking details in My Exchanges.', 'INFO');
  notify_(ex.WantedFromUserID, ex.ExchangeID, 'Courier arrangement started',
    'SwapShelf admin will arrange collection of your book. You will receive tracking details in My Exchanges.', 'INFO');

  return { message: 'Exchange approved. Both books remain reserved.', data: stripRow_(ex) };
}

function rejectExchange(p) {
  var admin = checkAdmin(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var status = exchangeStatus_(ex);

  if (status !== EXCHANGE_STATUS.PENDING_ADMIN_APPROVAL) {
    fail_('Only exchanges accepted by the owner can be rejected by admin', 409);
  }

  var reason = str_(p.reason, 'Reason', { required: true, min: 3, max: 400 });

  releaseExchangeReservations_(ex.ExchangeID);
  applyExchangeStatus_(ex, EXCHANGE_STATUS.REJECTED_BY_ADMIN, admin, 'ADMIN_REJECTED', reason,
    { AdminResponse: 'REJECTED', AdminReason: reason, AdminResponseAt: nowStamp_() });

  notifyBoth_(ex, 'Exchange rejected by SwapShelf',
    'Exchange ' + ex.ExchangeID + ' was rejected. Reason: ' + reason + '. Both books are available again.', 'WARNING');

  return { message: 'Exchange rejected and both books released.', data: stripRow_(ex) };
}

function getAllExchanges(p) {
  checkAdmin(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var wantedStatus = p.status ? normalizeExchangeStatus_(p.status) : '';

  var list = getSheetData(SHEET.EXCHANGE)
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (x) { return enrichExchange_(x, books, users); })
    .filter(function (x) { return !wantedStatus || x.Status === wantedStatus; });

  return { message: 'All exchanges', data: list };
}

function getPendingExchanges(p) {
  checkAdmin(p);
  var defaultActionable = [
    EXCHANGE_STATUS.PENDING_ADMIN_APPROVAL,
    EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
    EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED,
    EXCHANGE_STATUS.BOTH_RECEIVED_AT_CENTRE,
    EXCHANGE_STATUS.UNDER_INSPECTION,
    EXCHANGE_STATUS.INSPECTION_HOLD,
    EXCHANGE_STATUS.INSPECTION_REJECTED,
    EXCHANGE_STATUS.READY_FOR_OUTBOUND_DISPATCH,
    EXCHANGE_STATUS.OUTBOUND_PARTIALLY_DISPATCHED,
    EXCHANGE_STATUS.OUTBOUND_BOTH_DISPATCHED,
    EXCHANGE_STATUS.PARTIALLY_DELIVERED,
    EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION,
    EXCHANGE_STATUS.DISPUTED,
    EXCHANGE_STATUS.UNDER_INVESTIGATION,
    EXCHANGE_STATUS.RETURN_IN_PROGRESS
  ];
  var actionable = p.status
    ? [normalizeExchangeStatus_(p.status)]
    : defaultActionable;

  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');

  var list = getSheetData(SHEET.EXCHANGE)
    .filter(function (x) { return actionable.indexOf(exchangeStatus_(x)) > -1; })
    .sort(function (a, b) { return b._row - a._row; })
    .map(function (x) { return enrichExchange_(x, books, users); });

  return { message: 'Pending exchanges', data: list };
}

function adminUserBrief_(u) {
  if (!u) return null;
  return {
    UserID: u.UserID,
    Name: u.Name,
    Email: u.Email,
    Phone: String(u.Phone || ''),
    District: u.District,
    Status: u.Status
  };
}

function getAdminExchangeDetails(p) {
  checkAdmin(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');

  var exchange = enrichExchange_(ex, books, users);
  var offeredBook = books[ex.OfferedBookID] ? stripRow_(books[ex.OfferedBookID]) : null;
  var wantedBook = books[ex.WantedBookID] ? stripRow_(books[ex.WantedBookID]) : null;

  var shipments = getSheetData(SHEET.SHIPMENTS)
    .filter(function (s) { return s.ExchangeID === ex.ExchangeID; })
    .sort(function (a, b) { return a.ShipmentLeg > b.ShipmentLeg ? 1 : -1; })
    .map(stripRow_);

  var inspections = getSheetData(SHEET.INSPECTIONS)
    .filter(function (i) { return i.ExchangeID === ex.ExchangeID; })
    .map(stripRow_);

  var addresses = getSheetData(SHEET.ADDRESSES)
    .filter(function (a) { return a.ExchangeID === ex.ExchangeID; })
    .map(stripRow_);

  var disputes = getSheetData(SHEET.DISPUTES)
    .filter(function (d) { return d.ExchangeID === ex.ExchangeID; })
    .sort(function (a, b) { return b._row - a._row; })
    .map(stripRow_);

  var audit = getSheetData(SHEET.AUDIT)
    .filter(function (l) { return l.ExchangeID === ex.ExchangeID; })
    .sort(function (a, b) { return b._row - a._row; })
    .map(stripRow_);

  return {
    message: 'Exchange details',
    data: {
      exchange: exchange,
      offeredBook: offeredBook,
      wantedBook: wantedBook,
      shipments: shipments,
      inspections: inspections,
      addresses: addresses,
      disputes: disputes,
      audit: audit,
      requester: adminUserBrief_(users[ex.OfferedByUserID]),
      owner: adminUserBrief_(users[ex.WantedFromUserID])
    }
  };
}

/* ───────────────────── PRIVATE ADDRESSES ───────────────────── */

function getMyExchangeAddress(p) {
  var user = validateUser(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  if (!isParticipant_(ex, user.UserID)) fail_('You are not part of this exchange', 403);

  var row = getSheetData(SHEET.ADDRESSES).filter(function (a) {
    return a.ExchangeID === ex.ExchangeID && a.UserID === user.UserID;
  })[0];

  return { message: 'Address loaded', data: row ? stripRow_(row) : null };
}

function saveMyExchangeAddress(p) {
  var user = validateUser(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  if (!isParticipant_(ex, user.UserID)) fail_('You are not part of this exchange', 403);

  var status = exchangeStatus_(ex);
  var allowed = [
    EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
    EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED
  ].indexOf(status) > -1;
  if (!allowed) fail_('Address details can only be submitted while an approved exchange is preparing pickup.', 409);

  // Once the inbound courier for this user is booked, details are locked.
  var inboundLeg = myOutboundLeg_(ex, user.UserID);
  var shipment = getSheetData(SHEET.SHIPMENTS).filter(function (s) {
    return s.ExchangeID === ex.ExchangeID && s.ShipmentLeg === inboundLeg;
  })[0];
  if (shipment && (
    shipment.BookingReference || shipment.TrackingNumber ||
    (shipment.ShipmentStatus && shipment.ShipmentStatus !== 'Booked')
  )) {
    fail_('Your pickup has already been booked. Contact support if the address needs correcting.', 409);
  }

  var fullName = str_(p.fullName, 'Full name', { required: true, min: 2, max: 80 });
  var phone = cleanPhone_(p.phone, true);

  var pickup = {
    PickupAddressLine1: str_(p.pickupAddressLine1, 'Pickup address line 1', { required: true, max: 150 }),
    PickupAddressLine2: str_(p.pickupAddressLine2, 'Pickup address line 2', { max: 150 }),
    PickupCity: str_(p.pickupCity, 'Pickup city', { required: true, max: 60 }),
    PickupDistrict: str_(p.pickupDistrict, 'Pickup district', { required: true, max: 60 }),
    PickupState: str_(p.pickupState, 'Pickup state', { required: true, max: 60 }),
    PickupPincode: str_(p.pickupPincode, 'Pickup PIN code', { required: true, max: 10 })
  };
  if (!/^\d{4,10}$/.test(pickup.PickupPincode)) fail_('Pickup PIN code must be numeric');

  var sameAsPickup = isYes_(p.sameAsPickup) || p.sameAsPickup === true;
  var delivery = sameAsPickup
    ? {
        DeliveryAddressLine1: pickup.PickupAddressLine1,
        DeliveryAddressLine2: pickup.PickupAddressLine2,
        DeliveryCity: pickup.PickupCity,
        DeliveryDistrict: pickup.PickupDistrict,
        DeliveryState: pickup.PickupState,
        DeliveryPincode: pickup.PickupPincode
      }
    : {
        DeliveryAddressLine1: str_(p.deliveryAddressLine1, 'Delivery address line 1', { required: true, max: 150 }),
        DeliveryAddressLine2: str_(p.deliveryAddressLine2, 'Delivery address line 2', { max: 150 }),
        DeliveryCity: str_(p.deliveryCity, 'Delivery city', { required: true, max: 60 }),
        DeliveryDistrict: str_(p.deliveryDistrict, 'Delivery district', { required: true, max: 60 }),
        DeliveryState: str_(p.deliveryState, 'Delivery state', { required: true, max: 60 }),
        DeliveryPincode: str_(p.deliveryPincode, 'Delivery PIN code', { required: true, max: 10 })
      };
  if (!/^\d{4,10}$/.test(delivery.DeliveryPincode)) fail_('Delivery PIN code must be numeric');

  var payload = Object.assign({
    ExchangeID: ex.ExchangeID,
    UserID: user.UserID,
    FullName: fullName,
    Phone: phone,
    UpdatedAt: nowStamp_()
  }, pickup, delivery);

  var existing = getSheetData(SHEET.ADDRESSES).filter(function (a) {
    return a.ExchangeID === ex.ExchangeID && a.UserID === user.UserID;
  })[0];

  if (existing) {
    updateRecord_(SHEET.ADDRESSES, existing._row, payload);
  } else {
    payload.AddressID = generateID('AD');
    payload.CreatedAt = nowStamp_();
    appendRecord_(SHEET.ADDRESSES, payload);
  }

  logExchange_(ex.ExchangeID, user, 'ADDRESS_SAVED', status, status, 'Private pickup/delivery address saved');
  notify_(user.UserID, ex.ExchangeID, 'Address saved',
    'Your private pickup and delivery details were saved. They are visible only to SwapShelf administrators.', 'SUCCESS');

  return {
    message: 'Address saved privately',
    data: existing ? stripRow_(Object.assign({}, existing, payload)) : payload
  };
}

/* ───────────────────── SHIPMENTS / INSPECTIONS ───────────────────── */

function getShipmentOrFail_(id) {
  id = str_(id, 'Shipment ID', { required: true, max: 30 });
  var s = getSheetData(SHEET.SHIPMENTS).filter(function (x) { return x.ShipmentID === id; })[0];
  if (!s) fail_('Shipment not found', 404);
  return s;
}

function shipmentForLeg_(exchangeId, leg) {
  return getSheetData(SHEET.SHIPMENTS).filter(function (s) {
    return s.ExchangeID === exchangeId && s.ShipmentLeg === leg;
  })[0];
}

function partiesForLeg_(ex, leg) {
  if (leg === 'INBOUND_A') return { sender: ex.OfferedByUserID, receiver: '' };
  if (leg === 'INBOUND_B') return { sender: ex.WantedFromUserID, receiver: '' };
  if (leg === 'OUTBOUND_A') return { sender: '', receiver: ex.OfferedByUserID };
  return { sender: '', receiver: ex.WantedFromUserID };
}

function tryApplyExchangeStatus_(ex, next, actor, action, details, extra) {
  if (exchangeStatus_(ex) === next) return false;
  try {
    applyExchangeStatus_(ex, next, actor, action, details, extra);
    return true;
  } catch (e) {
    console.error('Status advance skipped (' + exchangeStatus_(ex) + ' -> ' + next + '): ' + e);
    return false;
  }
}

function shipmentFieldsFrom_(p, isCreate) {
  var out = {};
  function set(field, value) { out[field] = value; }

  if (isCreate || has_(p, 'courierCompany')) {
    set('CourierCompany', str_(p.courierCompany, 'Courier company', { required: isCreate, max: 80 }));
  }
  if (isCreate || has_(p, 'bookingReference')) {
    set('BookingReference', str_(p.bookingReference, 'Booking reference', { max: 80 }));
  }
  if (isCreate || has_(p, 'trackingNumber')) {
    set('TrackingNumber', str_(p.trackingNumber, 'Tracking number', { max: 100 }));
  }
  if (isCreate || has_(p, 'trackingUrl') || has_(p, 'trackingURL')) {
    var url = str_(has_(p, 'trackingUrl') ? p.trackingUrl : p.trackingURL, 'Tracking URL', { max: 500 });
    if (url && !/^https?:\/\//i.test(url)) fail_('Tracking URL must start with http:// or https://');
    set('TrackingURL', url);
  }
  if (isCreate || has_(p, 'pickupDate')) set('PickupDate', str_(p.pickupDate, 'Pickup date', { max: 30 }));
  if (isCreate || has_(p, 'dispatchDate')) set('DispatchDate', str_(p.dispatchDate, 'Dispatch date', { max: 30 }));
  if (isCreate || has_(p, 'expectedDeliveryDate')) {
    set('ExpectedDeliveryDate', str_(p.expectedDeliveryDate, 'Expected delivery date', { max: 30 }));
  }
  if (isCreate || has_(p, 'proofUrl')) {
    var proof = str_(p.proofUrl, 'Proof URL', { max: 500 });
    if (proof && !/^https?:\/\//i.test(proof)) fail_('Proof URL must start with http:// or https://');
    set('ProofURL', proof);
  }
  if (isCreate || has_(p, 'adminNotes')) set('AdminNotes', str_(p.adminNotes, 'Admin notes', { max: 1000 }));
  return out;
}

// Participants submit only tracking for their own inbound parcel. Admins retain
// control of receipt, inspection, and both outbound legs.
function submitInboundTracking(p) {
  var user = validateUser(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var status = exchangeStatus_(ex);
  if ([
    EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
    EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED
  ].indexOf(status) === -1) {
    fail_('Inbound tracking can only be submitted after admin approval and before centre receipt is complete', 409);
  }

  var wanted = getBookOrFail_(ex.WantedBookID);
  var leg = '';
  if (sameExchangeId_(ex.OfferedByUserID, user.UserID)) leg = 'INBOUND_A';
  else if (sameExchangeId_(wanted.SellerID, user.UserID)) leg = 'INBOUND_B';
  else fail_('You are not authorized to submit tracking for this exchange', 403);

  var courierCompany = str_(p.courierCompany, 'Courier company', { required: true, max: 80 });
  var trackingNumber = str_(p.trackingNumber, 'Tracking number', { required: true, max: 100 });
  var trackingUrl = str_(p.trackingUrl, 'Tracking URL', { max: 500 });
  if (trackingUrl && !/^https?:\/\//i.test(trackingUrl)) fail_('Tracking URL must start with http:// or https://');

  var stamp = nowStamp_();
  var shipment = shipmentForLeg_(ex.ExchangeID, leg);
  if (shipment && (shipment.ReceivedAtCentre || shipment.ShipmentStatus === 'Delivered')) {
    fail_('This book has already been received at the exchange centre', 409);
  }

  var changes = {
    CourierCompany: courierCompany,
    TrackingNumber: trackingNumber,
    TrackingURL: trackingUrl,
    SenderUserID: user.UserID,
    ShipmentStatus: 'InTransit',
    DispatchDate: shipment && shipment.DispatchDate ? shipment.DispatchDate : today_(),
    UpdatedAt: stamp
  };
  if (shipment) {
    updateRecord_(SHEET.SHIPMENTS, shipment._row, changes);
    shipment = Object.assign({}, shipment, changes);
  } else {
    shipment = Object.assign({
      ShipmentID: generateID('SH'),
      ExchangeID: ex.ExchangeID,
      ShipmentLeg: leg,
      ReceiverUserID: '',
      BookedAt: stamp,
      CreatedAt: stamp
    }, changes);
    appendRecord_(SHEET.SHIPMENTS, shipment);
  }

  if (status === EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP ||
      status === EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED) {
    applyExchangeStatus_(ex, EXCHANGE_STATUS.INBOUND_IN_TRANSIT, user,
      'USER_INBOUND_TRACKING_SUBMITTED', leg + ' tracking submitted');
  }
  notifyBoth_(ex, 'Inbound courier tracking added',
    user.Name + ' added inbound tracking for exchange ' + ex.ExchangeID + '. SwapShelf admin will confirm receipt and inspect both books at the centre.', 'INFO');
  notifyAdmins_(ex.ExchangeID, 'Inbound book in transit',
    'Inbound tracking was submitted for exchange ' + ex.ExchangeID + ' (' + leg + ').', 'ACTION');
  console.log('[Exchange] inbound tracking submitted', JSON.stringify({
    exchangeId: ex.ExchangeID,
    authenticatedUserId: user.UserID,
    shipmentLeg: leg,
    status: exchangeStatus_(ex)
  }));

  return { message: 'Inbound tracking saved', data: safeShipment_(shipment) };
}

function adminCreateShipment(p) {
  var admin = checkAdmin(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var leg = oneOf_(p.shipmentLeg, 'Shipment leg', SHIPMENT_LEGS, { required: true });
  var status = exchangeStatus_(ex);

  if (leg === 'INBOUND_A' || leg === 'INBOUND_B') {
    if ([
      EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
      EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
      EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
      EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED
    ].indexOf(status) === -1) {
      fail_('Inbound courier can only be booked after admin approval and before both books arrive', 409);
    }
  } else {
    if ([
      EXCHANGE_STATUS.READY_FOR_OUTBOUND_DISPATCH,
      EXCHANGE_STATUS.OUTBOUND_PARTIALLY_DISPATCHED,
      EXCHANGE_STATUS.OUTBOUND_BOTH_DISPATCHED
    ].indexOf(status) === -1) {
      fail_('Outbound courier can only be booked after both books pass inspection', 409);
    }
  }

  if (shipmentForLeg_(ex.ExchangeID, leg)) fail_('A shipment already exists for this leg. Edit it instead.', 409);

  var parties = partiesForLeg_(ex, leg);
  var fields = shipmentFieldsFrom_(p, true);
  var shipStatus = has_(p, 'shipmentStatus')
    ? oneOf_(p.shipmentStatus, 'Shipment status', SHIPMENT_STATUS_LIST, { required: true })
    : 'Booked';
  var stamp = nowStamp_();

  var shipment = Object.assign({
    ShipmentID: generateID('SH'),
    ExchangeID: ex.ExchangeID,
    ShipmentLeg: leg,
    SenderUserID: parties.sender,
    ReceiverUserID: parties.receiver,
    ShipmentStatus: shipStatus,
    BookedAt: stamp,
    CreatedAt: stamp,
    UpdatedAt: stamp
  }, fields);

  appendRecord_(SHEET.SHIPMENTS, shipment);
  logExchange_(ex.ExchangeID, admin, 'SHIPMENT_CREATED', status, status, leg + ' - ' + (fields.CourierCompany || ''));

  var notifyUser = parties.sender || parties.receiver;
  if (notifyUser) {
    notify_(notifyUser, ex.ExchangeID, 'Courier booked',
      'SwapShelf booked a courier for exchange ' + ex.ExchangeID + '. ' +
      (fields.CourierCompany ? 'Courier: ' + fields.CourierCompany + '. ' : '') +
      (fields.TrackingNumber ? 'Tracking: ' + fields.TrackingNumber + '. ' : '') +
      'You never need to contact the other reader.', 'INFO');
  }

  return { message: 'Shipment created', data: stripRow_(shipment) };
}

function adminUpdateShipment(p) {
  var admin = checkAdmin(p);
  var shipment = getShipmentOrFail_(p.shipmentId);
  var ex = getExchangeOrFail_(shipment.ExchangeID);
  var fields = shipmentFieldsFrom_(p, false);
  if (Object.keys(fields).length === 0) fail_('Nothing to update');

  fields.UpdatedAt = nowStamp_();
  updateRecord_(SHEET.SHIPMENTS, shipment._row, fields);
  logExchange_(ex.ExchangeID, admin, 'SHIPMENT_UPDATED', exchangeStatus_(ex), exchangeStatus_(ex),
    shipment.ShipmentLeg + ' tracking updated');

  var notifyUser = shipment.SenderUserID || shipment.ReceiverUserID;
  if (notifyUser && (has_(p, 'trackingNumber') || has_(p, 'trackingUrl') || has_(p, 'trackingURL'))) {
    notify_(notifyUser, ex.ExchangeID, 'Tracking information updated',
      'New courier tracking information is available for exchange ' + ex.ExchangeID + '. Open My Exchanges to view it.', 'INFO');
  }

  return { message: 'Shipment updated', data: stripRow_(Object.assign({}, shipment, fields)) };
}

function recomputeInbound_(ex, actor) {
  var current = exchangeStatus_(ex);
  if ([
    EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
    EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED,
    EXCHANGE_STATUS.BOTH_RECEIVED_AT_CENTRE,
    EXCHANGE_STATUS.UNDER_INSPECTION
  ].indexOf(current) === -1) return current;

  var received = getSheetData(SHEET.SHIPMENTS).filter(function (s) {
    return s.ExchangeID === ex.ExchangeID &&
      (s.ShipmentLeg === 'INBOUND_A' || s.ShipmentLeg === 'INBOUND_B') &&
      (s.ReceivedAtCentre || s.ShipmentStatus === 'Delivered');
  }).length;

  var target = '';
  if (received >= 2) target = EXCHANGE_STATUS.BOTH_RECEIVED_AT_CENTRE;
  else if (received === 1) target = EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED;

  if (target && target !== current) {
    tryApplyExchangeStatus_(ex, target, actor, 'INBOUND_RECEIPT', received + '/2 books received at centre');
  }
  return exchangeStatus_(ex);
}

function recomputeOutbound_(ex, actor) {
  var current = exchangeStatus_(ex);
  if ([
    EXCHANGE_STATUS.READY_FOR_OUTBOUND_DISPATCH,
    EXCHANGE_STATUS.OUTBOUND_PARTIALLY_DISPATCHED,
    EXCHANGE_STATUS.OUTBOUND_BOTH_DISPATCHED,
    EXCHANGE_STATUS.PARTIALLY_DELIVERED,
    EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION
  ].indexOf(current) === -1) return current;

  var outbound = getSheetData(SHEET.SHIPMENTS).filter(function (s) {
    return s.ExchangeID === ex.ExchangeID &&
      (s.ShipmentLeg === 'OUTBOUND_A' || s.ShipmentLeg === 'OUTBOUND_B');
  });

  var dispatched = outbound.filter(function (s) {
    return s.DispatchDate || s.ShipmentStatus === 'InTransit' || s.ShipmentStatus === 'Delivered';
  }).length;
  var delivered = outbound.filter(function (s) {
    return s.DeliveredAt || s.ShipmentStatus === 'Delivered';
  }).length;

  var target = '';
  if (delivered >= 2) target = EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION;
  else if (delivered === 1) target = EXCHANGE_STATUS.PARTIALLY_DELIVERED;
  else if (dispatched >= 2) target = EXCHANGE_STATUS.OUTBOUND_BOTH_DISPATCHED;
  else if (dispatched === 1) target = EXCHANGE_STATUS.OUTBOUND_PARTIALLY_DISPATCHED;

  if (target && target !== current) {
    tryApplyExchangeStatus_(ex, target, actor, 'OUTBOUND_PROGRESS',
      dispatched + ' dispatched, ' + delivered + ' delivered');
  }
  return exchangeStatus_(ex);
}

function adminUpdateShipmentStatus(p) {
  var admin = checkAdmin(p);
  var shipment = getShipmentOrFail_(p.shipmentId);
  var ex = getExchangeOrFail_(shipment.ExchangeID);
  var shipStatus = oneOf_(p.status, 'Shipment status', SHIPMENT_STATUS_LIST, { required: true });
  var stamp = nowStamp_();

  var changes = { ShipmentStatus: shipStatus, UpdatedAt: stamp };
  if (shipStatus === 'PickedUp' && !shipment.PickupDate) changes.PickupDate = today_();
  if (shipStatus === 'InTransit' && !shipment.DispatchDate) changes.DispatchDate = today_();
  if (shipStatus === 'Delivered') {
    changes.DeliveredAt = shipment.DeliveredAt || stamp;
    if (shipment.ShipmentLeg === 'INBOUND_A' || shipment.ShipmentLeg === 'INBOUND_B') {
      changes.ReceivedAtCentre = shipment.ReceivedAtCentre || stamp;
    }
  }
  updateRecord_(SHEET.SHIPMENTS, shipment._row, changes);
  Object.keys(changes).forEach(function (k) { shipment[k] = changes[k]; });

  logExchange_(ex.ExchangeID, admin, 'SHIPMENT_STATUS', exchangeStatus_(ex), exchangeStatus_(ex),
    shipment.ShipmentLeg + ' -> ' + shipStatus);

  var user = shipment.SenderUserID || shipment.ReceiverUserID;
  if (user) {
    var label = shipment.ShipmentLeg.indexOf('INBOUND') === 0 ? 'your book' : 'your incoming book';
    notify_(user, ex.ExchangeID,
      shipStatus === 'Delivered' ? 'Book delivered' : 'Shipment status updated',
      'Shipment for ' + label + ' (exchange ' + ex.ExchangeID + ') is now ' + shipStatus + '.', 'INFO');
  }

  if (shipment.ShipmentLeg === 'INBOUND_A' || shipment.ShipmentLeg === 'INBOUND_B') {
    recomputeInbound_(ex, admin);
  } else {
    recomputeOutbound_(ex, admin);
  }

  return { message: 'Shipment status updated', data: stripRow_(Object.assign({}, shipment, changes)) };
}

function upsertInspection_(ex, book, changes) {
  var existing = getSheetData(SHEET.INSPECTIONS).filter(function (i) {
    return i.ExchangeID === ex.ExchangeID && i.BookID === book.BookID;
  })[0];

  if (existing) {
    updateRecord_(SHEET.INSPECTIONS, existing._row, changes);
    return stripRow_(Object.assign({}, existing, changes));
  }

  var row = Object.assign({
    InspectionID: generateID('IN'),
    ExchangeID: ex.ExchangeID,
    BookID: book.BookID,
    ExpectedOwnerID: book.SellerID,
    ConditionListed: book.Condition,
    ReceivedAtCentre: nowStamp_(),
    InspectedAt: nowStamp_()
  }, changes);
  appendRecord_(SHEET.INSPECTIONS, row);
  return row;
}

function adminRecordInboundReceipt(p) {
  var admin = checkAdmin(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var bookId = str_(p.bookId, 'Book ID', { required: true, max: 30 });
  if (bookId !== ex.OfferedBookID && bookId !== ex.WantedBookID) fail_('That book is not part of this exchange');

  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var book = books[bookId];
  if (!book) fail_('Book no longer exists', 404);

  var leg = bookId === ex.OfferedBookID ? 'INBOUND_A' : 'INBOUND_B';
  var shipment = shipmentForLeg_(ex.ExchangeID, leg);
  var stamp = nowStamp_();

  if (shipment) {
    updateRecord_(SHEET.SHIPMENTS, shipment._row, {
      ShipmentStatus: 'Delivered',
      ReceivedAtCentre: shipment.ReceivedAtCentre || stamp,
      DeliveredAt: shipment.DeliveredAt || stamp,
      UpdatedAt: stamp
    });
  } else {
    var parties = partiesForLeg_(ex, leg);
    shipment = {
      ShipmentID: generateID('SH'),
      ExchangeID: ex.ExchangeID,
      ShipmentLeg: leg,
      SenderUserID: parties.sender,
      ReceiverUserID: '',
      ShipmentStatus: 'Delivered',
      BookedAt: stamp,
      DeliveredAt: stamp,
      ReceivedAtCentre: stamp,
      AdminNotes: 'Recorded manually at the exchange centre',
      CreatedAt: stamp,
      UpdatedAt: stamp
    };
    appendRecord_(SHEET.SHIPMENTS, shipment);
  }

  var inspection = upsertInspection_(ex, book, {
    ReceivedAtCentre: stamp,
    InspectionResult: 'RECEIVED',
    InspectedByAdminID: admin.UserID,
    InspectedAt: stamp
  });

  logExchange_(ex.ExchangeID, admin, 'BOOK_RECEIVED_AT_CENTRE', exchangeStatus_(ex), exchangeStatus_(ex),
    book.Title + ' marked physically received');
  notify_(book.SellerID, ex.ExchangeID, 'Book received at SwapShelf',
    'Your copy of "' + book.Title + '" was received at the SwapShelf exchange centre for exchange ' + ex.ExchangeID + '.', 'INFO');

  recomputeInbound_(ex, admin);
  recomputeInspection_(ex, admin);

  return { message: 'Book marked received at the exchange centre', data: { shipment: stripRow_(shipment), inspection: inspection } };
}

function recomputeInspection_(ex, actor) {
  var rows = getSheetData(SHEET.INSPECTIONS).filter(function (i) { return i.ExchangeID === ex.ExchangeID; });
  function resultFor(bookId) {
    var row = rows.filter(function (i) { return i.BookID === bookId; })[0];
    return row ? row.InspectionResult : '';
  }
  var offeredResult = resultFor(ex.OfferedBookID);
  var wantedResult = resultFor(ex.WantedBookID);
  var results = [offeredResult, wantedResult];

  var target = '';
  if (results.indexOf('INSPECTION_FAILED') > -1) target = EXCHANGE_STATUS.INSPECTION_REJECTED;
  else if (results.indexOf('HOLD') > -1) target = EXCHANGE_STATUS.INSPECTION_HOLD;
  else if (offeredResult === 'INSPECTION_PASSED' && wantedResult === 'INSPECTION_PASSED') {
    target = EXCHANGE_STATUS.READY_FOR_OUTBOUND_DISPATCH;
  } else if (results.some(function (r) { return r === 'RECEIVED' || r === 'INSPECTION_PENDING'; })) {
    target = EXCHANGE_STATUS.UNDER_INSPECTION;
  }

  if (!target) return exchangeStatus_(ex);
  var from = exchangeStatus_(ex);
  if (from === target) return from;

  var changed = tryApplyExchangeStatus_(ex, target, actor, 'INSPECTION_UPDATE',
    'Offered: ' + (offeredResult || 'pending') + ', wanted: ' + (wantedResult || 'pending'));

  if (changed) {
    if (target === EXCHANGE_STATUS.READY_FOR_OUTBOUND_DISPATCH) {
      notifyBoth_(ex, 'Inspection passed',
        'Both books passed inspection at the SwapShelf centre. Outbound couriers are being arranged for exchange ' + ex.ExchangeID + '.', 'SUCCESS');
    } else if (target === EXCHANGE_STATUS.INSPECTION_REJECTED) {
      notifyBoth_(ex, 'Inspection problem',
        'A book in exchange ' + ex.ExchangeID + ' did not pass inspection. SwapShelf admin will review the next steps.', 'WARNING');
    } else if (target === EXCHANGE_STATUS.INSPECTION_HOLD) {
      notifyBoth_(ex, 'Inspection on hold',
        'Inspection for exchange ' + ex.ExchangeID + ' is on hold while admin reviews the books.', 'INFO');
    }
  }
  return exchangeStatus_(ex);
}

function adminRecordInspection(p) {
  var admin = checkAdmin(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var bookId = str_(p.bookId, 'Book ID', { required: true, max: 30 });
  if (bookId !== ex.OfferedBookID && bookId !== ex.WantedBookID) fail_('That book is not part of this exchange');

  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var book = books[bookId];
  if (!book) fail_('Book no longer exists', 404);

  var result = oneOf_(p.result, 'Inspection result', INSPECTION_RESULTS, { required: true });
  var conditionReceived = has_(p, 'conditionReceived')
    ? oneOf_(p.conditionReceived, 'Received condition', CONDITIONS)
    : '';
  var notes = str_(p.notes, 'Inspection notes', { max: 1000 });
  var imageUrl = str_(p.imageUrl || p.imageURL, 'Inspection image URL', { max: 500 });
  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) fail_('Inspection image must be an http(s) URL');
  if ((result === 'INSPECTION_FAILED' || result === 'HOLD') && !notes) {
    fail_('Add inspection notes explaining the problem');
  }

  var inspection = upsertInspection_(ex, book, {
    ConditionReceived: conditionReceived,
    InspectionResult: result,
    InspectionNotes: notes,
    InspectionImageURL: imageUrl,
    InspectedByAdminID: admin.UserID,
    InspectedAt: nowStamp_()
  });

  logExchange_(ex.ExchangeID, admin, 'INSPECTION', exchangeStatus_(ex), exchangeStatus_(ex),
    book.Title + ': ' + result);
  notify_(book.SellerID, ex.ExchangeID, 'Inspection updated',
    'Inspection for "' + book.Title + '" (exchange ' + ex.ExchangeID + ') is now ' + result.replace(/_/g, ' ').toLowerCase() + '.', 'INFO');

  recomputeInspection_(ex, admin);
  return { message: 'Inspection saved', data: inspection };
}

function adminRecordOutboundDispatch(p) {
  var admin = checkAdmin(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var leg = oneOf_(p.shipmentLeg, 'Shipment leg', ['OUTBOUND_A', 'OUTBOUND_B'], { required: true });
  var inspections = getSheetData(SHEET.INSPECTIONS).filter(function (i) { return i.ExchangeID === ex.ExchangeID; });
  var passed = inspections.filter(function (i) { return i.InspectionResult === 'INSPECTION_PASSED'; }).length;
  if (passed < 2) fail_('Both books must pass inspection before any outbound dispatch', 409);

  var shipment = shipmentForLeg_(ex.ExchangeID, leg);
  var fields = shipmentFieldsFrom_(p, !shipment);
  var dispatchDate = str_(p.dispatchDate, 'Dispatch date', { max: 30 }) || today_();
  var stamp = nowStamp_();

  if (shipment) {
    var changes = Object.assign({}, fields, {
      DispatchDate: shipment.DispatchDate || dispatchDate,
      ShipmentStatus: shipment.ShipmentStatus === 'Delivered' ? 'Delivered' : 'InTransit',
      UpdatedAt: stamp
    });
    updateRecord_(SHEET.SHIPMENTS, shipment._row, changes);
    shipment = Object.assign({}, shipment, changes);
  } else {
    var parties = partiesForLeg_(ex, leg);
    shipment = Object.assign({
      ShipmentID: generateID('SH'),
      ExchangeID: ex.ExchangeID,
      ShipmentLeg: leg,
      SenderUserID: parties.sender,
      ReceiverUserID: parties.receiver,
      ShipmentStatus: 'InTransit',
      BookedAt: stamp,
      DispatchDate: dispatchDate,
      CreatedAt: stamp,
      UpdatedAt: stamp
    }, fields, { DispatchDate: dispatchDate, ShipmentStatus: 'InTransit', UpdatedAt: stamp });
    appendRecord_(SHEET.SHIPMENTS, shipment);
  }

  logExchange_(ex.ExchangeID, admin, 'OUTBOUND_DISPATCHED', exchangeStatus_(ex), exchangeStatus_(ex),
    leg + ' dispatched' + (shipment.TrackingNumber ? ' (' + shipment.TrackingNumber + ')' : ''));
  notify_(shipment.ReceiverUserID, ex.ExchangeID, 'Your book is on the way',
    'Outbound courier dispatched for exchange ' + ex.ExchangeID + '. ' +
    (shipment.CourierCompany ? 'Courier: ' + shipment.CourierCompany + '. ' : '') +
    (shipment.TrackingNumber ? 'Tracking: ' + shipment.TrackingNumber + '. ' : '') +
    'You will confirm receipt after delivery.', 'SUCCESS');

  recomputeOutbound_(ex, admin);
  return { message: 'Outbound dispatch recorded', data: stripRow_(shipment) };
}

/* ───────────────────── DELIVERY CONFIRMATION / COMPLETION ───────────────────── */

function completeExchange_(ex, actor) {
  var books = getSheetData(SHEET.BOOKS);
  var offered = books.filter(function (b) { return b.BookID === ex.OfferedBookID; })[0];
  var wanted = books.filter(function (b) { return b.BookID === ex.WantedBookID; })[0];

  if (offered) updateRecord_(SHEET.BOOKS, offered._row, { Status: BOOK_STATUS.EXCHANGED, ReservedExchangeID: '' });
  if (wanted) updateRecord_(SHEET.BOOKS, wanted._row, { Status: BOOK_STATUS.EXCHANGED, ReservedExchangeID: '' });

  var current = exchangeStatus_(ex);
  if (current !== EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION && current !== EXCHANGE_STATUS.RESOLVED) {
    tryApplyExchangeStatus_(ex, EXCHANGE_STATUS.RESOLVED, actor, 'READY_TO_COMPLETE', 'Both users confirmed receipt');
  }
  if (exchangeStatus_(ex) !== EXCHANGE_STATUS.COMPLETED) {
    applyExchangeStatus_(ex, EXCHANGE_STATUS.COMPLETED, actor, 'COMPLETED',
      'Both users confirmed receipt; books marked exchanged',
      { CompletedAt: nowStamp_(), DisputeStatus: 'CLOSED' });
  }

  notifyBoth_(ex, 'Exchange completed',
    'Exchange ' + ex.ExchangeID + ' is complete. Both books were received and confirmed. Thank you for using SwapShelf!', 'SUCCESS');
  notifyAdmins_(ex.ExchangeID, 'Exchange completed',
    'Exchange ' + ex.ExchangeID + ' completed successfully.', 'SUCCESS');

  logExchange_(ex.ExchangeID, actor, 'EXCHANGE_COMPLETED', current, EXCHANGE_STATUS.COMPLETED, '');
  return ex;
}

function confirmExchangeReceipt(p) {
  var user = validateUser(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  var role = exchangeRole_(ex, user.UserID);
  if (!role) fail_('You are not part of this exchange', 403);

  var status = exchangeStatus_(ex);
  if ([
    EXCHANGE_STATUS.OUTBOUND_BOTH_DISPATCHED,
    EXCHANGE_STATUS.PARTIALLY_DELIVERED,
    EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION
  ].indexOf(status) === -1) {
    fail_('Receipt can only be confirmed after your incoming book has been delivered', 409);
  }

  var leg = role === 'Requester' ? 'OUTBOUND_A' : 'OUTBOUND_B';
  var shipment = shipmentForLeg_(ex.ExchangeID, leg);
  if (!shipment || (!shipment.DeliveredAt && shipment.ShipmentStatus !== 'Delivered')) {
    fail_('Your incoming book has not been marked delivered yet', 409);
  }

  var field = role === 'Requester' ? 'RequesterConfirmed' : 'OwnerConfirmed';
  var atField = role === 'Requester' ? 'RequesterConfirmedAt' : 'OwnerConfirmedAt';
  if (isYes_(ex[field])) fail_('You have already confirmed receipt', 409);

  var changes = {};
  changes[field] = 'Yes';
  changes[atField] = nowStamp_();
  changes.UpdatedAt = nowStamp_();
  updateRecord_(SHEET.EXCHANGE, ex._row, changes);
  Object.keys(changes).forEach(function (k) { ex[k] = changes[k]; });

  logExchange_(ex.ExchangeID, user, 'RECEIPT_CONFIRMED', status, status, role + ' confirmed receipt');
  notify_(otherPartyId_(ex, user.UserID), ex.ExchangeID, 'Other reader confirmed receipt',
    user.Name + ' confirmed receiving their book. ' +
    (isYes_(ex.RequesterConfirmed) && isYes_(ex.OwnerConfirmed)
      ? 'The exchange is now complete.'
      : 'Please confirm your own incoming book after it arrives.'), 'INFO');

  if (isYes_(ex.RequesterConfirmed) && isYes_(ex.OwnerConfirmed)) {
    completeExchange_(ex, user);
    return { message: 'Receipt confirmed. Exchange completed!', data: { Completed: true, Status: EXCHANGE_STATUS.COMPLETED } };
  }

  return {
    message: 'Receipt confirmed. Waiting for the other reader to confirm.',
    data: { Completed: false, Status: exchangeStatus_(ex) }
  };
}

/* ───────────────────── DISPUTES ───────────────────── */

function reportExchangeProblem(p) {
  var user = validateUser(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  if (!isParticipant_(ex, user.UserID)) fail_('You are not part of this exchange', 403);

  var status = exchangeStatus_(ex);
  var reportable = [
    EXCHANGE_STATUS.APPROVED_AWAITING_INBOUND_PICKUP,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_COLLECTED,
    EXCHANGE_STATUS.INBOUND_IN_TRANSIT,
    EXCHANGE_STATUS.INBOUND_PARTIALLY_RECEIVED,
    EXCHANGE_STATUS.BOTH_RECEIVED_AT_CENTRE,
    EXCHANGE_STATUS.UNDER_INSPECTION,
    EXCHANGE_STATUS.INSPECTION_HOLD,
    EXCHANGE_STATUS.INSPECTION_REJECTED,
    EXCHANGE_STATUS.READY_FOR_OUTBOUND_DISPATCH,
    EXCHANGE_STATUS.OUTBOUND_PARTIALLY_DISPATCHED,
    EXCHANGE_STATUS.OUTBOUND_BOTH_DISPATCHED,
    EXCHANGE_STATUS.PARTIALLY_DELIVERED,
    EXCHANGE_STATUS.AWAITING_USER_CONFIRMATION
  ].indexOf(status) > -1;
  if (!reportable) fail_('A problem can only be reported on an active, approved exchange', 409);

  var reason = str_(p.reason, 'Problem type', { required: true, min: 3, max: 120 });
  var description = str_(p.description, 'Description', { max: 1000 });

  var dispute = {
    DisputeID: generateID('DP'),
    ExchangeID: ex.ExchangeID,
    ReportedByUserID: user.UserID,
    Reason: reason,
    Description: description,
    Status: 'OPEN',
    AdminNotes: '',
    CreatedAt: nowStamp_(),
    UpdatedAt: nowStamp_(),
    ResolvedAt: ''
  };
  appendRecord_(SHEET.DISPUTES, dispute);

  applyExchangeStatus_(ex, EXCHANGE_STATUS.DISPUTED, user, 'DISPUTE_OPENED', reason,
    { DisputeStatus: 'OPEN' });

  notify_(otherPartyId_(ex, user.UserID), ex.ExchangeID, 'Exchange problem reported',
    'A problem was reported for exchange ' + ex.ExchangeID + ': ' + reason + '. SwapShelf admin will investigate. Completion is paused.', 'WARNING');
  notifyAdmins_(ex.ExchangeID, 'Exchange dispute opened',
    user.Name + ' reported "' + reason + '" on exchange ' + ex.ExchangeID + '. Investigation required.', 'ACTION');

  return { message: 'Problem reported. SwapShelf admin will investigate.', data: stripRow_(dispute) };
}

function adminResolveExchangeDispute(p) {
  var admin = checkAdmin(p);
  var disputeId = str_(p.disputeId, 'Dispute ID', { required: true, max: 30 });
  var dispute = getSheetData(SHEET.DISPUTES).filter(function (d) { return d.DisputeID === disputeId; })[0];
  if (!dispute) fail_('Dispute not found', 404);

  var resolution = oneOf_(p.resolution, 'Resolution', DISPUTE_RESOLUTIONS, { required: true });
  var notes = str_(p.adminNotes, 'Admin notes', { max: 1500 });
  if (!notes) fail_('Add admin notes explaining the resolution');

  var ex = getExchangeOrFail_(dispute.ExchangeID);
  var stamp = nowStamp_();

  updateRecord_(SHEET.DISPUTES, dispute._row, {
    Status: resolution,
    AdminNotes: notes,
    UpdatedAt: stamp,
    ResolvedAt: (resolution === 'RESOLVED' || resolution === 'CANCELLED') ? stamp : ''
  });

  var current = exchangeStatus_(ex);

  if (resolution === 'CANCELLED') {
    releaseExchangeReservations_(ex.ExchangeID);
    applyExchangeStatus_(ex, EXCHANGE_STATUS.CANCELLED, admin, 'DISPUTE_CANCELLED', notes,
      { DisputeStatus: resolution });
    notifyBoth_(ex, 'Exchange cancelled after review',
      'Exchange ' + ex.ExchangeID + ' was cancelled after admin review. ' + notes, 'WARNING');
  } else if (resolution === 'RESOLVED') {
    if (isYes_(ex.RequesterConfirmed) && isYes_(ex.OwnerConfirmed)) {
      updateRecord_(SHEET.EXCHANGE, ex._row, { DisputeStatus: resolution });
      ex.DisputeStatus = resolution;
      completeExchange_(ex, admin);
    } else {
      applyExchangeStatus_(ex, EXCHANGE_STATUS.RESOLVED, admin, 'DISPUTE_RESOLVED', notes,
        { DisputeStatus: resolution });
      notifyBoth_(ex, 'Exchange dispute resolved',
        'The dispute for exchange ' + ex.ExchangeID + ' was resolved. ' + notes, 'SUCCESS');
    }
  } else if (resolution === 'RETURN_IN_PROGRESS' || resolution === 'REFUND_OR_RETURN_REQUIRED') {
    applyExchangeStatus_(ex, EXCHANGE_STATUS.RETURN_IN_PROGRESS, admin, 'RETURN_STARTED', notes,
      { DisputeStatus: resolution });
    notifyBoth_(ex, 'Return arrangement started',
      'A return has been arranged for exchange ' + ex.ExchangeID + '. SwapShelf admin will share courier details. ' + notes, 'INFO');
  } else {
    applyExchangeStatus_(ex, EXCHANGE_STATUS.UNDER_INVESTIGATION, admin, 'UNDER_INVESTIGATION', notes,
      { DisputeStatus: resolution });
    notifyBoth_(ex, 'Exchange under investigation',
      'SwapShelf admin is investigating exchange ' + ex.ExchangeID + '. You will be notified when it is resolved.', 'INFO');
  }

  logExchange_(ex.ExchangeID, admin, 'DISPUTE_UPDATED', current, exchangeStatus_(ex), resolution + ': ' + notes);
  return { message: 'Dispute updated', data: { DisputeID: disputeId, Status: resolution, ExchangeStatus: exchangeStatus_(ex) } };
}

function adminCancelExchange(p) {
  var admin = checkAdmin(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  if (isTerminalExchangeStatus_(exchangeStatus_(ex))) fail_('This exchange is already closed', 409);

  var reason = str_(p.reason, 'Cancellation reason', { required: true, min: 3, max: 400 });
  var from = exchangeStatus_(ex);

  releaseExchangeReservations_(ex.ExchangeID);
  applyExchangeStatus_(ex, EXCHANGE_STATUS.CANCELLED, admin, 'ADMIN_CANCELLED', reason,
    { DisputeStatus: 'CLOSED', AdminReason: reason });
  notifyBoth_(ex, 'Exchange cancelled',
    'Exchange ' + ex.ExchangeID + ' was cancelled by SwapShelf. Reason: ' + reason, 'WARNING');

  logExchange_(ex.ExchangeID, admin, 'CANCELLED', from, EXCHANGE_STATUS.CANCELLED, reason);
  return { message: 'Exchange cancelled and books released', data: stripRow_(ex) };
}

/* ───────────────────── NOTIFICATIONS ───────────────────── */

/**
 * The Notifications page only shows listing decisions (approved/rejected) and
 * WhatsApp follow-ups. Legacy chat, reservation and other informational rows
 * stay in the sheet but are not part of this page.
 */
function isDashboardNotification_(notification) {
  var reminderType = String(notification.ReminderType || '');
  if (/^EXCHANGE_/.test(reminderType)) return true;
  if (reminderType === 'WHATSAPP_FOLLOWUP' || reminderType === 'WHATSAPP_EXCHANGE_OFFER' || reminderType === 'BOOK_APPROVAL' || reminderType === 'BOOK_REJECTION') return true;
  var title = String(notification.Title || '');
  return title === 'Book deal follow-up' || title === 'Your book has been approved!' || title === 'Your book was not approved';
}

function getMyNotifications(p) {
  var user = validateUser(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var connections = toMap_(getSheetData(SHEET.CONNECTIONS), 'ConnectionID');
  var all = getSheetData(SHEET.NOTIFICATIONS)
    .filter(function (n) { return String(n.UserID) === String(user.UserID) && isDashboardNotification_(n); })
    .sort(function (a, b) {
      var difference = whatsAppTime_(b.CreatedAt) - whatsAppTime_(a.CreatedAt);
      return difference || (b._row - a._row);
    });

  var notifications = all.slice(0, 100).map(function (n) {
    var out = stripRow_(n);
    out.IsRead = isYes_(n.IsRead);

    var connection = n.ConnectionID ? connections[String(n.ConnectionID)] : null;
    if (!out.BookID && connection) out.BookID = connection.DealBookID || connection.BookID || '';
    if (!out.BookTitle && connection) out.BookTitle = connection.BookTitle || '';
    out.ConnectionStatus = connection ? String(connection.Status || '') : '';
    out.ConnectionType = connection ? String(connection.ConnectionType || '') : '';

    var book = out.BookID ? books[String(out.BookID)] : null;
    if (book) {
      out.BookTitle = out.BookTitle || book.Title;
      out.BookImage = book.ImageURL || '';
      out.BookStatus = book.Status || '';
    }
    return out;
  });
  var unread = all.filter(function (n) { return !isYes_(n.IsRead); }).length;

  return { message: 'Notifications loaded', data: { notifications: notifications, unread: unread } };
}

/* Reservation reminder scheduling. Reminder history is kept in NOTIFICATIONS. */
var RESERVATION_REMINDER_TRIGGER_HANDLER = 'runReservationReminderSweep';
var RESERVATION_REMINDER_TRIGGER_PROP = 'RESERVATION_REMINDER_TRIGGER_ID';
var RESERVATION_REMINDER_LAST_RUN_PROP = 'RESERVATION_REMINDER_LAST_RUN';
var RESERVATION_REMINDER_PERIODS = [
  { key: '24H', hours: 24, title: '24 hour reservation reminder', type: 'ACTION' },
  { key: '3D', hours: 72, title: '3 day reservation reminder', type: 'ACTION' },
  { key: '5D', hours: 120, title: '5 day reservation reminder', type: 'WARNING' },
  { key: '7D_URGENT', hours: 168, title: 'Urgent: update this reserved book', type: 'WARNING' }
];

function reservationDateMillis_(value) {
  if (!value) return NaN;
  if (value instanceof Date) return value.getTime();
  var match = String(value).match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4] || 0), Number(match[5] || 0), Number(match[6] || 0)).getTime();
  var parsed = new Date(value).getTime();
  return parsed;
}

function dueReservationReminderTypes_(reservationDate, nowDate) {
  var started = reservationDateMillis_(reservationDate), now = nowDate instanceof Date ? nowDate.getTime() : new Date(nowDate).getTime();
  if (!isFinite(started) || !isFinite(now) || now < started) return [];
  var elapsedHours = (now - started) / 3600000;
  return RESERVATION_REMINDER_PERIODS.filter(function (period) { return elapsedHours >= period.hours; }).map(function (period) { return period.key; });
}

function isBuyerConfirmationReminderDue_(requestedAt, nowDate) {
  var requested = reservationDateMillis_(requestedAt), now = nowDate instanceof Date ? nowDate.getTime() : new Date(nowDate).getTime();
  return isFinite(requested) && isFinite(now) && now >= requested + 48 * 3600000;
}

/** Run once manually after deployment; repeated runs leave exactly one hourly trigger. */
function installReservationReminderTrigger() {
  var existing = ScriptApp.getProjectTriggers();
  existing.forEach(function (trigger) {
    if (trigger.getHandlerFunction() === RESERVATION_REMINDER_TRIGGER_HANDLER) ScriptApp.deleteTrigger(trigger);
  });
  var trigger = ScriptApp.newTrigger(RESERVATION_REMINDER_TRIGGER_HANDLER).timeBased().everyHours(1).create();
  PropertiesService.getScriptProperties().setProperty(RESERVATION_REMINDER_TRIGGER_PROP, trigger.getUniqueId());
  return { installed: true, handler: RESERVATION_REMINDER_TRIGGER_HANDLER, triggerId: trigger.getUniqueId(), schedule: 'hourly', duplicateCount: 0 };
}

/** Time-driven entry point. A script lock and persisted history prevent duplicate sends. */
function runReservationReminderSweep() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { skipped: true, reason: 'Another reminder sweep is running' };
  var delivered = 0, urgent = 0, now = new Date();
  try {
    var connections = getSheetData(SHEET.CONNECTIONS);
    var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
    var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
    var history = getSheetData(SHEET.NOTIFICATIONS);
    connections.forEach(function (deal) {
      if (!isOwnerConfirmedDeal_(deal.DealStatus) || !deal.ReservationDate || deal.DealFollowUpStatus === 'RESOLVED') return;
      var book = books[deal.DealBookID || deal.BookID];
      if (!book || book.Status !== BOOK_STATUS.RESERVED) return;
      var ownerId = deal.DealOwnerID || deal.OwnerID;
      if (!ownerId || !users[ownerId]) return;
      var alreadySent = {};
      history.forEach(function (item) {
        if (String(item.ReminderDealID) === String(deal.DealID) && item.DeliveryStatus === 'DELIVERED') alreadySent[item.ReminderType] = true;
      });
      dueReservationReminderTypes_(deal.ReservationDate, now).forEach(function (periodKey) {
        if (alreadySent[periodKey]) {
          if (periodKey === '7D_URGENT' && deal.DealFollowUpStatus !== 'URGENT_UPDATE_REQUIRED') {
            updateRecord_(SHEET.CONNECTIONS, deal._row, { DealFollowUpStatus: 'URGENT_UPDATE_REQUIRED' });
            urgent++;
          }
          return;
        }
        var period = RESERVATION_REMINDER_PERIODS.filter(function (candidate) { return candidate.key === periodKey; })[0];
        if (!period) return;
        var isUrgent = periodKey === '7D_URGENT';
        var title = period.title;
        var message = isUrgent
          ? 'The reservation for "' + book.Title + '" has been open for 7 days. Please update the deal status in this conversation. The book will remain reserved until you choose an update.'
          : 'The reservation for "' + book.Title + '" is still open. Please update the deal status in this conversation.';
        var notification = {
          NotificationID: generateID('N'), UserID: ownerId, ConnectionID: deal.ConnectionID,
          Title: title, Message: message, Type: period.type, IsRead: 'No', CreatedAt: nowStamp_(),
          ReminderDealID: deal.DealID, ReminderType: periodKey, DeliveryStatus: 'DELIVERED'
        };
        try {
          appendRecord_(SHEET.NOTIFICATIONS, notification);
          history.push(notification);
          alreadySent[periodKey] = true;
          delivered++;
          if (isUrgent) {
            updateRecord_(SHEET.CONNECTIONS, deal._row, { DealFollowUpStatus: 'URGENT_UPDATE_REQUIRED' });
            urgent++;
          }
        } catch (err) {
          console.error('Reservation reminder delivery failed for ' + deal.DealID + ' (' + periodKey + '): ' + err);
          // Failed app notification stays eligible for retry on the next sweep.
        }
      });
    });
    connections.forEach(function (deal) {
      if (deal.DealStatus !== 'AWAITING_BUYER_CONFIRMATION' || !deal.BuyerConfirmationRequestedAt) return;
      var buyerId = String(deal.InterestedUserID || deal.RequesterID || '');
      if (!buyerId || !users[buyerId]) return;
      if (!isBuyerConfirmationReminderDue_(deal.BuyerConfirmationRequestedAt, now)) return;
      var reminderKey = 'BUYER_CONFIRMATION_48H';
      var reminderExists = history.some(function (item) {
        return String(item.ReminderDealID) === String(deal.DealID) && item.ReminderType === reminderKey && item.DeliveryStatus === 'DELIVERED';
      });
      if (deal.BuyerConfirmationReminderSentAt) return;
      if (reminderExists) {
        updateRecord_(SHEET.CONNECTIONS, deal._row, { BuyerConfirmationReminderSentAt: nowStamp_() });
        return;
      }
      var book = books[deal.DealBookID || deal.BookID];
      var notification = {
        NotificationID: generateID('N'), UserID: buyerId, ConnectionID: deal.ConnectionID,
        Title: 'Buyer confirmation reminder',
        Message: 'Please confirm or report an issue for the completed ' + (deal.DealOutcome === 'EXCHANGED' ? 'exchange' : 'sale') + (book ? ' of "' + book.Title + '"' : '') + '.',
        Type: 'WARNING', IsRead: 'No', CreatedAt: nowStamp_(), ReminderDealID: deal.DealID,
        ReminderType: reminderKey, DeliveryStatus: 'DELIVERED'
      };
      try {
        appendRecord_(SHEET.NOTIFICATIONS, notification);
        history.push(notification);
        updateRecord_(SHEET.CONNECTIONS, deal._row, { BuyerConfirmationReminderSentAt: nowStamp_() });
        delivered++;
      } catch (err) {
        console.error('Buyer confirmation reminder delivery failed for ' + deal.DealID + ': ' + err);
      }
    });
    PropertiesService.getScriptProperties().setProperty(RESERVATION_REMINDER_LAST_RUN_PROP, nowStamp_());
    return { delivered: delivered, urgentUpdates: urgent, checkedAt: nowStamp_() };
  } finally {
    lock.releaseLock();
  }
}

/** Manual, non-mutating scheduling check for Apps Script's Run menu. */
function testReservationReminderScheduling() {
  var started = new Date(2026, 0, 1, 12, 0, 0);
  var cases = [
    { hours: 23, expected: [] },
    { hours: 24, expected: ['24H'] },
    { hours: 72, expected: ['24H', '3D'] },
    { hours: 120, expected: ['24H', '3D', '5D'] },
    { hours: 168, expected: ['24H', '3D', '5D', '7D_URGENT'] }
  ];
  var results = cases.map(function (testCase) {
    var actual = dueReservationReminderTypes_(started, new Date(started.getTime() + testCase.hours * 3600000));
    return { elapsedHours: testCase.hours, passed: JSON.stringify(actual) === JSON.stringify(testCase.expected), actual: actual, expected: testCase.expected };
  });
  var buyerReminderCases = [
    { hours: 47, expected: false },
    { hours: 48, expected: true },
    { hours: 49, expected: true }
  ].map(function (testCase) {
    var actual = isBuyerConfirmationReminderDue_(started, new Date(started.getTime() + testCase.hours * 3600000));
    return { elapsedHours: testCase.hours, passed: actual === testCase.expected, actual: actual, expected: testCase.expected };
  });
  var triggers = ScriptApp.getProjectTriggers().filter(function (trigger) { return trigger.getHandlerFunction() === RESERVATION_REMINDER_TRIGGER_HANDLER; });
  var result = { passed: results.every(function (entry) { return entry.passed; }) && buyerReminderCases.every(function (entry) { return entry.passed; }), cases: results, buyerReminderCases: buyerReminderCases, reminderTriggerCount: triggers.length, triggerInstalled: triggers.length === 1 };
  Logger.log(JSON.stringify(result));
  return result;
}

function markNotificationRead(p) {
  var user = validateUser(p);
  var id = str_(p.notificationId, 'Notification ID', { required: true, max: 30 });
  var row = getSheetData(SHEET.NOTIFICATIONS).filter(function (n) {
    return n.NotificationID === id && n.UserID === user.UserID;
  })[0];
  if (!row) fail_('Notification not found', 404);
  updateRecord_(SHEET.NOTIFICATIONS, row._row, { IsRead: 'Yes' });
  return { message: 'Notification marked as read', data: { NotificationID: id } };
}

function markAllNotificationsRead(p) {
  var user = validateUser(p);
  getSheetData(SHEET.NOTIFICATIONS).forEach(function (n) {
    if (n.UserID === user.UserID && !isYes_(n.IsRead)) {
      updateRecord_(SHEET.NOTIFICATIONS, n._row, { IsRead: 'Yes' });
    }
  });
  return { message: 'All notifications marked as read', data: { unread: 0 } };
}

/* ───────────────────── EXCHANGE CENTRE CONFIG ───────────────────── */

var CENTRE_PROP_KEYS = {
  name: 'EXCHANGE_CENTRE_NAME',
  address: 'EXCHANGE_CENTRE_ADDRESS',
  phone: 'EXCHANGE_CENTRE_PHONE',
  hours: 'EXCHANGE_CENTRE_HOURS',
  contact: 'EXCHANGE_CENTRE_CONTACT'
};

function centreConfig_() {
  var props = PropertiesService.getScriptProperties();
  return {
    name: props.getProperty(CENTRE_PROP_KEYS.name) || 'SwapShelf Exchange Centre',
    address: props.getProperty(CENTRE_PROP_KEYS.address) || '',
    phone: props.getProperty(CENTRE_PROP_KEYS.phone) || '',
    hours: props.getProperty(CENTRE_PROP_KEYS.hours) || '',
    contact: props.getProperty(CENTRE_PROP_KEYS.contact) || ''
  };
}

function getExchangeCentre(p) {
  validateUser(p);
  var c = centreConfig_();
  return {
    message: 'Exchange centre details',
    data: {
      name: c.name,
      address: c.address,
      phone: c.phone,
      hours: c.hours,
      contact: c.contact,
      configured: !!(c.address || c.phone)
    }
  };
}

function adminSetExchangeCentre(p) {
  checkAdmin(p);
  var props = PropertiesService.getScriptProperties();
  var map = {
    centreName: CENTRE_PROP_KEYS.name,
    centreAddress: CENTRE_PROP_KEYS.address,
    centrePhone: CENTRE_PROP_KEYS.phone,
    centreHours: CENTRE_PROP_KEYS.hours,
    centreContact: CENTRE_PROP_KEYS.contact
  };
  Object.keys(map).forEach(function (key) {
    if (has_(p, key)) props.setProperty(map[key], str_(p[key], key, { max: 500 }));
  });
  return { message: 'Exchange centre details saved', data: centreConfig_() };
}

/* ───────────────────── USER SHIPMENT VIEW ───────────────────── */

function getMyExchangeShipments(p) {
  var user = validateUser(p);
  var ex = getExchangeOrFail_(p.exchangeId);
  if (!isParticipant_(ex, user.UserID)) fail_('You are not part of this exchange', 403);

  var shipments = getSheetData(SHEET.SHIPMENTS)
    .filter(function (s) { return s.ExchangeID === ex.ExchangeID; })
    .sort(function (a, b) { return a.ShipmentLeg > b.ShipmentLeg ? 1 : -1; })
    .map(safeShipment_);

  return { message: 'Shipments loaded', data: shipments };
}



