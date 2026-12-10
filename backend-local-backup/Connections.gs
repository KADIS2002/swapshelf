/** Connection requests, accepted conversations, privacy controls, and moderation. */
var CONNECTION_TYPE = { SALE_ENQUIRY: 'SALE_ENQUIRY', BOOK_EXCHANGE: 'BOOK_EXCHANGE' };
var CONNECTION_STATE = { PENDING: 'PENDING', ACCEPTED: 'ACCEPTED', REJECTED: 'REJECTED', CLOSED: 'CLOSED', BLOCKED: 'BLOCKED' };
var CONVERSATION_REPORT_STATE = { PENDING: 'PENDING', REVIEWED: 'REVIEWED', RESOLVED: 'RESOLVED' };

function connectionById_(id) {
  return getSheetData(SHEET.CONNECTIONS).filter(function (c) { return String(c.ConnectionID) === String(id); })[0];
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
  if (isUserBlocked_(requester.UserID, wanted.SellerID)) {
    fail_('A participant has blocked this connection', 403);
  }

  var existing = getSheetData(SHEET.CONNECTIONS).filter(function (c) {
    return c.RequesterID === requester.UserID &&
      String(c.OwnerID) === String(wanted.SellerID) &&
      String(c.BookID) === String(wanted.BookID);
  }).sort(function (a, b) { return b._row - a._row; })[0];

  var now = nowStamp_();

  if (existing) {
    if (existing.Status === CONNECTION_STATE.BLOCKED) {
      fail_('This conversation is blocked', 403);
    }
    var changes = {}, shouldNotify = false;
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
        IsNew: false
      }
    };
  }

  var connection = {
    ConnectionID: generateID('CN'),
    RequesterID: requester.UserID,
    OwnerID: wanted.SellerID,
    BookID: wanted.BookID,
    OfferedBookID: '',
    ConnectionType: type,
    InitialMessage: '',
    Status: CONNECTION_STATE.ACCEPTED,
    CreatedAt: now,
    UpdatedAt: now,
    AcceptedAt: now,
    RejectedAt: '',
    ClosedAt: ''
  };
  appendRecord_(SHEET.CONNECTIONS, connection);
  auditConnection_(connection, requester.UserID, 'CONVERSATION_STARTED', '', CONNECTION_STATE.ACCEPTED, type);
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
      IsNew: true
    }
  };
}

function connectionView_(connection, books, users) {
  var out = stripRow_(connection), book = books[connection.BookID], offered = books[connection.OfferedBookID];
  var requester = users[connection.RequesterID], owner = users[connection.OwnerID];
  out.BookTitle = book ? book.Title : '(deleted book)';
  out.BookImage = book ? book.ImageURL : '';
  out.BookAuthor = book ? book.Author : '';
  out.BookCondition = book ? book.Condition : '';
  out.BookListingType = book ? book.ListingType : '';
  out.BookPrice = book ? book.Price : '';
  out.BookCategory = book ? book.Category : '';
  out.ConnectionIntent = connection.ConnectionType === CONNECTION_TYPE.BOOK_EXCHANGE ? 'EXCHANGE' : 'BUY';
  out.OfferedBookTitle = offered ? offered.Title : '';
  out.OfferedBookImage = offered ? offered.ImageURL : '';
  out.OfferedBookAuthor = offered ? offered.Author : '';
  out.OfferedBookCondition = offered ? offered.Condition : '';
  out.RequesterName = requester ? requester.Name : 'Unknown';
  out.OwnerName = owner ? owner.Name : 'Unknown';
  out.Message = connection.InitialMessage || '';
  if (connection.Status === CONNECTION_STATE.ACCEPTED && isUserBlocked_(connection.RequesterID, connection.OwnerID)) {
    out.Status = CONNECTION_STATE.BLOCKED;
  }
  // Compatibility fields for the existing frontend's book cards.
  out.WantedBookTitle = out.BookTitle;
  out.WantedBookImage = out.BookImage;
  return out;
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

