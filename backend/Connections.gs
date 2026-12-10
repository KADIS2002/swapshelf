/** Connection requests, accepted conversations, privacy controls, and moderation. */
var CONNECTION_TYPE = { SALE_ENQUIRY: 'SALE_ENQUIRY', BOOK_EXCHANGE: 'BOOK_EXCHANGE' };
var CONNECTION_STATE = { PENDING: 'PENDING', ACCEPTED: 'ACCEPTED', REJECTED: 'REJECTED', CLOSED: 'CLOSED', BLOCKED: 'BLOCKED' };
var CONVERSATION_REPORT_STATE = { PENDING: 'PENDING', REVIEWED: 'REVIEWED', RESOLVED: 'RESOLVED' };

function connectionById_(id) {
  return getSheetData(SHEET.CONNECTIONS).filter(function (c) { return String(c.ConnectionID) === String(id); })[0];
}

// ACCEPTED remains supported for deals created before the structured flow.
function isOwnerConfirmedDeal_(status) {
  return ['OWNER_CONFIRMED', 'ACCEPTED', 'WAITING_FOR_OTHER_USER'].indexOf(String(status || '').toUpperCase()) >= 0;
}

function activeExchangeDealForBook_(bookId) {
  var id = String(bookId || '');
  return getSheetData(SHEET.CONNECTIONS).filter(function (deal) {
    return deal.ConnectionType === CONNECTION_TYPE.BOOK_EXCHANGE && !!deal.OfferedBookID &&
      isOwnerConfirmedDeal_(deal.DealStatus) &&
      (String(deal.DealBookID || deal.BookID) === id || String(deal.OfferedBookID) === id);
  })[0] || null;
}

function connectionParticipants_(connection, user) {
  if (connection.RequesterID !== user.UserID && connection.OwnerID !== user.UserID) {
    fail_('You are not a participant in this connection', 403);
  }
  return connection.RequesterID === user.UserID ? connection.OwnerID : connection.RequesterID;
}

function isUserBlocked_(userA, userB) {
  return getSheetData(SHEET.USER_BLOCKS).some(function (b) {
    return (b.BlockerID === userA && b.BlockedUserID === userB) ||
      (b.BlockerID === userB && b.BlockedUserID === userA);
  });
}

/**
 * The authenticated token is the only source of identity. If a client also
 * sends a user ID field, it must match the token or the call is rejected.
 */
function assertNoIdentityOverride_(p, user) {
  var claimed = [p && p.userId, p && p.requesterId, p && p.senderId, p && p.currentUserId]
    .filter(function (v) { return v !== undefined && v !== null && String(v).trim() !== ''; })[0];
  if (claimed !== undefined && String(claimed).trim() !== String(user.UserID)) {
    fail_('You can only act as the authenticated user', 403);
  }
}

function auditConnection_(connection, actorId, action, previousStatus, newStatus, details) {
  appendRecord_(SHEET.CONNECTION_AUDIT, {
    AuditID: generateID('CA'), ConnectionID: connection.ConnectionID, ActorID: actorId,
    Action: action, PreviousStatus: previousStatus || '', NewStatus: newStatus || '',
    Details: String(details || '').slice(0, 1000), CreatedAt: nowStamp_()
  });
}

function notifyConnection_(userId, connectionId, title, message, type) {
  if (!userId) return;
  try {
    appendRecord_(SHEET.NOTIFICATIONS, {
      NotificationID: generateID('N'), UserID: userId, ConnectionID: connectionId || '',
      Title: String(title || '').slice(0, 140), Message: String(message || '').slice(0, 1000),
      Type: type || 'INFO', IsRead: 'No', CreatedAt: nowStamp_()
    });
  } catch (err) { console.error('Connection notification failed: ' + err); }
}

function notifyActiveAdmins_(connectionId, title, message) {
  getSheetData(SHEET.USERS).filter(function (u) { return u.Role === ROLE.ADMIN && u.Status === 'Active'; })
    .forEach(function (admin) { notifyConnection_(admin.UserID, connectionId, title, message, 'ACTION'); });
}

function requireConnectionParticipant_(p, allowedStatuses) {
  var user = validateUser(p);
  var id = str_(p.connectionId, 'Connection ID', { required: true, max: 40 });
  var connection = connectionById_(id);
  if (!connection) fail_('Connection not found', 404);
  var otherId = connectionParticipants_(connection, user);
  if (allowedStatuses.indexOf(connection.Status) === -1) fail_('This conversation is not available', 403);
  if (isUserBlocked_(user.UserID, otherId)) fail_('This conversation is blocked', 403);
  return { user: user, otherId: otherId, connection: connection };
}

function createConnectionRequest(p) {
  var requester = validateUser(p);
  var type = oneOf_(p.connectionType, 'Connection type',
    [CONNECTION_TYPE.SALE_ENQUIRY, CONNECTION_TYPE.BOOK_EXCHANGE], { required: true });
  var bookId = str_(p.bookId, 'Book ID', { required: true, max: 40 });
  var wanted = getBookOrFail_(bookId);
  if (wanted.SellerID === requester.UserID) fail_('You cannot request your own book', 400);
  if (wanted.Status !== BOOK_STATUS.AVAILABLE || wanted.ReservedExchangeID) fail_('The requested book is not available', 409);

  var offeredId = '';
  if (type === CONNECTION_TYPE.SALE_ENQUIRY) {
    if (!isSellable_(wanted.ListingType)) fail_('This book is not listed for sale');
  } else {
    offeredId = str_(p.offeredBookId, 'Offered book ID', { required: true, max: 40 });
    if (offeredId === wanted.BookID) fail_('Choose a different book to offer');
    var offered = getBookOrFail_(offeredId);
    if (offered.SellerID !== requester.UserID) fail_('You can only offer a book that belongs to you', 403);
    if (offered.Status !== BOOK_STATUS.AVAILABLE || offered.ReservedExchangeID || !isExchangeable_(offered.ListingType)) {
      fail_('Your offered book must be available and listed for exchange');
    }
    if (!isExchangeable_(wanted.ListingType)) fail_('The requested book is not listed for exchange');
  }
  if (isUserBlocked_(requester.UserID, wanted.SellerID)) fail_('A participant has blocked this connection', 403);

  var active = getSheetData(SHEET.CONNECTIONS).some(function (c) {
    var existingBookId = c.BookID || c.WantedBookID;
    var existingStatus = String(c.Status || c.ExchangeStatus || '').toUpperCase();
    return c.RequesterID === requester.UserID && existingBookId === wanted.BookID &&
      (existingStatus === CONNECTION_STATE.PENDING || existingStatus === CONNECTION_STATE.ACCEPTED || existingStatus === CONNECTION_STATE.BLOCKED || existingStatus === 'PENDING_OWNER_APPROVAL');
  });
  if (active) fail_('You already have an active request for this book', 409);

  var timestamp = nowStamp_();
  var connection = {
    ConnectionID: generateID('CN'), RequesterID: requester.UserID, OwnerID: wanted.SellerID,
    BookID: wanted.BookID, OfferedBookID: offeredId, ConnectionType: type,
    InitialMessage: str_(p.message, 'Message', { max: 3000 }) || '',
    Status: CONNECTION_STATE.PENDING, CreatedAt: timestamp, UpdatedAt: timestamp,
    AcceptedAt: '', RejectedAt: '', ClosedAt: ''
  };
  appendRecord_(SHEET.CONNECTIONS, connection);
  auditConnection_(connection, requester.UserID, 'REQUEST_CREATED', '', CONNECTION_STATE.PENDING, type);
  notifyConnection_(wanted.SellerID, connection.ConnectionID,
    type === CONNECTION_TYPE.SALE_ENQUIRY ? 'New sale enquiry' : 'New exchange request',
    requester.Name + ' is interested in "' + wanted.Title + '".', 'ACTION');
  return { message: 'Connection request sent', data: connection };
}

/**
 * Open (or create) the private conversation for a book and a connection intent.
 *
 * SwapShelf no longer gates chat behind owner approval: clicking BUY THIS BOOK
 * or REQUEST EXCHANGE opens the conversation immediately. A conversation is
 * reused when one already exists between the same two users for the same book,
 * with the conversation intent updated to the button that was clicked.
 */
function startBookConversation(p) {
  var requester = validateUser(p);
  assertNoIdentityOverride_(p, requester);
  var rawType = str_(p.connectionType || p.intent, 'Connection type', { required: true, max: 40 }).toUpperCase();
  var type = rawType === 'BUY' ? CONNECTION_TYPE.SALE_ENQUIRY :
    rawType === 'EXCHANGE' ? CONNECTION_TYPE.BOOK_EXCHANGE : rawType;
  if ([CONNECTION_TYPE.SALE_ENQUIRY, CONNECTION_TYPE.BOOK_EXCHANGE].indexOf(type) === -1) {
    fail_('Connection type must be BUY or EXCHANGE');
  }
  var bookId = str_(p.bookId, 'Book ID', { required: true, max: 40 });
  var wanted = getBookOrFail_(bookId);

  // The book row is authoritative for ownership; a supplied owner ID may only
  // confirm it, never replace it.
  var claimedOwner = str_(p.ownerId || p.sellerId, 'Book owner', { max: 40 });
  if (claimedOwner && claimedOwner !== String(wanted.SellerID)) {
    fail_('The book owner does not match this listing', 403);
  }

  if (wanted.SellerID === requester.UserID) fail_('This is your own listing', 400);
  if (wanted.Status !== BOOK_STATUS.AVAILABLE || wanted.ReservedExchangeID) {
    fail_('This book is not available right now', 409);
  }
  if (type === CONNECTION_TYPE.SALE_ENQUIRY && !isSellable_(wanted.ListingType)) {
    fail_('This book is not listed for sale');
  }
  if (type === CONNECTION_TYPE.BOOK_EXCHANGE && !isExchangeable_(wanted.ListingType)) {
    fail_('This book is not listed for exchange');
  }
  var offeredBook = null;
  var offerDescription = str_(p.offerDescription, 'Offer description', { max: 1000 });
  if (type === CONNECTION_TYPE.BOOK_EXCHANGE) {
    var offeredBookId = str_(p.offeredBookId, 'Offering book', { required: true, max: 40 });
    if (offeredBookId === String(wanted.BookID)) fail_('Choose a different book to offer');
    offeredBook = getBookOrFail_(offeredBookId);
    if (String(offeredBook.SellerID) !== String(requester.UserID)) fail_('You can only offer a book that belongs to you', 403);
    if (offeredBook.Status !== BOOK_STATUS.AVAILABLE || offeredBook.ReservedExchangeID || !isExchangeable_(offeredBook.ListingType)) {
      fail_('Your offering book must be approved, available, and listed for exchange', 409);
    }
    if (!offerDescription) fail_('Add a description for your exchange offer');
  }
  if (isUserBlocked_(requester.UserID, wanted.SellerID)) {
    fail_('A participant has blocked this connection', 403);
  }

  var existing = getSheetData(SHEET.CONNECTIONS).filter(function (c) {
    return c.RequesterID === requester.UserID &&
      String(c.OwnerID) === String(wanted.SellerID) &&
      String(c.BookID) === String(wanted.BookID) && String(c.ConnectionType) === type;
  }).sort(function (a, b) { return b._row - a._row; })[0];
  if (existing && existing.Status === CONNECTION_STATE.BLOCKED) fail_('This conversation is blocked', 403);

  var activeDealStatuses = ['PENDING', 'OWNER_CONFIRMED', 'ACCEPTED'];
  var allConnections = getSheetData(SHEET.CONNECTIONS);
  var activeOnRequestedBook = allConnections.some(function (c) {
    return String(c.InterestedUserID || c.RequesterID) === String(requester.UserID) &&
      (String(c.DealBookID || c.BookID) === String(wanted.BookID) || String(c.OfferedBookID || '') === String(wanted.BookID)) &&
      activeDealStatuses.indexOf(String(c.DealStatus || '').toUpperCase()) >= 0;
  });
  var reservationOnRequestedBook = allConnections.some(function (c) {
    return (String(c.DealBookID || c.BookID) === String(wanted.BookID) || String(c.OfferedBookID || '') === String(wanted.BookID)) && isOwnerConfirmedDeal_(c.DealStatus);
  });
  if (activeOnRequestedBook && !(existing && activeDealStatuses.indexOf(String(existing.DealStatus || '').toUpperCase()) >= 0)) {
    fail_('This listing already has an active deal request', 409);
  }
  if (reservationOnRequestedBook && !(existing && isOwnerConfirmedDeal_(existing.DealStatus))) fail_('This listing is still part of an active reservation', 409);
  if (offeredBook && allConnections.some(function (c) {
    return String(c.InterestedUserID || c.RequesterID) === String(requester.UserID) && c.ConnectionID !== (existing && existing.ConnectionID) &&
      (String(c.DealBookID || c.BookID) === String(offeredBook.BookID) || String(c.OfferedBookID || '') === String(offeredBook.BookID)) &&
      activeDealStatuses.indexOf(String(c.DealStatus || '').toUpperCase()) >= 0;
  })) fail_('Your offering book is already part of an active deal', 409);
  if (offeredBook && allConnections.some(function (c) {
    return (String(c.DealBookID || c.BookID) === String(offeredBook.BookID) || String(c.OfferedBookID || '') === String(offeredBook.BookID)) && isOwnerConfirmedDeal_(c.DealStatus);
  })) fail_('Your offering book is still part of an active reservation', 409);

  if (existing && existing.DealID && activeDealStatuses.indexOf(String(existing.DealStatus || '').toUpperCase()) >= 0) {
    if (existing.Status !== CONNECTION_STATE.ACCEPTED) {
      var reopenedAt = nowStamp_();
      updateRecord_(SHEET.CONNECTIONS, existing._row, { Status: CONNECTION_STATE.ACCEPTED, AcceptedAt: existing.AcceptedAt || reopenedAt, ClosedAt: '', UpdatedAt: reopenedAt });
      auditConnection_(existing, requester.UserID, 'CONVERSATION_REOPENED', existing.Status, CONNECTION_STATE.ACCEPTED, existing.DealID || '');
      notifyConnection_(wanted.SellerID, existing.ConnectionID, 'Deal conversation reopened', requester.Name + ' reopened the conversation about "' + wanted.Title + '".', 'ACTION');
    }
    return { message: 'Deal conversation ready', data: {
      ConversationID: existing.ConnectionID, ConnectionID: existing.ConnectionID,
      Status: CONNECTION_STATE.ACCEPTED, ConnectionType: type,
      ConnectionIntent: type === CONNECTION_TYPE.BOOK_EXCHANGE ? 'EXCHANGE' : 'BUY',
      RequesterID: requester.UserID, CurrentUserID: requester.UserID, OwnerID: wanted.SellerID,
      BookID: wanted.BookID, BookTitle: wanted.Title, BookImage: wanted.ImageURL || '',
      BookAuthor: wanted.Author || '', BookCondition: wanted.Condition || '',
      BookListingType: wanted.ListingType || '', BookStatus: wanted.Status || '',
      DealID: existing.DealID, DealStatus: existing.DealStatus, IsNew: false
    } };
  }
  // A declined or released deal stays in history. Start a fresh conversation
  // row for the next request instead of overwriting its recorded response.
  if (existing && existing.DealID) existing = null;

  var now = nowStamp_();
  var dealId = generateID('DL');

  if (existing) {
    if (existing.Status === CONNECTION_STATE.BLOCKED) {
      fail_('This conversation is blocked', 403);
    }
    var changes = {
      DealID: dealId, DealBookID: wanted.BookID, DealOwnerID: wanted.SellerID,
      InterestedUserID: requester.UserID, DealInitiatedAt: now, ReservationDate: '',
      DealStatus: 'PENDING', OwnerResponse: '', OwnerResponseAt: '',
      OfferedBookID: offeredBook ? offeredBook.BookID : '',
      InitialMessage: offerDescription, UpdatedAt: now
    }, shouldNotify = true;
    if (existing.Status !== CONNECTION_STATE.ACCEPTED) {
      changes.Status = CONNECTION_STATE.ACCEPTED;
      changes.AcceptedAt = existing.AcceptedAt || now;
      changes.ClosedAt = '';
      changes.UpdatedAt = now;
      shouldNotify = true;
    }
    if (String(existing.ConnectionType) !== type) {
      changes.ConnectionType = type;
      changes.UpdatedAt = now;
      shouldNotify = true;
    }
    if (Object.keys(changes).length) {
      updateRecord_(SHEET.CONNECTIONS, existing._row, changes);
      auditConnection_(existing, requester.UserID, 'DEAL_INITIATED', existing.DealStatus || '', 'PENDING', dealId);
      auditConnection_(existing, requester.UserID,
        existing.Status !== CONNECTION_STATE.ACCEPTED ? 'CONVERSATION_REOPENED' : 'CONVERSATION_INTENT_UPDATED',
        existing.Status, CONNECTION_STATE.ACCEPTED, type + ' intent');
      if (shouldNotify) {
        notifyConnection_(wanted.SellerID, existing.ConnectionID,
          type === CONNECTION_TYPE.SALE_ENQUIRY ? 'New buying enquiry' : 'New exchange enquiry',
          requester.Name + ' opened a chat about "' + wanted.Title + '".', 'ACTION');
      }
    }
    return {
      message: 'Conversation ready',
      data: {
        ConversationID: existing.ConnectionID,
        ConnectionID: existing.ConnectionID,
        Status: CONNECTION_STATE.ACCEPTED,
        ConnectionType: type,
        ConnectionIntent: type === CONNECTION_TYPE.BOOK_EXCHANGE ? 'EXCHANGE' : 'BUY',
        RequesterID: requester.UserID,
        CurrentUserID: requester.UserID,
        BookID: wanted.BookID,
        OwnerID: wanted.SellerID,
        BookTitle: wanted.Title,
        BookImage: wanted.ImageURL || '',
        BookAuthor: wanted.Author || '',
        BookCondition: wanted.Condition || '',
        BookListingType: wanted.ListingType || '',
        BookStatus: wanted.Status || '',
        DealID: dealId, DealStatus: 'PENDING',
        OfferedBookID: offeredBook ? offeredBook.BookID : '',
        OfferedBookTitle: offeredBook ? offeredBook.Title : '',
        OfferedBookImage: offeredBook ? offeredBook.ImageURL || '' : '',
        OfferedBookAuthor: offeredBook ? offeredBook.Author || '' : '',
        OfferedBookCondition: offeredBook ? offeredBook.Condition || '' : '',
        OfferDescription: offerDescription,
        IsNew: false
      }
    };
  }

  var connection = {
    ConnectionID: generateID('CN'),
    RequesterID: requester.UserID,
    OwnerID: wanted.SellerID,
    BookID: wanted.BookID,
    OfferedBookID: offeredBook ? offeredBook.BookID : '',
    ConnectionType: type,
    InitialMessage: offerDescription,
    Status: CONNECTION_STATE.ACCEPTED,
    CreatedAt: now,
    UpdatedAt: now,
    AcceptedAt: now,
    RejectedAt: '',
    ClosedAt: '', DealID: dealId, DealBookID: wanted.BookID,
    DealOwnerID: wanted.SellerID, InterestedUserID: requester.UserID,
    DealInitiatedAt: now, ReservationDate: '', DealStatus: 'PENDING',
    OwnerResponse: '', OwnerResponseAt: ''
  };
  appendRecord_(SHEET.CONNECTIONS, connection);
  auditConnection_(connection, requester.UserID, 'CONVERSATION_STARTED', '', CONNECTION_STATE.ACCEPTED, type);
  auditConnection_(connection, requester.UserID, 'DEAL_INITIATED', '', 'PENDING', dealId);
  notifyConnection_(wanted.SellerID, connection.ConnectionID,
    type === CONNECTION_TYPE.SALE_ENQUIRY ? 'New buying enquiry' : 'New exchange enquiry',
    requester.Name + ' opened a chat about "' + wanted.Title + '".', 'ACTION');
  return {
    message: 'Conversation started',
    data: {
      ConversationID: connection.ConnectionID,
      ConnectionID: connection.ConnectionID,
      Status: connection.Status,
      ConnectionType: type,
      ConnectionIntent: type === CONNECTION_TYPE.BOOK_EXCHANGE ? 'EXCHANGE' : 'BUY',
      RequesterID: requester.UserID,
      CurrentUserID: requester.UserID,
      BookID: wanted.BookID,
      OwnerID: wanted.SellerID,
      BookTitle: wanted.Title,
      BookImage: wanted.ImageURL || '',
      BookAuthor: wanted.Author || '',
      BookCondition: wanted.Condition || '',
      BookListingType: wanted.ListingType || '',
      BookStatus: wanted.Status || '', DealID: dealId, DealStatus: 'PENDING',
      OfferedBookID: offeredBook ? offeredBook.BookID : '',
      OfferedBookTitle: offeredBook ? offeredBook.Title : '',
      OfferedBookImage: offeredBook ? offeredBook.ImageURL || '' : '',
      OfferedBookAuthor: offeredBook ? offeredBook.Author || '' : '',
      OfferedBookCondition: offeredBook ? offeredBook.Condition || '' : '',
      OfferDescription: offerDescription,
      IsNew: true
    }
  };
}

function connectionView_(connection, books, users) {
  var out = stripRow_(connection), book = books[connection.BookID], offered = books[connection.OfferedBookID];
  // Administrative investigation notes are only returned by admin routes.
  delete out.AdminReviewStatus;
  delete out.AdminReviewNotes;
  delete out.AdminReviewedAt;
  delete out.AdminReviewedByID;
  var requester = users[connection.RequesterID], owner = users[connection.OwnerID];
  out.BookTitle = book ? book.Title : '(deleted book)';
  out.BookImage = book ? book.ImageURL : '';
  out.BookAuthor = book ? book.Author : '';
  out.BookCondition = book ? book.Condition : '';
  out.BookListingType = book ? book.ListingType : '';
  out.BookPrice = book ? book.Price : '';
  out.BookCategory = book ? book.Category : '';
  out.BookStatus = book ? book.Status : '';
  out.ConnectionIntent = connection.ConnectionType === CONNECTION_TYPE.BOOK_EXCHANGE ? 'EXCHANGE' : 'BUY';
  out.OfferedBookTitle = offered ? offered.Title : '';
  out.OfferedBookImage = offered ? offered.ImageURL : '';
  out.OfferedBookAuthor = offered ? offered.Author : '';
  out.OfferedBookCondition = offered ? offered.Condition : '';
  out.OfferedBookListingType = offered ? offered.ListingType : '';
  out.OfferDescription = connection.InitialMessage || '';
  out.RequesterName = requester ? requester.Name : 'Unknown';
  out.OwnerName = owner ? owner.Name : 'Unknown';
  out.Message = connection.InitialMessage || '';
  out.DealStatus = connection.DealStatus || '';
  out.DealFollowUpStatus = connection.DealFollowUpStatus || '';
  if (connection.Status === CONNECTION_STATE.ACCEPTED && isUserBlocked_(connection.RequesterID, connection.OwnerID)) {
    out.Status = CONNECTION_STATE.BLOCKED;
  }
  // Compatibility fields for the existing frontend's book cards.
  out.WantedBookTitle = out.BookTitle;
  out.WantedBookImage = out.BookImage;
  return out;
}

/** Start a reservation request from the existing book conversation. */
function initiateBookDeal(p) {
  var interested = validateUser(p);
  assertNoIdentityOverride_(p, interested);
  var pair = requireConnectionParticipant_(p, [CONNECTION_STATE.ACCEPTED]);
  var connection = pair.connection;
  if (connection.RequesterID !== interested.UserID || connection.InterestedUserID && connection.InterestedUserID !== interested.UserID) {
    fail_('Only the interested user can initiate this deal', 403);
  }
  if (connection.OwnerID === interested.UserID) fail_('You cannot reserve your own book', 400);
  var book = getBookOrFail_(connection.BookID);
  if (book.SellerID !== connection.OwnerID) fail_('The book owner no longer matches this conversation', 409);
  if (connection.DealID) fail_('A deal has already been recorded for this conversation', 409);
  if (book.Status !== BOOK_STATUS.AVAILABLE || book.ReservedExchangeID) fail_('This book is not available right now', 409);
  var alreadyActive = getSheetData(SHEET.CONNECTIONS).some(function (deal) {
    var dealBookId = String(deal.DealBookID || deal.BookID || '').trim();
    var buyerId = String(deal.InterestedUserID || deal.RequesterID || '').trim();
    return dealBookId === String(book.BookID).trim() && buyerId === String(interested.UserID).trim() &&
      ['PENDING', 'OWNER_CONFIRMED', 'ACCEPTED'].indexOf(String(deal.DealStatus || '').toUpperCase()) >= 0;
  });
  if (alreadyActive) fail_('You already have an active deal for this book', 409);
  var now = nowStamp_(), dealId = generateID('DL');
  updateRecord_(SHEET.CONNECTIONS, connection._row, {
    DealID: dealId, DealBookID: book.BookID, DealOwnerID: book.SellerID,
    InterestedUserID: interested.UserID, DealInitiatedAt: now, ReservationDate: '',
    DealStatus: 'PENDING', OwnerResponse: '', OwnerResponseAt: '', UpdatedAt: now
  });
  auditConnection_(connection, interested.UserID, 'DEAL_INITIATED', connection.DealStatus || '', 'PENDING', dealId);
  notifyConnection_(book.SellerID, connection.ConnectionID, 'Book deal requested',
    interested.Name + ' wants to reserve "' + book.Title + '". Open this conversation and confirm whether it is available.', 'ACTION');
  return { message: 'Deal request sent to the owner', data: { DealID: dealId, DealStatus: 'PENDING', BookID: book.BookID, DealInitiatedAt: now } };
}

/** Only the current book owner may confirm availability for a pending deal. */
function respondToBookDeal(p) {
  var owner = validateUser(p);
  assertNoIdentityOverride_(p, owner);
  var id = str_(p.connectionId, 'Connection ID', { required: true, max: 40 });
  var rawDecision = oneOf_(p.decision, 'Decision', ['YES', 'NO', 'ACCEPT', 'DECLINE'], { required: true });
  var decision = rawDecision === 'YES' || rawDecision === 'ACCEPT' ? 'ACCEPT' : 'DECLINE';
  var connection = connectionById_(id);
  if (!connection) fail_('Conversation not found', 404);
  if (connection.OwnerID !== owner.UserID || connection.DealOwnerID !== owner.UserID) fail_('Only the book owner can respond to this deal', 403);
  if (connection.DealStatus !== 'PENDING') fail_('Only pending deals can be answered', 409);
  var book = getBookOrFail_(connection.DealBookID || connection.BookID);
  var offeredBook = connection.ConnectionType === CONNECTION_TYPE.BOOK_EXCHANGE ? getBookOrFail_(connection.OfferedBookID) : null;
  if (book.SellerID !== owner.UserID) fail_('Only the current book owner can respond', 403);
  if (isUserBlocked_(owner.UserID, connection.InterestedUserID || connection.RequesterID)) fail_('This conversation is blocked', 403);
  var now = nowStamp_(), status = decision === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED';
  var previousBookStatus = book.Status, previousReservationDate = book.ReservationDate || '';
  var previousCompletedDate = book.CompletedDate || '', previousFollowUpDate = book.FollowUpDate || '';
  var connectionChanges = {
    DealStatus: status, OwnerResponse: decision === 'ACCEPT' ? 'YES' : 'NO',
    OwnerResponseAt: now, ReservationDate: decision === 'ACCEPT' ? now : '', UpdatedAt: now
  };
  if (decision === 'ACCEPT') {
    if (connection.ConnectionType === CONNECTION_TYPE.SALE_ENQUIRY && !isSellable_(book.ListingType)) fail_('This listing is no longer available for purchase', 409);
    if (connection.ConnectionType === CONNECTION_TYPE.BOOK_EXCHANGE && !isExchangeable_(book.ListingType)) fail_('This listing is no longer available for exchange', 409);
    if (offeredBook && !isExchangeable_(offeredBook.ListingType)) fail_('The offered book is no longer listed for exchange', 409);
    // ScriptLock on this write route serializes acceptance across all chats.
    if (book.Status !== BOOK_STATUS.AVAILABLE || book.ReservedExchangeID) fail_('This book is no longer available', 409);
    if (offeredBook && (offeredBook.SellerID !== connection.RequesterID || offeredBook.Status !== BOOK_STATUS.AVAILABLE || offeredBook.ReservedExchangeID)) fail_('The offered book is no longer available to exchange', 409);
    var competing = getSheetData(SHEET.CONNECTIONS).some(function (deal) {
      if (deal.ConnectionID === connection.ConnectionID || !isOwnerConfirmedDeal_(deal.DealStatus)) return false;
      var dealBook = String(deal.DealBookID || deal.BookID), dealOffer = String(deal.OfferedBookID || '');
      return dealBook === String(book.BookID) || dealOffer === String(book.BookID) || (offeredBook && (dealBook === String(offeredBook.BookID) || dealOffer === String(offeredBook.BookID)));
    });
    if (competing) fail_('This book already has an active reservation', 409);
  }
  try {
    if (decision === 'ACCEPT') {
      updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.RESERVED, ReservationDate: now, CompletedDate: '', FollowUpDate: '' });
      if (offeredBook) updateRecord_(SHEET.BOOKS, offeredBook._row, { Status: BOOK_STATUS.RESERVED, ReservationDate: now, CompletedDate: '', FollowUpDate: '' });
    }
    updateRecord_(SHEET.CONNECTIONS, connection._row, connectionChanges);
  } catch (err) {
    // Apps Script locks serialize competing actions; restore the listing if a
    // sheet write fails midway so the book and deal cannot disagree.
    try { updateRecord_(SHEET.BOOKS, book._row, { Status: previousBookStatus, ReservationDate: previousReservationDate, CompletedDate: previousCompletedDate, FollowUpDate: previousFollowUpDate }); } catch (rollbackError) { console.error('Could not roll back book status: ' + rollbackError); }
    if (offeredBook && decision === 'ACCEPT') { try { updateRecord_(SHEET.BOOKS, offeredBook._row, { Status: BOOK_STATUS.AVAILABLE, ReservationDate: '', CompletedDate: '', FollowUpDate: '' }); } catch (rollbackError) { console.error('Could not roll back offered book reservation: ' + rollbackError); } }
    try { updateRecord_(SHEET.CONNECTIONS, connection._row, { DealStatus: 'PENDING', OwnerResponse: '', OwnerResponseAt: '', ReservationDate: '', UpdatedAt: connection.UpdatedAt }); } catch (rollbackError) { console.error('Could not roll back deal status: ' + rollbackError); }
    throw err;
  }
  auditConnection_(connection, owner.UserID, 'DEAL_' + decision, 'PENDING', status, connection.DealID || '');
  var interestedId = connection.InterestedUserID || connection.RequesterID;
  notifyConnection_(interestedId, connection.ConnectionID,
    decision === 'ACCEPT' ? 'Deal accepted' : 'Deal declined',
    decision === 'ACCEPT'
      ? owner.Name + ' accepted the ' + (offeredBook ? 'exchange offer' : 'purchase request') + ' for "' + book.Title + '".'
      : owner.Name + ' declined the ' + (offeredBook ? 'exchange offer' : 'purchase request') + ' for "' + book.Title + '".',
    decision === 'ACCEPT' ? 'SUCCESS' : 'INFO');
  if (decision === 'ACCEPT') {
    // Other pending requests are no longer actionable once this listing is
    // reserved. Keep their records and conversations, but close their deal.
    getSheetData(SHEET.CONNECTIONS).forEach(function (otherDeal) {
      var otherRequested = String(otherDeal.DealBookID || otherDeal.BookID).trim();
      var otherOffered = String(otherDeal.OfferedBookID || '').trim();
      var thisBookId = String(book.BookID).trim();
      var offeredBookId = offeredBook ? String(offeredBook.BookID).trim() : '';
      if (otherDeal.ConnectionID === connection.ConnectionID || otherDeal.DealStatus !== 'PENDING' ||
          [thisBookId, offeredBookId].indexOf(otherRequested) < 0 && [thisBookId, offeredBookId].indexOf(otherOffered) < 0) return;
      updateRecord_(SHEET.CONNECTIONS, otherDeal._row, { DealStatus: 'UNAVAILABLE', OwnerResponse: 'UNAVAILABLE', OwnerResponseAt: now, UpdatedAt: now });
      notifyConnection_(otherDeal.InterestedUserID || otherDeal.RequesterID, otherDeal.ConnectionID,
        'Book no longer available', 'Another active deal has reserved "' + book.Title + '".', 'INFO');
    });
  }
  return { message: decision === 'ACCEPT' ? 'Deal accepted and book(s) reserved' : 'Deal declined', data: { DealID: connection.DealID, DealStatus: status, OwnerResponse: connectionChanges.OwnerResponse, OwnerResponseAt: now, BookID: book.BookID, BookStatus: decision === 'ACCEPT' ? BOOK_STATUS.RESERVED : BOOK_STATUS.AVAILABLE, OfferedBookID: offeredBook ? offeredBook.BookID : '', OfferedBookStatus: offeredBook && decision === 'ACCEPT' ? BOOK_STATUS.RESERVED : offeredBook ? BOOK_STATUS.AVAILABLE : '', ReservationDate: decision === 'ACCEPT' ? now : '' } };
}

/** Owner-initiated resolution; reminder sweeps never change the book status. */
function updateReservedDealStatus(p) {
  var owner = validateUser(p);
  var decision = oneOf_(p.decision, 'Deal status', ['SOLD', 'EXCHANGED', 'NEGOTIATING', 'RELEASE'], { required: true });
  var id = str_(p.connectionId, 'Connection ID', { max: 40 });
  var connection = id ? connectionById_(id) : null;
  if (id && !connection) fail_('Conversation not found', 404);
  var bookId = connection ? (connection.DealBookID || connection.BookID) : str_(p.bookId, 'Book ID', { required: true, max: 40 });
  var book = getBookOrFail_(bookId);
  if (!connection) {
    connection = getSheetData(SHEET.CONNECTIONS).filter(function (candidate) {
      return (String(candidate.DealBookID || candidate.BookID) === String(book.BookID) || String(candidate.OfferedBookID || '') === String(book.BookID)) && isOwnerConfirmedDeal_(candidate.DealStatus);
    }).sort(function (a, b) { return String(b.ReservationDate || '').localeCompare(String(a.ReservationDate || '')); })[0] || null;
  }
  if (connection && connection.ConnectionType === CONNECTION_TYPE.BOOK_EXCHANGE && connection.OfferedBookID) {
    if (decision !== 'RELEASE') fail_('Exchange reservations can only be released by making your own book available again', 409);
    if (book.SellerID !== owner.UserID || [String(connection.DealBookID || connection.BookID), String(connection.OfferedBookID || '')].indexOf(String(book.BookID)) < 0) {
      fail_('Only an owner of an exchange book can release that book', 403);
    }
    if (!isOwnerConfirmedDeal_(connection.DealStatus) || book.Status !== BOOK_STATUS.RESERVED) fail_('This book is not part of an active exchange reservation', 409);
    var releasedAt = nowStamp_();
    var isRequestedBook = String(book.BookID) === String(connection.DealBookID || connection.BookID);
    var requestedReleasedAt = isRequestedBook ? releasedAt : connection.DealBookReleasedAt || '';
    var offeredReleasedAt = isRequestedBook ? connection.OfferedBookReleasedAt || '' : releasedAt;
    var bothReleased = !!requestedReleasedAt && !!offeredReleasedAt;
    var previousReservationDate = book.ReservationDate || '';
    try {
      updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.AVAILABLE, FollowUpDate: '', CompletedDate: '' });
      updateRecord_(SHEET.CONNECTIONS, connection._row, {
        DealBookReleasedAt: requestedReleasedAt,
        OfferedBookReleasedAt: offeredReleasedAt,
        DealStatus: bothReleased ? 'RELEASED' : 'WAITING_FOR_OTHER_USER',
        DealFollowUpStatus: bothReleased ? 'RESOLVED' : connection.DealFollowUpStatus || '',
        UpdatedAt: releasedAt
      });
    } catch (releaseError) {
      try { updateRecord_(SHEET.BOOKS, book._row, { Status: BOOK_STATUS.RESERVED, ReservationDate: previousReservationDate }); } catch (rollbackError) { console.error('Could not roll back exchange book release: ' + rollbackError); }
      throw releaseError;
    }
    auditConnection_(connection, owner.UserID, 'EXCHANGE_BOOK_RELEASED', connection.DealStatus, bothReleased ? 'RELEASED' : connection.DealStatus, book.BookID);
    return { message: bothReleased ? 'Both books are available and the exchange is closed' : 'Your book is available; the other exchange book remains reserved', data: { DealID: connection.DealID, DealStatus: bothReleased ? 'RELEASED' : 'WAITING_FOR_OTHER_USER', BookID: book.BookID, BookStatus: BOOK_STATUS.AVAILABLE, ReservationDisplayStatus: bothReleased ? BOOK_STATUS.AVAILABLE : 'Waiting for Other User', OtherBookStatus: bothReleased ? BOOK_STATUS.AVAILABLE : BOOK_STATUS.RESERVED, DealBookReleasedAt: requestedReleasedAt, OfferedBookReleasedAt: offeredReleasedAt, BothBooksReleased: bothReleased } };
  }
  if (connection && connection.DealID && connection.ConnectionType === CONNECTION_TYPE.SALE_ENQUIRY && decision !== 'RELEASE') {
    fail_('Purchase reservations remain active until the owner makes the book available again', 409);
  }
  if (book.SellerID !== owner.UserID) fail_('Only the current book owner can update this book', 403);
  if (connection && (connection.OwnerID !== owner.UserID || (connection.DealOwnerID && connection.DealOwnerID !== owner.UserID))) fail_('Only the book owner can update this deal', 403);
  if (connection && !isOwnerConfirmedDeal_(connection.DealStatus)) fail_('Only an owner-confirmed reservation can be updated', 409);
  if (!connection && book.Status !== BOOK_STATUS.RESERVED) fail_('This book is not reserved', 409);
  if (book.Status !== BOOK_STATUS.RESERVED || book.ReservedExchangeID) fail_('This book is no longer reserved', 409);
  var nextBookStatus, nextDealStatus;
  if (decision === 'NEGOTIATING') {
    var followUpAt = nowStamp_();
    updateRecord_(SHEET.BOOKS, book._row, { FollowUpDate: followUpAt });
    if (connection) {
      updateRecord_(SHEET.CONNECTIONS, connection._row, { DealFollowUpStatus: 'NEGOTIATING', FollowUpDate: followUpAt, UpdatedAt: followUpAt });
      auditConnection_(connection, owner.UserID, 'DEAL_FOLLOW_UP_UPDATED', connection.DealStatus, connection.DealStatus, followUpAt);
    }
    return { message: 'Negotiation follow-up recorded', data: { DealID: connection ? connection.DealID : '', DealStatus: connection ? connection.DealStatus : '', FollowUpDate: followUpAt, BookStatus: BOOK_STATUS.RESERVED } };
  }
  if (decision === 'SOLD') {
    if (!isSellable_(book.ListingType)) fail_('This listing is not available for sale');
    nextBookStatus = BOOK_STATUS.SOLD; nextDealStatus = connection ? 'AWAITING_BUYER_CONFIRMATION' : 'COMPLETED_SOLD';
  } else if (decision === 'EXCHANGED') {
    if (!isExchangeable_(book.ListingType)) fail_('This listing is not available for exchange');
    nextBookStatus = BOOK_STATUS.EXCHANGED; nextDealStatus = connection ? 'AWAITING_BUYER_CONFIRMATION' : 'COMPLETED_EXCHANGED';
  } else {
    nextBookStatus = BOOK_STATUS.AVAILABLE; nextDealStatus = 'RELEASED';
  }
  var now = nowStamp_();
  updateRecord_(SHEET.BOOKS, book._row, {
    Status: nextBookStatus,
    FollowUpDate: decision === 'RELEASE' ? '' : book.FollowUpDate,
    CompletedDate: decision === 'RELEASE' ? '' : now
  });
  if (connection) {
    updateRecord_(SHEET.CONNECTIONS, connection._row, {
      DealStatus: nextDealStatus, DealFollowUpStatus: 'RESOLVED', UpdatedAt: now,
      FollowUpDate: now, DealCompletedAt: decision === 'RELEASE' ? '' : now,
      DealOutcome: decision === 'SOLD' || decision === 'EXCHANGED' ? decision : connection.DealOutcome || '',
      BuyerConfirmationRequestedAt: decision === 'SOLD' || decision === 'EXCHANGED' ? now : '',
      BuyerConfirmedAt: '', BuyerIssueReportedAt: '', BuyerIssueDetails: '', BuyerConfirmationReminderSentAt: ''
    });
    auditConnection_(connection, owner.UserID, 'DEAL_STATUS_UPDATED', connection.DealStatus, nextDealStatus, decision);
    if (decision === 'SOLD' || decision === 'EXCHANGED') {
      notifyConnection_(connection.InterestedUserID || connection.RequesterID, connection.ConnectionID, 'Buyer confirmation required',
        decision === 'SOLD' ? 'The owner marked "' + book.Title + '" as sold. Please confirm whether you received the book.' : 'The owner marked the exchange for "' + book.Title + '" as completed. Please confirm whether the exchange was successful.', 'ACTION');
    } else {
      notifyConnection_(connection.InterestedUserID || connection.RequesterID, connection.ConnectionID, 'Deal status updated',
        owner.Name + ' updated the deal for "' + book.Title + '" to ' + (decision === 'RELEASE' ? 'available again' : decision.toLowerCase()) + '.', 'INFO');
    }
  }
  return { message: 'Deal status updated', data: { DealID: connection ? connection.DealID : '', DealStatus: connection ? nextDealStatus : '', BookStatus: nextBookStatus, CompletedDate: decision === 'RELEASE' ? '' : now } };
}

function confirmationBuyerId_(connection) {
  return String(connection.InterestedUserID || connection.RequesterID || '');
}

/** Buyer-facing records for the logged-in buyer only. */
function getMyBuyerConfirmations(p) {
  var buyer = validateUser(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var confirmations = getSheetData(SHEET.CONNECTIONS).filter(function (c) {
    return confirmationBuyerId_(c) === String(buyer.UserID) &&
      ['AWAITING_BUYER_CONFIRMATION', 'CONFIRMED', 'DISPUTED'].indexOf(c.DealStatus) >= 0;
  }).sort(function (a, b) { return String(b.BuyerConfirmationRequestedAt || '').localeCompare(String(a.BuyerConfirmationRequestedAt || '')); })
    .map(function (c) {
      var book = books[c.DealBookID || c.BookID], owner = users[c.DealOwnerID || c.OwnerID];
      var outcome = c.DealOutcome || '';
      return {
        DealID: c.DealID,
        ConnectionID: c.ConnectionID,
        BookID: c.DealBookID || c.BookID,
        BookTitle: book ? book.Title : '(book listing)',
        BookImage: book ? book.ImageURL : '',
        OwnerName: owner ? owner.Name : 'Book owner',
        DealOutcome: outcome,
        DealStatus: c.DealStatus,
        DealCompletedAt: c.DealCompletedAt || '',
        BuyerConfirmationRequestedAt: c.BuyerConfirmationRequestedAt || '',
        BuyerConfirmedAt: c.BuyerConfirmedAt || '',
        BuyerIssueReportedAt: c.BuyerIssueReportedAt || '',
        BuyerIssueDetails: c.BuyerIssueDetails || '',
        BuyerPrompt: outcome === 'EXCHANGED'
        ? 'Did you successfully complete this book exchange?'
        : 'Did you receive this book?'
      };
    });
  return { message: 'Buyer confirmations loaded', data: confirmations };
}

/** Only the buyer tied to this deal may confirm completion or report a dispute. */
function respondToBuyerConfirmation(p) {
  var buyer = validateUser(p);
  var id = str_(p.connectionId, 'Connection ID', { required: true, max: 40 });
  var decision = oneOf_(p.decision, 'Decision', ['CONFIRM', 'DISPUTE'], { required: true });
  var connection = connectionById_(id);
  if (!connection) fail_('Deal not found', 404);
  if (confirmationBuyerId_(connection) !== String(buyer.UserID)) fail_('Only the buyer associated with this deal can respond', 403);
  if (connection.DealStatus !== 'AWAITING_BUYER_CONFIRMATION') fail_('This deal is not awaiting buyer confirmation', 409);
  var details = str_(p.issueDetails, 'Issue details', { max: 1000 });
  var now = nowStamp_();
  var next = decision === 'CONFIRM' ? 'CONFIRMED' : 'DISPUTED';
  updateRecord_(SHEET.CONNECTIONS, connection._row, {
    DealStatus: next,
    BuyerConfirmedAt: decision === 'CONFIRM' ? now : '',
    BuyerIssueReportedAt: decision === 'DISPUTE' ? now : '',
    BuyerIssueDetails: decision === 'DISPUTE' ? details : '',
    UpdatedAt: now
  });
  auditConnection_(connection, buyer.UserID, decision === 'CONFIRM' ? 'BUYER_CONFIRMED_DEAL' : 'BUYER_REPORTED_ISSUE', 'AWAITING_BUYER_CONFIRMATION', next, details);
  var book = getBookOrFail_(connection.DealBookID || connection.BookID);
  if (decision === 'DISPUTE') {
    notifyConnection_(connection.DealOwnerID || connection.OwnerID, id, 'Buyer reported a deal issue',
      buyer.Name + ' reported an issue with "' + book.Title + '".' + (details ? ' Details: ' + details : ''), 'WARNING');
    notifyActiveAdmins_(id, 'Buyer reported a deal issue',
      buyer.Name + ' reported an issue with deal ' + connection.DealID + ' for "' + book.Title + '".' + (details ? ' Details: ' + details : ''));
  } else {
    notifyConnection_(connection.DealOwnerID || connection.OwnerID, id, 'Buyer confirmed completion',
      buyer.Name + ' confirmed the ' + String(connection.DealOutcome || 'book').toLowerCase() + ' deal for "' + book.Title + '".', 'SUCCESS');
  }
  return { message: decision === 'CONFIRM' ? 'Deal completion confirmed' : 'Issue reported to SwapShelf admins', data: { DealID: connection.DealID, DealStatus: next, BuyerConfirmedAt: decision === 'CONFIRM' ? now : '', BuyerIssueReportedAt: decision === 'DISPUTE' ? now : '' } };
}

function getMyConnections(p) {
  var user = validateUser(p);
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID'), users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var data = getSheetData(SHEET.CONNECTIONS).filter(function (c) {
    return !!c.BookID && !!c.ConnectionType && (c.RequesterID === user.UserID || c.OwnerID === user.UserID);
  }).sort(function (a, b) { return String(b.CreatedAt).localeCompare(String(a.CreatedAt)); })
    .map(function (c) { return connectionView_(c, books, users); });
  return { message: 'Your connections', data: data };
}

function respondToConnectionRequest(p) {
  var owner = validateUser(p);
  var id = str_(p.connectionId, 'Connection ID', { required: true, max: 40 });
  var decision = oneOf_(p.decision, 'Decision', ['ACCEPT', 'REJECT'], { required: true });
  var connection = connectionById_(id);
  if (!connection) fail_('Connection request not found', 404);
  if (connection.OwnerID !== owner.UserID) fail_('Only the book owner can respond to this request', 403);
  if (connection.Status !== CONNECTION_STATE.PENDING) fail_('Only pending requests can be answered', 409);
  var book = getBookOrFail_(connection.BookID);
  if (book.SellerID !== owner.UserID) fail_('Only the current book owner can respond', 403);
  if (isUserBlocked_(owner.UserID, connection.RequesterID)) fail_('This connection is blocked', 403);

  var now = nowStamp_(), next = decision === 'ACCEPT' ? CONNECTION_STATE.ACCEPTED : CONNECTION_STATE.REJECTED;
  var changes = { Status: next, UpdatedAt: now };
  if (decision === 'ACCEPT') changes.AcceptedAt = now;
  else changes.RejectedAt = now;
  updateRecord_(SHEET.CONNECTIONS, connection._row, changes);
  auditConnection_(connection, owner.UserID, 'REQUEST_' + decision, connection.Status, next, '');
  notifyConnection_(connection.RequesterID, connection.ConnectionID,
    decision === 'ACCEPT' ? 'Connection accepted' : 'Connection rejected',
    decision === 'ACCEPT' ? owner.Name + ' accepted your request. You can now chat.' : owner.Name + ' rejected your request.',
    decision === 'ACCEPT' ? 'SUCCESS' : 'INFO');
  if (decision === 'ACCEPT') {
    notifyConnection_(owner.UserID, connection.ConnectionID, 'Conversation ready',
      'You accepted the request. The private conversation is ready.', 'SUCCESS');
  }
  return { message: decision === 'ACCEPT' ? 'Connection accepted' : 'Connection rejected', data: { ConnectionID: id, Status: next } };
}

function messageOrder_(a, b) {
  var timeCompare = String(a.CreatedAt).localeCompare(String(b.CreatedAt));
  return timeCompare || a._row - b._row;
}

function getMessages(p) {
  var pair = requireConnectionParticipant_(p, [CONNECTION_STATE.ACCEPTED]);
  var page = parseInt(p.page, 10); if (!isFinite(page) || page < 1) page = 1;
  var pageSize = parseInt(p.pageSize, 10); if (!isFinite(pageSize) || pageSize < 1) pageSize = CONFIG.DEFAULT_PAGE_SIZE;
  pageSize = Math.min(pageSize, CONFIG.MAX_PAGE_SIZE);
  var all = getSheetData(SHEET.MESSAGES).filter(function (m) { return m.ConnectionID === pair.connection.ConnectionID; }).sort(messageOrder_);
  var total = all.length, end = Math.max(0, total - (page - 1) * pageSize);
  var start = Math.max(0, end - pageSize);
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var messages = all.slice(start, end).map(function (m) {
    var out = stripRow_(m);
    out.ConversationID = m.ConnectionID;
    out.SenderName = users[m.SenderID] ? users[m.SenderID].Name : 'Unknown';
    // The sheet column is `Message`; `MessageText` is kept for older sheets
    // and older frontend builds, so both keys always come back populated.
    out.Message = m.Message || m.MessageText || '';
    out.MessageText = out.Message;
    out.IsRead = isYes_(m.IsRead);
    return out;
  });
  return { message: 'Messages loaded', data: { messages: messages, page: page, pageSize: pageSize, total: total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
}

function sendMessage(p) {
  var pair = requireConnectionParticipant_(p, [CONNECTION_STATE.ACCEPTED]);
  assertNoIdentityOverride_(p, pair.user);
  if (String(pair.otherId) === String(pair.user.UserID)) fail_('You cannot message yourself');
  if (pair.connection.DealID && [CONNECTION_TYPE.SALE_ENQUIRY, CONNECTION_TYPE.BOOK_EXCHANGE].indexOf(pair.connection.ConnectionType) >= 0 &&
      pair.connection.OwnerResponse !== 'YES' && !isOwnerConfirmedDeal_(pair.connection.DealStatus)) {
    fail_('Messaging is available after the owner confirms the deal', 409);
  }
  // `messageText` is the existing frontend field; `message` is accepted too.
  var text = str_(p.messageText !== undefined && p.messageText !== null ? p.messageText : p.message,
    'Message', { required: true, max: 3000 });
  var row = { MessageID: generateID('MSG'), ConnectionID: pair.connection.ConnectionID,
    SenderID: pair.user.UserID, ReceiverID: pair.otherId, Message: text, MessageText: text,
    CreatedAt: nowStamp_(), IsRead: 'No' };
  appendRecord_(SHEET.MESSAGES, row);
  auditConnection_(pair.connection, pair.user.UserID, 'MESSAGE_SENT', pair.connection.Status, pair.connection.Status, row.MessageID);
  notifyConnection_(pair.otherId, pair.connection.ConnectionID, 'New chat message',
    pair.user.Name + ' sent you a message.', 'INFO');
  return { message: 'Message sent', data: {
    MessageID: row.MessageID, ConversationID: row.ConnectionID, ConnectionID: row.ConnectionID,
    SenderID: row.SenderID, ReceiverID: row.ReceiverID,
    Message: row.MessageText, MessageText: row.MessageText,
    CreatedAt: row.CreatedAt, IsRead: false
  } };
}

function markMessagesRead(p) {
  var pair = requireConnectionParticipant_(p, [CONNECTION_STATE.ACCEPTED]);
  var updated = 0;
  getSheetData(SHEET.MESSAGES).forEach(function (m) {
    if (m.ConnectionID === pair.connection.ConnectionID && m.ReceiverID === pair.user.UserID && !isYes_(m.IsRead)) {
      updateRecord_(SHEET.MESSAGES, m._row, { IsRead: 'Yes' }); updated++;
    }
  });
  return { message: 'Messages marked read', data: { updated: updated } };
}

function getMyConversations(p) {
  var user = validateUser(p), books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID'), messages = getSheetData(SHEET.MESSAGES);
  var data = getSheetData(SHEET.CONNECTIONS).filter(function (c) {
    return c.Status === CONNECTION_STATE.ACCEPTED &&
      (c.RequesterID === user.UserID || c.OwnerID === user.UserID) &&
      !isUserBlocked_(c.RequesterID, c.OwnerID);
  }).map(function (c) {
    var otherId = c.RequesterID === user.UserID ? c.OwnerID : c.RequesterID;
    var thread = messages.filter(function (m) { return m.ConnectionID === c.ConnectionID; }).sort(messageOrder_);
    var last = thread.length ? thread[thread.length - 1] : null;
    var unread = thread.filter(function (m) { return m.ReceiverID === user.UserID && !isYes_(m.IsRead); }).length;
    var out = connectionView_(c, books, users);
    out.ConversationID = c.ConnectionID;
    out.OtherParticipantID = otherId;
    out.OtherParticipantName = users[otherId] ? users[otherId].Name : 'Unknown';
    out.OtherParticipantDistrict = users[otherId] ? users[otherId].District : '';
    out.LastMessage = last ? (last.MessageText || last.Message || '') : (c.InitialMessage || 'Conversation started');
    out.LastMessageTimestamp = last ? last.CreatedAt : c.CreatedAt;
    out.LastMessageTime = out.LastMessageTimestamp;
    out.UnreadCount = unread;
    out.Status = c.Status;
    return out;
  }).sort(function (a, b) { return String(b.LastMessageTimestamp).localeCompare(String(a.LastMessageTimestamp)); });
  return { message: 'Conversations loaded', data: data };
}

function closeConnection(p) {
  var pair = requireConnectionParticipant_(p, [CONNECTION_STATE.ACCEPTED, CONNECTION_STATE.PENDING]);
  var now = nowStamp_(), previous = pair.connection.Status;
  updateRecord_(SHEET.CONNECTIONS, pair.connection._row, { Status: CONNECTION_STATE.CLOSED, ClosedAt: now, UpdatedAt: now });
  auditConnection_(pair.connection, pair.user.UserID, 'CONNECTION_CLOSED', previous, CONNECTION_STATE.CLOSED, '');
  notifyConnection_(pair.otherId, pair.connection.ConnectionID, 'Conversation closed', 'The other participant closed this conversation.', 'INFO');
  return { message: 'Connection closed', data: { ConnectionID: pair.connection.ConnectionID, Status: CONNECTION_STATE.CLOSED } };
}

function blockUser(p) {
  var user = validateUser(p), id = str_(p.connectionId, 'Connection ID', { required: true, max: 40 });
  var connection = connectionById_(id);
  if (!connection) fail_('Connection not found', 404);
  var otherId = connectionParticipants_(connection, user);
  if (user.UserID === otherId) fail_('You cannot block yourself');
  if (isUserBlocked_(user.UserID, otherId)) return { message: 'User is already blocked', data: { ConnectionID: id } };
  appendRecord_(SHEET.USER_BLOCKS, { BlockID: generateID('UB'), BlockerID: user.UserID, BlockedUserID: otherId, CreatedAt: nowStamp_() });
  var now = nowStamp_(), previous = connection.Status;
  var next = previous;
  next = CONNECTION_STATE.BLOCKED;
  updateRecord_(SHEET.CONNECTIONS, connection._row, { Status: next, UpdatedAt: now });
  auditConnection_(connection, user.UserID, 'USER_BLOCKED', previous, next, '');
  notifyConnection_(otherId, connection.ConnectionID, 'Conversation blocked', 'The other participant blocked this conversation.', 'WARNING');
  return { message: 'User blocked', data: { ConnectionID: id, Status: next } };
}

function reportConversation(p) {
  var user = validateUser(p), id = str_(p.connectionId, 'Connection ID', { required: true, max: 40 });
  var connection = connectionById_(id);
  if (!connection) fail_('Connection not found', 404);
  var otherId = connectionParticipants_(connection, user);
  var reason = str_(p.reason, 'Reason', { required: true, min: 3, max: 120 });
  var details = str_(p.details, 'Details', { max: 2000 });
  var duplicate = getSheetData(SHEET.CONVERSATION_REPORTS).some(function (r) {
    return r.ConnectionID === connection.ConnectionID && r.ReportedByID === user.UserID && r.Status === CONVERSATION_REPORT_STATE.PENDING;
  });
  if (duplicate) fail_('You already submitted a report for this conversation', 409);
  var report = { ReportID: generateID('CR'), ConnectionID: connection.ConnectionID,
    ReportedByID: user.UserID, ReportedUserID: otherId, Reason: reason, Details: details,
    Status: CONVERSATION_REPORT_STATE.PENDING, CreatedAt: nowStamp_(), ReviewedAt: '', ReviewedByID: '', Resolution: '' };
  appendRecord_(SHEET.CONVERSATION_REPORTS, report);
  auditConnection_(connection, user.UserID, 'CONVERSATION_REPORTED', connection.Status, connection.Status, report.ReportID);
  notifyConnection_(user.UserID, connection.ConnectionID, 'Report submitted', 'Your report was sent to SwapShelf moderators.', 'SUCCESS');
  notifyConnection_(otherId, connection.ConnectionID, 'Conversation reported', 'A conversation you participate in was reported to moderators.', 'INFO');
  notifyActiveAdmins_(connection.ConnectionID, 'Conversation report submitted', 'Report ' + report.ReportID + ' requires review.');
  return { message: 'Conversation reported', data: { ReportID: report.ReportID, Status: report.Status } };
}

function getReportedConversations(p) {
  checkAdmin(p);
  var reports = getSheetData(SHEET.CONVERSATION_REPORTS).sort(function (a, b) { return String(b.CreatedAt).localeCompare(String(a.CreatedAt)); });
  var connections = toMap_(getSheetData(SHEET.CONNECTIONS), 'ConnectionID');
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID'), books = toMap_(getSheetData(SHEET.BOOKS), 'BookID');
  var data = reports.map(function (r) {
    var out = stripRow_(r), connection = connections[r.ConnectionID];
    out.ReporterName = users[r.ReportedByID] ? users[r.ReportedByID].Name : 'Unknown';
    out.ReportedUserName = users[r.ReportedUserID] ? users[r.ReportedUserID].Name : 'Unknown';
    out.BookTitle = connection && books[connection.BookID] ? books[connection.BookID].Title : '(deleted book)';
    return out;
  });
  return { message: 'Reported conversations', data: data };
}

function getReportedConversation(p) {
  checkAdmin(p);
  var id = str_(p.reportId, 'Report ID', { required: true, max: 40 });
  var report = getSheetData(SHEET.CONVERSATION_REPORTS).filter(function (r) { return r.ReportID === id; })[0];
  if (!report) fail_('Report not found', 404);
  var connection = connectionById_(report.ConnectionID);
  if (!connection) fail_('Reported connection not found', 404);
  var users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  var messages = getSheetData(SHEET.MESSAGES).filter(function (m) { return m.ConnectionID === connection.ConnectionID; })
    .sort(messageOrder_).map(function (m) {
      return { MessageID: m.MessageID, SenderID: m.SenderID, SenderName: users[m.SenderID] ? users[m.SenderID].Name : 'Unknown', Message: m.Message || m.MessageText || '', MessageText: m.Message || m.MessageText || '', CreatedAt: m.CreatedAt };
    });
  var books = toMap_(getSheetData(SHEET.BOOKS), 'BookID'), users = toMap_(getSheetData(SHEET.USERS), 'UserID');
  return { message: 'Reported conversation loaded for moderation', data: {
    report: stripRow_(report), connection: connectionView_(connection, books, users), messages: messages
  } };
}

function resolveConversationReport(p) {
  var admin = checkAdmin(p), id = str_(p.reportId, 'Report ID', { required: true, max: 40 });
  var resolution = oneOf_(p.resolution, 'Resolution', ['KEEP_OPEN', 'CLOSE', 'BLOCK'], { required: true });
  var note = str_(p.adminNote, 'Admin note', { max: 1000 });
  var report = getSheetData(SHEET.CONVERSATION_REPORTS).filter(function (r) { return r.ReportID === id; })[0];
  if (!report) fail_('Report not found', 404);
  if (report.Status !== CONVERSATION_REPORT_STATE.PENDING) fail_('This report has already been reviewed', 409);
  var connection = connectionById_(report.ConnectionID);
  if (!connection) fail_('Reported connection not found', 404);
  var now = nowStamp_(), nextStatus = resolution === 'KEEP_OPEN' ? connection.Status : (resolution === 'CLOSE' ? CONNECTION_STATE.CLOSED : CONNECTION_STATE.BLOCKED);
  if (resolution !== 'KEEP_OPEN') {
    var changes = { Status: nextStatus, UpdatedAt: now };
    if (resolution === 'CLOSE') changes.ClosedAt = now;
    updateRecord_(SHEET.CONNECTIONS, connection._row, changes);
  }
  updateRecord_(SHEET.CONVERSATION_REPORTS, report._row, {
    Status: CONVERSATION_REPORT_STATE.RESOLVED, ReviewedAt: now, ReviewedByID: admin.UserID,
    Resolution: resolution + (note ? ': ' + note : '')
  });
  auditConnection_(connection, admin.UserID, 'REPORT_' + resolution, connection.Status, nextStatus, report.ReportID + (note ? ' ' + note : ''));
  notifyConnection_(report.ReportedByID, connection.ConnectionID, 'Report reviewed', 'A moderator reviewed your conversation report.', 'INFO');
  return { message: 'Conversation report resolved', data: { ReportID: id, Status: CONVERSATION_REPORT_STATE.RESOLVED, Resolution: resolution } };
}

