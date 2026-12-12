/**
 * WhatsApp click-to-chat connections.
 *
 * SwapShelf does not run an internal chat anymore. When a logged-in user is
 * interested in a book, the frontend asks this file to record the interest and
 * build a https://wa.me/... link. The actual conversation happens on WhatsApp.
 *
 * The existing CONNECTIONS sheet is reused. WhatsApp rows are identified by
 * ConnectionType = WHATSAPP_PURCHASE | WHATSAPP_EXCHANGE, so legacy chat and
 * exchange rows remain untouched.
 */

var WHATSAPP_CONNECTION = {
  PURCHASE: 'WHATSAPP_PURCHASE',
  EXCHANGE: 'WHATSAPP_EXCHANGE',
  CONTACTED: 'CONTACTED',
  SOLD: 'SOLD',
  EXCHANGED: 'EXCHANGED',
  NOT_COMPLETED: 'NOT_COMPLETED',
  BOOK_UNAVAILABLE: 'BOOK_UNAVAILABLE'
};

var WHATSAPP_FOLLOWUP_REMINDER = 'WHATSAPP_FOLLOWUP';

function isWhatsAppConnection_(connection) {
  return String((connection && connection.ConnectionType) || '').indexOf('WHATSAPP_') === 0;
}

/**
 * Additive schema guard for the two sheets the WhatsApp flow writes to.
 * `migrateConnectionDatabase()` is the full manual migration, but a live
 * deployment may be updated before that function is run. This appends only
 * missing headers so a WhatsApp click can never silently drop BookTitle,
 * ReminderType, or other notification metadata.
 */
function ensureWhatsAppHeaders_(sheetName, headers) {
  var sheet = getSheet_(sheetName);
  var lastCol = sheet.getLastColumn();
  var existing = lastCol > 0
    ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); })
    : [];
  if (existing.filter(String).length === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    return;
  }
  headers.forEach(function (header) {
    if (existing.indexOf(header) !== -1) return;
    lastCol++;
    sheet.getRange(1, lastCol).setValue(header);
    existing.push(header);
  });
}

function ensureWhatsAppSchema_() {
  ensureWhatsAppHeaders_(SHEET.CONNECTIONS, HEADERS.CONNECTIONS);
  ensureWhatsAppHeaders_(SHEET.NOTIFICATIONS, HEADERS.NOTIFICATIONS);
}

/**
 * Normalize a stored phone number to the international digits-only format that
 * wa.me expects. The registration form stores Indian mobiles as 10 digits, so
 * those are promoted to 91XXXXXXXXXX. Numbers that already carry a country code
 * (and are not Indian) are accepted as long as they look like E.164 digits.
 */
function normalizeWhatsAppNumber_(value) {
  var digits = String(value === undefined || value === null ? '' : value).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.indexOf('00') === 0) digits = digits.slice(2);

  if (/^[6-9]\d{9}$/.test(digits)) return '91' + digits;
  if (/^0[6-9]\d{9}$/.test(digits)) return '91' + digits.slice(1);
  if (/^91[6-9]\d{9}$/.test(digits)) return digits;

  // Accept a deliberately entered international number, but never guess a
  // country code for a short/local number.
  if (/^\d{8,15}$/.test(digits)) return digits;
  return '';
}

function whatsAppTime_(value) {
  if (!value) return 0;
  if (value instanceof Date) return value.getTime();
  var match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (match) {
    return new Date(
      Number(match[1]), Number(match[2]) - 1, Number(match[3]),
      Number(match[4]), Number(match[5]), Number(match[6])
    ).getTime();
  }
  var parsed = new Date(value).getTime();
  return isFinite(parsed) ? parsed : 0;
}

function whatsAppMessage_(bookTitle, connectionType) {
  var purpose = String(connectionType || '').toUpperCase() === 'EXCHANGE' ? 'Exchange' : 'Purchase';
  var title = String(bookTitle || '').replace(/[\r\n]+/g, ' ').trim();
  return "Hello! I found your book '" + title + "' on SwapShelf. I am interested in this book for " + purpose + '. Can we discuss further?';
}

function buildWhatsAppUrl_(number, bookTitle, connectionType) {
  return 'https://wa.me/' + number + '?text=' + encodeURIComponent(whatsAppMessage_(bookTitle, connectionType));
}

function whatsAppTypeLabel_(connectionType) {
  return String(connectionType || '') === WHATSAPP_CONNECTION.EXCHANGE ? 'Exchange' : 'Purchase';
}

function whatsAppConnectionView_(connection, books, users) {
  var bookId = String(connection.DealBookID || connection.BookID || '');
  var book = books[bookId];
  var bookTitle = String(connection.BookTitle || (book ? book.Title : '') || '(deleted book)');
  var owner = users[String(connection.OwnerID || connection.DealOwnerID || '')];
  var interested = users[String(connection.InterestedUserID || connection.RequesterID || '')];
  var status = String(connection.Status || connection.DealStatus || '');
  return {
    ConnectionID: connection.ConnectionID,
    BookID: bookId,
    BookTitle: bookTitle,
    BookImage: book ? book.ImageURL : '',
    BookStatus: book ? book.Status : '',
    OwnerID: String(connection.OwnerID || connection.DealOwnerID || ''),
    OwnerName: owner ? owner.Name : 'Unknown',
    InterestedUserID: String(connection.InterestedUserID || connection.RequesterID || ''),
    InterestedUserName: interested ? interested.Name : 'Unknown',
    ConnectionType: whatsAppTypeLabel_(connection.ConnectionType),
    ConnectionTypeValue: connection.ConnectionType,
    Message: connection.InitialMessage || whatsAppMessage_(book ? book.Title : '', connection.ConnectionType),
    Status: status,
    CreatedAt: connection.CreatedAt || '',
    UpdatedAt: connection.UpdatedAt || '',
    CompletedAt: connection.DealCompletedAt || '',
    Outcome: connection.DealOutcome || ''
  };
}

function notifyWhatsAppFollowUp_(ownerId, connectionId, bookTitle) {
  if (!ownerId) return;
  try {
    appendRecord_(SHEET.NOTIFICATIONS, {
      NotificationID: generateID('N'),
      UserID: ownerId,
      ConnectionID: connectionId,
      Title: 'Book deal follow-up',
      Message: "Someone has contacted you about your book '" + bookTitle + "' through WhatsApp. Have you completed the deal?",
      Type: 'ACTION',
      IsRead: 'No',
      CreatedAt: nowStamp_(),
      ReminderDealID: connectionId,
      ReminderType: WHATSAPP_FOLLOWUP_REMINDER,
      DeliveryStatus: 'DELIVERED'
    });
  } catch (err) {
    console.error('WhatsApp owner follow-up notification failed: ' + err);
  }
}

function markWhatsAppFollowUpsRead_(connectionId) {
  getSheetData(SHEET.NOTIFICATIONS).forEach(function (notification) {
    if (String(notification.ConnectionID) !== String(connectionId)) return;
    if (notification.ReminderType !== WHATSAPP_FOLLOWUP_REMINDER) return;
    if (isYes_(notification.IsRead)) return;
    try {
      updateRecord_(SHEET.NOTIFICATIONS, notification._row, { IsRead: 'Yes' });
    } catch (err) {
      console.error('Could not mark WhatsApp follow-up read: ' + err);
    }
  });
}

/**
 * Record a WhatsApp interest click and return the click-to-chat URL.
 *
 * Repeated clicks by the same interested user for the same book and the same
 * intent reuse the pending row (no duplicate admin/owner notification) while
 * still returning a working WhatsApp link. Once the owner resolves the
 * follow-up, a later click starts a fresh contact record.
 */
function recordWhatsAppConnection(p) {
  var user = validateUser(p);
  assertNoIdentityOverride_(p, user);
  // Authenticate first, then make sure the two target sheets have every
  // column the write needs before any row is appended.
  ensureWhatsAppSchema_();

  var rawType = oneOf_(p.connectionType, 'Connection type', ['PURCHASE', 'EXCHANGE'], { required: true });
  var type = rawType === 'EXCHANGE' ? WHATSAPP_CONNECTION.EXCHANGE : WHATSAPP_CONNECTION.PURCHASE;
  var book = getBookOrFail_(str_(p.bookId, 'Book ID', { required: true, max: 40 }));

  if (String(book.SellerID) === String(user.UserID)) fail_('This is your own listing. You cannot connect to yourself.', 400);
  if (book.Status !== BOOK_STATUS.AVAILABLE || book.ReservedExchangeID) fail_('This book is not available right now.', 409);
  if (type === WHATSAPP_CONNECTION.PURCHASE && !isSellable_(book.ListingType)) fail_('This book is not listed for sale.', 400);
  if (type === WHATSAPP_CONNECTION.EXCHANGE && !isExchangeable_(book.ListingType)) fail_('This book is not listed for exchange.', 400);
  if (isUserBlocked_(user.UserID, book.SellerID)) fail_('A participant has blocked this connection.', 403);

  var owner = getSheetData(SHEET.USERS).filter(function (candidate) {
    return String(candidate.UserID) === String(book.SellerID);
  })[0];
  if (!owner) fail_('This listing has no owner on record, so WhatsApp cannot be opened.', 409);

  var whatsAppNumber = normalizeWhatsAppNumber_(owner.Phone);
  if (!whatsAppNumber) {
    fail_('The owner has not added a valid WhatsApp number yet. Please try another book or check back later.', 409);
  }
  var viewerNumber = normalizeWhatsAppNumber_(user.Phone);
  if (viewerNumber && viewerNumber === whatsAppNumber) {
    fail_('This listing uses your own WhatsApp number, so there is nobody else to contact.', 400);
  }

  var now = nowStamp_();
  var existing = getSheetData(SHEET.CONNECTIONS).filter(function (connection) {
    return isWhatsAppConnection_(connection) &&
      String(connection.RequesterID) === String(user.UserID) &&
      String(connection.BookID) === String(book.BookID) &&
      String(connection.ConnectionType) === type;
  }).sort(function (a, b) { return whatsAppTime_(b.CreatedAt) - whatsAppTime_(a.CreatedAt); })[0];

  if (existing && String(existing.Status) === WHATSAPP_CONNECTION.CONTACTED) {
    return {
      message: 'Connection already recorded',
      data: Object.assign(whatsAppConnectionView_(existing, toMap_(getSheetData(SHEET.BOOKS), 'BookID'), toMap_(getSheetData(SHEET.USERS), 'UserID')), {
        WhatsAppURL: buildWhatsAppUrl_(whatsAppNumber, book.Title, rawType),
        IsDuplicate: true
      })
    };
  }

  var connectionId = generateID('CN');
  var message = whatsAppMessage_(book.Title, rawType);
  var connection = {
    ConnectionID: connectionId,
    RequesterID: user.UserID,
    OwnerID: owner.UserID,
    BookID: book.BookID,
    BookTitle: book.Title,
    OfferedBookID: '',
    ConnectionType: type,
    InitialMessage: message,
    Status: WHATSAPP_CONNECTION.CONTACTED,
    CreatedAt: now,
    UpdatedAt: now,
    AcceptedAt: now,
    RejectedAt: '',
    ClosedAt: '',
    InterestedUserID: user.UserID,
    DealBookID: book.BookID,
    DealOwnerID: owner.UserID,
    DealInitiatedAt: now,
    DealStatus: WHATSAPP_CONNECTION.CONTACTED,
    DealFollowUpStatus: 'PENDING'
  };

  appendRecord_(SHEET.CONNECTIONS, connection);
  auditConnection_(connection, user.UserID, 'WHATSAPP_CONTACTED', '', WHATSAPP_CONNECTION.CONTACTED, rawType);

  notifyActiveAdmins_(connectionId, 'New WhatsApp connection',
    user.Name + ' contacted ' + owner.Name + ' about "' + book.Title + '" for ' + rawType.toLowerCase() + '.');
  notifyWhatsAppFollowUp_(owner.UserID, connectionId, book.Title);

  return {
    message: 'WhatsApp connection recorded',
    data: Object.assign(whatsAppConnectionView_(connection, toMap_(getSheetData(SHEET.BOOKS), 'BookID'), toMap_(getSheetData(SHEET.USERS), 'UserID')), {
      WhatsAppURL: buildWhatsAppUrl_(whatsAppNumber, book.Title, rawType),
      IsDuplicate: false
    })
  };
}

/** Read-only WhatsApp contact history for the logged-in user (buyer or owner). */
function getMyConnectionHistory(p) {
  var user = validateUser(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var rows = getSheetData(SHEET.CONNECTIONS).filter(function (connection) {
    return isWhatsAppConnection_(connection) &&
      (String(connection.RequesterID) === String(user.UserID) || String(connection.OwnerID) === String(user.UserID));
  }).sort(function (a, b) { return whatsAppTime_(b.CreatedAt) - whatsAppTime_(a.CreatedAt); })
    .slice(0, 100)
    .map(function (connection) {
      var out = whatsAppConnectionView_(connection, books, users);
      out.MyRole = String(connection.OwnerID) === String(user.UserID) ? 'OWNER' : 'INTERESTED';
      out.FollowUpPending = String(connection.Status) === WHATSAPP_CONNECTION.CONTACTED;
      return out;
    });
  return { message: 'Connection history loaded', data: rows };
}

/** Pending owner follow-ups: who contacted me about which book? */
function getOwnerContactFollowUps(p) {
  var user = validateUser(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var rows = getSheetData(SHEET.CONNECTIONS).filter(function (connection) {
    if (!isWhatsAppConnection_(connection)) return false;
    if (String(connection.OwnerID) !== String(user.UserID)) return false;
    if (String(connection.Status) !== WHATSAPP_CONNECTION.CONTACTED) return false;
    var book = books[String(connection.BookID)];
    return !!book && book.Status === BOOK_STATUS.AVAILABLE;
  }).sort(function (a, b) { return whatsAppTime_(b.CreatedAt) - whatsAppTime_(a.CreatedAt); })
    .map(function (connection) {
      var out = whatsAppConnectionView_(connection, books, users);
      out.FollowUpPending = true;
      return out;
    });
  return { message: 'Owner follow-ups loaded', data: rows };
}

/**
 * Owner/admin outcome for a WhatsApp contact. This is the only place the new
 * flow marks a book Sold or Exchanged; clicking WhatsApp never does.
 */
function confirmWhatsAppDeal(p) {
  var actor = validateUser(p);
  // Authenticate first; the guard only adds missing columns on a valid call.
  ensureWhatsAppSchema_();
  var connectionId = str_(p.connectionId, 'Connection ID', { required: true, max: 40 });
  var decision = oneOf_(p.decision, 'Deal outcome', ['SOLD', 'EXCHANGED', 'NOT_COMPLETED'], { required: true });
  var connection = connectionById_(connectionId);
  if (!connection || !isWhatsAppConnection_(connection)) fail_('Connection not found', 404);

  var isOwner = String(connection.OwnerID) === String(actor.UserID);
  var isAdmin = actor.Role === ROLE.ADMIN;
  if (!isOwner && !isAdmin) fail_('Only the book owner or an administrator can update this deal', 403);
  if (String(connection.Status) !== WHATSAPP_CONNECTION.CONTACTED) fail_('This contact has already been updated', 409);

  var book = getBookOrFail_(connection.BookID);
  if (String(book.SellerID) !== String(connection.OwnerID)) fail_('The book owner no longer matches this connection', 409);
  if (book.Status !== BOOK_STATUS.AVAILABLE) fail_('This book is no longer available to update', 409);

  var nextBookStatus = book.Status;
  if (decision === 'SOLD') {
    if (!isSellable_(book.ListingType)) fail_('This listing is not available for sale', 409);
    nextBookStatus = BOOK_STATUS.SOLD;
  } else if (decision === 'EXCHANGED') {
    if (!isExchangeable_(book.ListingType)) fail_('This listing is not available for exchange', 409);
    nextBookStatus = BOOK_STATUS.EXCHANGED;
  }

  var now = nowStamp_();
  var completed = decision !== 'NOT_COMPLETED';
  var previousBookStatus = book.Status;
  try {
    if (completed) {
      updateRecord_(SHEET.BOOKS, book._row, { Status: nextBookStatus, CompletedDate: now, FollowUpDate: '' });
    }
    updateRecord_(SHEET.CONNECTIONS, connection._row, {
      Status: decision,
      DealStatus: decision,
      DealFollowUpStatus: 'RESOLVED',
      FollowUpDate: now,
      DealCompletedAt: completed ? now : '',
      DealOutcome: completed ? decision : '',
      UpdatedAt: now
    });
  } catch (err) {
    if (completed) {
      try { updateRecord_(SHEET.BOOKS, book._row, { Status: previousBookStatus, CompletedDate: book.CompletedDate || '', FollowUpDate: book.FollowUpDate || '' }); } catch (rollbackError) { console.error('Could not roll back book status: ' + rollbackError); }
    }
    throw err;
  }

  auditConnection_(connection, actor.UserID, 'WHATSAPP_DEAL_' + decision, WHATSAPP_CONNECTION.CONTACTED, decision, book.BookID);
  markWhatsAppFollowUpsRead_(connectionId);

  var ownerId = connection.OwnerID;
  var interestedId = connection.InterestedUserID || connection.RequesterID;
  var outcomeText = decision === 'SOLD' ? 'sold' : decision === 'EXCHANGED' ? 'exchanged' : 'not completed';

  notifyConnection_(interestedId, connectionId, 'Book deal update',
    'The owner updated the deal for "' + book.Title + '": ' + outcomeText + '.', completed ? 'SUCCESS' : 'INFO');

  if (isAdmin && !isOwner) {
    notifyConnection_(ownerId, connectionId, 'Book deal update',
      'An administrator marked "' + book.Title + '" as ' + outcomeText + ' after a WhatsApp contact.', 'INFO');
  }

  if (completed) {
    // Other interested users can no longer complete a deal for this book.
    getSheetData(SHEET.CONNECTIONS).forEach(function (other) {
      if (String(other.ConnectionID) === connectionId) return;
      if (!isWhatsAppConnection_(other)) return;
      if (String(other.BookID) !== String(book.BookID)) return;
      if (String(other.Status) !== WHATSAPP_CONNECTION.CONTACTED) return;
      try {
        updateRecord_(SHEET.CONNECTIONS, other._row, {
          Status: WHATSAPP_CONNECTION.BOOK_UNAVAILABLE,
          DealStatus: WHATSAPP_CONNECTION.BOOK_UNAVAILABLE,
          DealFollowUpStatus: 'RESOLVED',
          UpdatedAt: now
        });
        markWhatsAppFollowUpsRead_(other.ConnectionID);
        notifyConnection_(other.InterestedUserID || other.RequesterID, other.ConnectionID,
          'Book no longer available', '"' + book.Title + '" has been marked ' + outcomeText + ' by the owner.', 'INFO');
      } catch (err) {
        console.error('Could not close competing WhatsApp contact: ' + err);
      }
    });
  }

  return {
    message: decision === 'NOT_COMPLETED' ? 'Deal marked as not completed; the book remains available' : 'Book marked as ' + outcomeText,
    data: {
      ConnectionID: connectionId,
      Status: decision,
      BookID: book.BookID,
      BookStatus: nextBookStatus,
      Outcome: completed ? decision : '',
      CompletedAt: completed ? now : ''
    }
  };
}

/** Admin list of WhatsApp contact events (newest first). */
function getAdminConnections(p) {
  checkAdmin(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var rows = getSheetData(SHEET.CONNECTIONS).filter(isWhatsAppConnection_)
    .sort(function (a, b) { return whatsAppTime_(b.CreatedAt) - whatsAppTime_(a.CreatedAt); })
    .slice(0, 500)
    .map(function (connection) {
      var out = whatsAppConnectionView_(connection, books, users);
      out.FollowUpPending = String(connection.Status) === WHATSAPP_CONNECTION.CONTACTED;
      return out;
    });
  return { message: 'WhatsApp connections loaded', data: rows };
}
