/**
 * Moments by Ganesh Partheeban - enquiry intake (Google Apps Script Web App).
 * Drop-in replacement for the existing script.
 *
 *  - Enquiry: logged to the "Enquiries" sheet, the owner is emailed, and the
 *    client gets an instant reply from the owner's Gmail with a link to the
 *    shoot brief (prefilled from the enquiry). That reply starts the email
 *    thread every later message joins.
 *  - Brief (/brief on the site): opens only from a signed link (the instant
 *    reply's, or one the owner sends). Logged to the "Briefs" sheet and linked to
 *    the enquiry thread; the owner is emailed a "Review and quote" link. A brief
 *    that arrives without a valid link is still logged (Status "No link") and the
 *    owner is told, but it joins no enquiry.
 *  - Brief link page (owner only): fill in what you know about a lead (from an
 *    enquiry, WhatsApp or a call), then email the client a prefilled brief link,
 *    in the enquiry thread when there is one, or copy the link.
 *  - Quote page (owner only): adjust the lines, preview, send a test, then send
 *    the quote as a reply in the same thread, with the client's brief below it.
 *  - Notify and testimonial forms, and a daily digest.
 *
 * Keep this file plain ASCII (non-ASCII text in strings is written as \uXXXX)
 * so copy-paste into the Apps Script editor can never garble it.
 *
 * Script Properties (Project Settings > Script properties) override CONFIG:
 *   FORM_TOKEN, SHEET_ID, NOTIFY_EMAIL, BROCHURE_URL,
 *   OWNER_TOOL_URL   the /exec URL of the deployment with access "Only myself"
 *   PAYMENT_DETAILS  optional text shown under every quote (UPI ID, bank)
 *   PRICES           optional JSON overriding PRICE_DEFAULTS
 *   PRICE_EXCEPTIONS optional JSON list: [{"match":"name","date":"2027-01-26","base":10000}]
 * LINK_SECRET is created automatically the first time a link is signed. A lead's
 * "Link key" column changes when the owner changes or removes its email on the
 * brief link page (or puts someone else over it), which retires the links sent
 * before and starts a new email thread. A corrected name alone changes nothing.
 *
 * Services > + > Gmail API must be enabled so the instant reply and the quote
 * share one email thread. Without it, mail still goes out (MailApp), unthreaded.
 */

const CONFIG = {
  FORM_TOKEN: "REPLACE_WITH_SAME_VALUE_AS_VITE_FORM_TOKEN",
  SHEET_ID: "REPLACE_WITH_GOOGLE_SHEET_ID",
  NOTIFY_EMAIL: "ganeshpartheeban@gmail.com",
  BROCHURE_URL: "https://ganeshpartheeban.in/brochure.pdf",
  OWNER_TOOL_URL: "",
  PAYMENT_DETAILS: "",
  PRICES: "",
  PRICE_EXCEPTIONS: "[]",
};
const SHEET_NAME = "Enquiries";
const OWNER_NAME = "Ganesh Partheeban";
const BRAND = "Moments by Ganesh Partheeban";
const OWNER_WHATSAPP = "919884426838";
const OWNER_PHONE = "+91 98844 26838";
const SITE_URL = "https://ganeshpartheeban.in";
const TZ = "Asia/Kolkata";
const REPLY_PROMISE = "within 12 hours";
const DOT = " \u00B7 ";

/** Starting points for every quote; the owner edits the lines before sending. */
const PRICE_DEFAULTS = {
  floor: 15000,        // no quote total below this
  base: 15000,         // candid photography by Ganesh Partheeban
  baseHours: 3,        // hours the base covers
  fullDayHours: 8,     // "Full day" on the brief
  extraHour: 3000,     // each hour beyond baseHours
  second: 8000,        // second photographer
  groups: 3000,        // group & family portraits, stage photos, band or cast photos
  directed: 3000,      // directed couple or bridal portraits
  advancePct: 30,
  validDays: 7,
};

const HEADERS = [
  "Timestamp", "Type", "Status", "Name", "Email", "Phone",
  "EventType", "Date", "City/Location", "Budget", "Message",
  "FoundVia", "Source page", "Landing page",
  "UTM source", "UTM medium", "UTM campaign", "Locale",
  "IP location", "User agent", "Follow-up date", "Notes",
  "Ref", "Instant reply", "Thread ID", "Thread subject", "Brief",
  "Quote sent", "Quote total", "Quote",
  "Venue", "Maps link", "Start time", "Hours", "Link key", "Checked",
];

function _cfg(key) {
  const v = PropertiesService.getScriptProperties().getProperty(key);
  return v || CONFIG[key];
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === "prefill") {
    // If the check itself fails, a good link can't be told from a bad one: "busy" lets the page
    // open the form, and the brief is checked again when it is sent.
    try { return _json(_prefill(String(p.e || ""), String(p.k || ""), String(p.s || ""))); } catch (err) { console.error("prefill failed: " + err); return _json({ ok: false, busy: true }); }
  }
  if (p.action === "quote" || p.action === "link") {
    // Owner only. Everyone else gets JSON, never a page.
    if (!_isOwner()) return _json({ ok: false, error: "Not allowed. Open this link while signed in to the Google account that owns the script." });
    return p.action === "quote" ? _quotePage(String(p.kind || ""), String(p.ref || "")) : _linkPage(String(p.ref || ""));
  }
  return _json({ ok: true, service: "Moments enquiry intake", time: new Date().toISOString() });
}

/* ---------- abuse limits ---------- */

/**
 * True while `key` has been seen fewer than `limit` times in the last `seconds`.
 * Backed by the script cache (best effort; a cache miss errs on the side of allowing).
 */
function _allow(key, limit, seconds) {
  try {
    const cache = CacheService.getScriptCache();
    const k = "rl:" + key;
    const n = Number(cache.get(k) || 0) + 1;
    cache.put(k, String(n), seconds);
    return n <= limit;
  } catch (err) {
    return true;
  }
}
const OWNER_MAILS_PER_HOUR = 20;   // notifications to the owner, all forms together
const REPLIES_PER_DAY = 30;        // enquiry auto-replies, all addresses together
const REPLIES_PER_ADDRESS = 2;     // enquiry auto-replies to one address per day
const BRIEFS_PER_ADDRESS = 3;      // brief notifications about one address per day

function doPost(e) {
  try {
    const p = (e && e.parameter) || {};
    if (p.token !== _cfg("FORM_TOKEN")) return _json({ ok: false, error: "Invalid token" });
    // Honeypot: bots fill the hidden "website" field. Pretend success.
    if (p.website) return _json({ ok: true });

    const type = _resolveType(p);
    const now = new Date();
    if (type === "brief") return _handleBrief(p, now);
    const ref = _newRef();
    const followUp = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    // The instant reply goes first, so the row can keep its thread.
    const addr = String(p.email || "").trim().toLowerCase();
    let reply = "";
    let thread = null;
    if (type === "enquiry") {
      if (!_validEmail(addr)) reply = "no valid email";
      else if (!_allow("reply", REPLIES_PER_DAY, 86400) || !_allow("reply:" + addr, REPLIES_PER_ADDRESS, 86400)) reply = "skipped (daily limit)";
      else {
        try { thread = _autoReply(p, ref); reply = thread.threadId ? "sent" : "sent (not threaded: enable the Gmail service)"; }
        catch (err) { reply = "failed: " + err; console.error("autoreply failed: " + err); }
      }
    }
    const values = {
      "Timestamp": now,
      "Type": type,
      "Status": "New",
      "Name": p.name,
      "Email": p.email,
      "Phone": p.phone,
      "EventType": p.eventType,
      "Date": p.date,
      // Client sends the city as "city"; older payloads put it in "location".
      "City/Location": p.city || (p.ipLocation ? p.location : ""),
      "Budget": p.budget,
      "Message": p.message || p.notes,
      "FoundVia": p.foundVia,
      "Source page": p.page || p.source,
      "Landing page": p.landingPage,
      "UTM source": p.utm_source,
      "UTM medium": p.utm_medium,
      "UTM campaign": p.utm_campaign,
      "Locale": p.locale,
      "IP location": p.ipLocation || p.location,
      "User agent": p.userAgent,
      "Follow-up date": followUp,
      "Notes": "",
      "Ref": ref,
      "Instant reply": reply,
      "Thread ID": thread ? thread.threadId : "",
      "Thread subject": thread ? thread.subject : "",
    };
    // A sheet problem must never lose an enquiry: the owner email below still goes out.
    let sheetError = "";
    try {
      _writeRow(_openSheet(), values, ["Timestamp", "Follow-up date"]);
    } catch (err) {
      sheetError = String(err);
      console.error("sheet write failed: " + err);
    }
    if (sheetError) p._sheetError = sheetError;

    if (_allow("owner", OWNER_MAILS_PER_HOUR, 3600)) {
      try { _notifyOwner(p, type, now, ref, reply); } catch (err) { console.error("notify failed: " + err); }
    }
    return _json({ ok: true });
  } catch (err) {
    console.error(err);
    return _json({ ok: false, error: String(err) });
  }
}

/** Explicit p.type wins; otherwise infer from the payloads the site sends today. */
function _resolveType(p) {
  const t = String(p.type || "").toLowerCase();
  if (t === "enquiry" || t === "notify" || t === "testimonial" || t === "brief") return t;
  const et = String(p.eventType || "");
  if (/testimonial/i.test(et)) return "testimonial";
  if (/\(notify\)/i.test(et)) return "notify";
  return "enquiry";
}

/* ---------- sheet ---------- */

function _openSheet() {
  const ss = _spreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sheet.setFrozenRows(1);
    return sheet;
  }
  // Migrate an older header row: only ever append missing columns on the
  // right; existing columns (and their data) are never moved or overwritten.
  const lastCol = sheet.getLastColumn();
  const existing = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  const aliases = { "Location": "City/Location", "IPLocation": "IP location", "UserAgent": "User agent", "Source": "Source page" };
  const have = {};
  existing.forEach(function (h) { have[aliases[h] || h] = true; });
  const missing = HEADERS.filter(function (h) { return !have[h]; });
  if (missing.length) {
    sheet.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]);
  }
  return sheet;
}

/** The enquiry spreadsheet: SHEET_ID when set, else the spreadsheet this script is bound to. */
function _spreadsheet() {
  const id = _cfg("SHEET_ID");
  if (id && id.indexOf("REPLACE_") !== 0) return SpreadsheetApp.openById(id);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error("Set SHEET_ID under Project Settings > Script properties");
  return ss;
}

/** Map header name to 0-based column, honouring legacy header names. */
function _headerIndex(sheet) {
  const aliases = { "Location": "City/Location", "IPLocation": "IP location", "UserAgent": "User agent", "Source": "Source page" };
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const idx = {};
  headers.forEach(function (h, i) {
    const name = aliases[String(h)] || String(h);
    if (idx[name] === undefined) idx[name] = i;
  });
  return idx;
}

/**
 * Append one row. Answers are stored as text so "2027-01-26" or a phone number
 * is never turned into a date or a number; the `dates` columns stay real dates.
 */
function _writeRow(sheet, values, dates) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const idx = _headerIndex(sheet);
    const row = new Array(sheet.getLastColumn()).fill("");
    Object.keys(values).forEach(function (h) {
      if (idx[h] !== undefined && dates.indexOf(h) < 0) row[idx[h]] = values[h] === undefined || values[h] === null ? "" : String(values[h]);
    });
    const rowNo = sheet.getLastRow() + 1;
    sheet.getRange(rowNo, 1, 1, row.length).setNumberFormat("@").setValues([row]);
    dates.forEach(function (h) {
      if (idx[h] !== undefined && values[h] instanceof Date) sheet.getRange(rowNo, idx[h] + 1).setNumberFormat("dd/MM/yyyy HH:mm").setValue(values[h]);
    });
    return rowNo;
  } finally {
    lock.releaseLock();
  }
}

/** The newest row whose `header` column equals `value`, or null. */
function _findRow(sheet, header, value) {
  const idx = _headerIndex(sheet);
  const last = sheet.getLastRow();
  if (!value || last < 2 || idx[header] === undefined) return null;
  const col = sheet.getRange(2, idx[header] + 1, last - 1, 1).getValues();
  for (let i = col.length - 1; i >= 0; i--) {
    if (String(col[i][0]) === value) {
      const rowNo = i + 2;
      return { sheet: sheet, idx: idx, rowNo: rowNo, row: sheet.getRange(rowNo, 1, 1, sheet.getLastColumn()).getValues()[0] };
    }
  }
  return null;
}
function _get(found, h) {
  const i = found.idx[h];
  const v = i === undefined ? "" : found.row[i];
  return v === undefined || v === null ? "" : v;
}
function _set(found, h, v) {
  const i = found.idx[h];
  if (i === undefined) return;
  found.sheet.getRange(found.rowNo, i + 1).setValue(v);
  found.row[i] = v;
}
/** Like _set, but stored as text, so a date, a time, a phone number or an id stays as written. */
function _setText(found, h, v) {
  const i = found.idx[h];
  if (i === undefined) return;
  const t = v === undefined || v === null ? "" : String(v);
  found.sheet.getRange(found.rowNo, i + 1).setNumberFormat("@").setValue(t);
  found.row[i] = t;
}

/* ---------- links ---------- */

function _newRef() {
  return Utilities.getUuid().replace(/-/g, "").slice(0, 16);
}

/** A secret only this script knows; created once and kept in Script properties. */
function _secret() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty("LINK_SECRET");
  if (s) return s;
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    s = props.getProperty("LINK_SECRET");
    if (!s) {
      s = Utilities.getUuid() + Utilities.getUuid();
      props.setProperty("LINK_SECRET", s);
    }
    return s;
  } finally {
    lock.releaseLock();
  }
}
function _sign(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text + ":" + _secret(), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ("0" + ((b + 256) % 256).toString(16)).slice(-2); }).join("").slice(0, 24);
}

/**
 * The client's brief link, prefilled from their enquiry. `salt` is the lead's "Link key": empty
 * until the owner changes the lead's email, then a new one, which retires the older links.
 */
function _briefLink(ref, salt) {
  salt = String(salt || "");
  return SITE_URL + "/brief?e=" + ref + "&k=" + _sign("brief:" + ref + (salt ? ":" + salt : "")) + (salt ? "&s=" + salt : "");
}

/** True when `key` is this script's signature for the enquiry `ref` with the Link key `salt`. */
function _linkOk(ref, key, salt) {
  ref = String(ref || "");
  key = String(key || "");
  salt = String(salt || "");
  return /^[a-f0-9]{16}$/.test(ref) && /^[a-f0-9]{24}$/.test(key) && (!salt || /^[a-f0-9]{8}$/.test(salt)) &&
    key === _sign("brief:" + ref + (salt ? ":" + salt : ""));
}

/**
 * A fresh Link key: 8 hex characters starting with a letter, so a web address can never read it
 * as a number (the site would turn "1234e567" into "Infinity" and the link would stop opening).
 */
function _newSalt() {
  const h = Utilities.getUuid().replace(/-/g, "").toLowerCase();
  return "abcdef".charAt(parseInt(h.charAt(0), 16) % 6) + h.slice(1, 8);
}

/** The owner's quote page for an enquiry or a brief. */
function _quoteLink(kind, ref) {
  const base = _cfg("OWNER_TOOL_URL") || ScriptApp.getService().getUrl();
  return base + "?action=quote&kind=" + kind + "&ref=" + encodeURIComponent(ref);
}

/** The owner's page for sending a brief link: for an enquiry, or for a new lead without `ref`. */
function _linkToolLink(ref) {
  const base = _cfg("OWNER_TOOL_URL") || ScriptApp.getService().getUrl();
  return base + "?action=link" + (ref ? "&ref=" + encodeURIComponent(ref) : "");
}

/** A cell as trimmed text; sheet dates as yyyy-MM-dd (or HH:mm for a time column). */
function _cell(found, h, n) {
  const v = _get(found, h);
  const t = v instanceof Date ? Utilities.formatDate(v, TZ, h === "Start time" ? "HH:mm" : "yyyy-MM-dd") : String(v);
  return t.trim().slice(0, n || 200);
}

/** The city the client typed; never the one guessed from their IP address. */
function _typedCity(found) {
  const city = _cell(found, "City/Location", 80);
  return city && city === _cell(found, "IP location", 80) ? "" : city;
}

/**
 * The brief page asks this when it opens. ok: the link is genuine, so the form opens. bad: it
 * isn't, or the owner has since replaced it, so the form stays closed. found: the enquiry behind
 * it was found, and what it already says comes along. threaded: the quote will join its thread.
 */
function _prefill(ref, key, salt) {
  if (!_linkOk(ref, key, salt)) return { ok: false, bad: true };
  if (!_allow("prefill", 300, 3600)) return { ok: true, found: false };
  let f = null;
  try { f = _findRow(_openSheet(), "Ref", ref); } catch (err) { console.error("prefill lookup failed: " + err); }
  if (!f) return { ok: true, found: false };
  if (_cell(f, "Link key", 40) !== String(salt || "")) return { ok: false, bad: true };
  // Anyone can type someone else's email into a public form, so its words come along only when
  // they read as what they claim to be. An unknown event and the message wait until the owner
  // has checked the lead on the brief link page (where both are shown and editable).
  const checked = !!_cell(f, "Checked", 40);
  const et = _cell(f, "EventType", 80);
  const phone = _cell(f, "Phone", 30);
  return {
    ok: true,
    found: true,
    threaded: !!_cell(f, "Thread ID", 200),
    name: _plainText(_cell(f, "Name", 100)),
    email: _cell(f, "Email", 120),
    phone: /^[+\d\s().\-]{6,20}$/.test(phone) ? phone : "",
    eventType: checked || _knownEvent(et) ? et : "",
    date: _safeDateText(_cell(f, "Date", 60)),
    startTime: _cell(f, "Start time", 5),
    hours: _cell(f, "Hours", 20),
    venue: _cell(f, "Venue", 200),
    mapsUrl: _cell(f, "Maps link", 500),
    city: _plainText(_typedCity(f)),
    budget: _cell(f, "Budget", 40),
    notes: checked ? _cell(f, "Message", 2000) : "",
  };
}

/** Text from a public form, when it carries no address or link; "" otherwise. */
function _plainText(t) {
  t = String(t || "").replace(/\s+/g, " ").trim();
  return /@|:\/\/|www\.|\.(com|in|net|org|me|io|co|link|app)\b/i.test(t) ? "" : t;
}

/** True for an event the contact form or the brief offers ("Wedding", "Family / Cultural"). */
function _knownEvent(t) {
  const v = String(t || "").trim();
  return !!v && (_briefEventOf(v)[1] === "" || !!_enquiryEvent(v));
}

const MONTH_WORDS = ["jan", "january", "feb", "february", "mar", "march", "apr", "april", "may", "jun", "june", "jul", "july",
  "aug", "august", "sep", "sept", "september", "oct", "october", "nov", "november", "dec", "december"];
const DATE_WORDS = ["or", "to", "and", "of", "the", "end", "early", "mid", "late", "around", "between", "first", "second",
  "third", "fourth", "last", "week", "weekend", "next", "this", "year", "month", "tbd", "tba", "maybe", "approx", "likely",
  "probably", "on", "in", "by"];

/** A typed date that reads as one ("18 Oct 2027", "Oct or Nov 2027", "26-27 Jan"); "" otherwise. */
function _safeDateText(t) {
  t = String(t || "").replace(/\s+/g, " ").trim();
  if (!t || _parseLooseDate(t)) return t;
  if (t.length > 40 || !/^[A-Za-z0-9 ,.'\/&\-]+$/.test(t)) return "";
  const words = t.toLowerCase().split(/[\s,.'\/&\-]+/).filter(function (w) { return w; });
  const month = function (w) { return MONTH_WORDS.indexOf(w) >= 0; };
  const fine = words.every(function (w) { return /^\d{1,4}(st|nd|rd|th)?$/.test(w) || month(w) || DATE_WORDS.indexOf(w) >= 0; });
  const dated = words.some(function (w) { return /^\d/.test(w) || month(w); });
  return fine && dated ? t : "";
}

/* ---------- email ---------- */

function _validEmail(v) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(v || "").trim()); }

/** "Asha" from "Asha K"; letters only, so nothing odd lands in a greeting. */
function _firstName(name) {
  const w = String(name || "").trim().split(/\s+/)[0] || "";
  const clean = w.replace(/[^\p{L}\p{M}'\-]/gu, "").slice(0, 30);
  return clean || "there";
}

/** The contact form's event, as it reads in a sentence; "" when unknown. */
function _enquiryEvent(t) {
  const map = {
    "wedding": "wedding", "reception": "reception", "engagement": "engagement",
    "family / cultural": "family event", "event / concert / show": "event",
    "behind-the-scenes": "behind-the-scenes shoot",
  };
  return map[String(t || "").trim().toLowerCase()] || "";
}

function _waLink(phone, text) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) digits = "91" + digits; // assume India
  return "https://wa.me/" + digits + "?text=" + encodeURIComponent(text);
}

/** The script owner's own address (the account the script runs as). */
function _me() {
  return String(Session.getEffectiveUser().getEmail() || "").toLowerCase();
}

/**
 * Send an HTML + text email from the owner's Gmail. With the Gmail service on,
 * it can join a thread (threadId + In-Reply-To + References) and returns the
 * thread it landed in; without it, MailApp sends it unthreaded.
 */
function _send(o) {
  const me = _me();
  const replyTo = String(_cfg("NOTIFY_EMAIL") || "").toLowerCase();
  const subject = String(o.subject).replace(/[\r\n]+/g, " ");
  if (typeof Gmail !== "undefined" && Gmail.Users && Gmail.Users.Messages) {
    const b = "b" + Utilities.getUuid().replace(/-/g, "");
    const head = [
      "To: " + o.to,
      "Subject: " + _encodeWord(subject),
      "MIME-Version: 1.0",
    ];
    if (me) head.unshift("From: " + OWNER_NAME + " <" + me + ">");
    if (replyTo && replyTo !== me) head.push("Reply-To: " + replyTo);
    if (o.inReplyTo) head.push("In-Reply-To: " + o.inReplyTo);
    if (o.references) head.push("References: " + o.references);
    head.push('Content-Type: multipart/alternative; boundary="' + b + '"');
    const part = function (type, body) {
      return ["--" + b, "Content-Type: " + type + "; charset=UTF-8", "Content-Transfer-Encoding: base64", "",
        Utilities.base64Encode(body, Utilities.Charset.UTF_8).replace(/(.{76})/g, "$1\r\n")].join("\r\n");
    };
    const mime = head.join("\r\n") + "\r\n\r\n" + part("text/plain", o.text) + "\r\n" + part("text/html", o.html) + "\r\n--" + b + "--\r\n";
    const msg = { raw: Utilities.base64EncodeWebSafe(mime, Utilities.Charset.UTF_8) };
    if (o.threadId) msg.threadId = o.threadId;
    const res = Gmail.Users.Messages.send(msg, "me");
    return { threadId: (res && res.threadId) || "", id: (res && res.id) || "" };
  }
  const opts = { name: OWNER_NAME, htmlBody: o.html };
  if (replyTo && replyTo !== me) opts.replyTo = replyTo;
  MailApp.sendEmail(o.to, subject, o.text, opts);
  return { threadId: "", id: "" };
}
function _encodeWord(s) {
  return /^[\x20-\x7e]*$/.test(s) ? s : "=?UTF-8?B?" + Utilities.base64Encode(s, Utilities.Charset.UTF_8) + "?=";
}

/** Subject and message ids of a thread, so a reply threads for the client too. */
function _threadInfo(threadId) {
  const t = Gmail.Users.Threads.get("me", threadId, { format: "metadata", metadataHeaders: ["Message-ID", "Subject"] });
  const msgs = (t && t.messages) || [];
  if (!msgs.length) throw new Error("empty thread");
  const header = function (m, name) {
    const hs = (m.payload && m.payload.headers) || [];
    for (let i = 0; i < hs.length; i++) if (String(hs[i].name).toLowerCase() === name.toLowerCase()) return String(hs[i].value);
    return "";
  };
  const ids = msgs.map(function (m) { return header(m, "Message-ID"); }).filter(function (x) { return x; });
  return { subject: header(msgs[0], "Subject"), last: ids[ids.length - 1] || "", refs: ids.slice(-10).join(" ") };
}

/** Shared look for client emails: plain, readable, no images. */
function _mailHtml(inner) {
  return '<div style="font:16px/1.6 -apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;color:#1c1b19;max-width:580px">' +
    inner + "</div>";
}
function _signature() {
  const a = 'style="color:#1c1b19"';
  return '<p style="margin:28px 0 0">Warmly,<br>' + OWNER_NAME + '<br><span style="color:#6b6760;font-size:14px">' + BRAND +
    DOT + "Chennai, available across India<br>" +
    '<a ' + a + ' href="' + SITE_URL + '">ganeshpartheeban.in</a>' + DOT +
    '<a ' + a + ' href="' + SITE_URL + '/terms">How I work</a>' + DOT +
    '<a ' + a + ' href="' + _cfg("BROCHURE_URL") + '">Brochure</a></span></p>';
}
function _signatureText() {
  return ["", "Warmly,", OWNER_NAME, BRAND + DOT + "Chennai, available across India", SITE_URL,
    "How I work: " + SITE_URL + "/terms", "Brochure: " + _cfg("BROCHURE_URL")].join("\n");
}

function _notifyOwner(p, type, when, ref, reply) {
  const label = type === "enquiry" ? "New enquiry" : type === "notify" ? "Notify signup" : "New testimonial";
  const subject = label + DOT + (p.name || "anon") + (p.eventType ? DOT + p.eventType : "");
  const first = String(p.name || "there").split(" ")[0];
  const wa = _waLink(
    p.phone,
    "Hi " + first + ", this is Ganesh Partheeban. Thanks for your enquiry" +
      (p.eventType ? " about " + p.eventType : "") + ". When is a good time to chat?"
  );
  const lines = [
    "Time: " + Utilities.formatDate(when, TZ, "d MMM yyyy, h:mm a") + " IST",
    "Type: " + type,
    "Name: " + (p.name || "-"),
    "Email: " + (p.email || "-"),
    "Phone: " + (p.phone || "-"),
    "Event: " + (p.eventType || "-"),
    "Date: " + (p.date || "-"),
    "City: " + (p.city || "-"),
    "Budget: " + (p.budget || "-"),
    "Found via: " + (p.foundVia || "-"),
    "Page: " + (p.page || p.source || "-"),
    "Landing: " + (p.landingPage || "-"),
    "UTM: " + [p.utm_source, p.utm_medium, p.utm_campaign].filter(String).join(" / "),
    "IP location: " + (p.ipLocation || p.location || "-"),
    "",
    "Message:",
    p.message || p.notes || "(none)",
  ];
  if (type === "enquiry") {
    const r = String(reply || "");
    lines.unshift(
      "Instant reply with the shoot-details link: " + (r || "-"),
      /^sent/.test(r) ? "Their brief will come to you as \"Shoot brief\" with a quote link."
        : r === "no valid email" ? "They gave no email, so they don't have the brief link yet. Ask for it (WhatsApp link below), then send the link from the page below."
        : "The instant reply didn't go out, so they don't have the brief link yet. Send it from the page below.",
      "Add details (venue, timings) and send the brief link yourself: " + _linkToolLink(ref),
      "To quote now, without waiting for the brief: " + _quoteLink("enquiry", ref),
      ""
    );
  }
  if (p._sheetError) lines.unshift("NOT SAVED TO THE SHEET: " + p._sheetError + "  (check SHEET_ID in Script properties)", "");
  if (wa) lines.push("", "WhatsApp the client (prefilled): " + wa);
  const opts = {};
  if (p.email && type === "enquiry") opts.replyTo = p.email;
  MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), subject, lines.join("\n"), opts);
}

/** Instant reply to an enquiry. Returns the thread it started. */
function _autoReply(p, ref) {
  const email = String(p.email || "").trim();
  const first = _firstName(p.name);
  const ev = _enquiryEvent(p.eventType);
  // Their date only when it reads as one: anyone can type someone else's email into a public form.
  const iso = _parseLooseDate(p.date);
  const date = iso ? _niceDate(iso) : _safeDateText(p.date);
  const about = ev ? "your " + ev + (date ? " on " + date : "") : "";
  const subject = "Your " + (ev ? ev + " " : "") + "enquiry" + DOT + BRAND;
  const link = _briefLink(ref);
  const wa = "https://wa.me/" + OWNER_WHATSAPP + "?text=" + encodeURIComponent("Hi Ganesh Partheeban, I just sent an enquiry through your site.");
  const a = 'style="color:#1c1b19"';
  const html = _mailHtml(
    "<p>Hi " + _esc(first) + ",</p>" +
    "<p>Thank you for your enquiry" + (about ? " about " + _esc(about) : "") + ". " +
      "This is an automatic reply, so you have the next step straight away. I read every enquiry myself and will write to you personally " + REPLY_PROMISE + ".</p>" +
    "<p>To plan the coverage and quote exactly what you need, I'd love a few details about the day: the venue, timings, hours and what matters most to you. I've filled in what you've already told me, so it takes about three minutes.</p>" +
    '<p style="margin:24px 0"><a href="' + link + '" style="display:inline-block;background:#1c1b19;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600">Fill in your shoot details</a></p>' +
    "<p>If you'd rather talk, call me on <a " + a + ' href="tel:+' + OWNER_WHATSAPP + '">' + OWNER_PHONE + "</a> or message me on <a " + a + ' href="' + wa + '">WhatsApp</a>.</p>' +
    _signature()
  );
  const text = [
    "Hi " + first + ",", "",
    "Thank you for your enquiry" + (about ? " about " + about : "") + ". This is an automatic reply, so you have the next step straight away. I read every enquiry myself and will write to you personally " + REPLY_PROMISE + ".", "",
    "To plan the coverage and quote exactly what you need, I'd love a few details about the day: the venue, timings, hours and what matters most to you. I've filled in what you've already told me, so it takes about three minutes:",
    link, "",
    "If you'd rather talk, call or WhatsApp me on " + OWNER_PHONE + ".",
  ].join("\n") + "\n" + _signatureText();
  const sent = _send({ to: email, subject: subject, html: html, text: text });
  return { threadId: sent.threadId, subject: subject };
}

/* ---------- shoot brief (/brief on the site) ---------- */

const BRIEF_SHEET = "Briefs";
/** Column header, form field, label used in emails and on the quote page. */
const BRIEF_FIELDS = [
  ["Name", "name", "Name"],
  ["Email", "email", "Email"],
  ["Phone", "phone", "WhatsApp"],
  ["Event", "eventType", "Event"],
  ["Event (other)", "eventOther", "Event, if other"],
  ["Date", "date", "Date"],
  ["Start time", "startTime", "Coverage starts"],
  ["Hours", "hours", "Hours of coverage"],
  ["Venue", "venue", "Venue"],
  ["Maps link", "mapsUrl", "Google Maps"],
  ["City", "city", "City"],
  ["Setting", "setting", "Setting"],
  ["Guests", "guests", "Guests"],
  ["Focus", "focus", "Focus"],
  ["Add-ons", "addons", "Add-ons"],
  ["Add-on details", "addonOther", "Add-on details"],
  ["Budget", "budget", "Budget"],
  ["Not to photograph", "noPhoto", "Not to photograph"],
  ["Private event", "privateEvent", "Keep out of portfolio"],
  ["Must-haves", "mustHaves", "Must-haves"],
  ["Day contact", "contactName", "Point of contact on the day"],
  ["Day contact phone", "contactPhone", "Their number"],
  ["Notes", "notes", "Anything else"],
  ["Agreed terms", "agree", "Read the terms"],
];
const BRIEF_HEADERS = ["Timestamp", "Ref", "Status"]
  .concat(BRIEF_FIELDS.map(function (f) { return f[0]; }))
  .concat(["Source page", "Locale", "UTM source", "UTM medium", "UTM campaign", "User agent", "Copy sent", "Quote sent", "Owner notes",
    "Enquiry ref", "Thread ID", "Thread subject", "Quote total", "Quote"]);

function _handleBrief(p, now) {
  // A brief belongs to a client's own link (the instant reply's, or one the owner sent). One that
  // arrives without a valid link (an old copy of the page, a replaced link, a forged post) is still
  // kept and the owner told, so a real client's answers are never lost, but it joins no enquiry.
  const enqRef = String(p.enquiry || "");
  const salt = String(p.salt || "");
  let linked = _linkOk(enqRef, p.key, salt);
  // The brief is known by its context, e.g. "Mehendi \u00B7 Asha K \u00B7 26 Jan 2027"; nobody has to quote a code.
  let ref = _briefTitle(p);
  const addr = String(p.email || "").trim().toLowerCase();
  const notify = _allow("owner", OWNER_MAILS_PER_HOUR, 3600) && _allow("brief:" + addr, BRIEFS_PER_ADDRESS, 86400);

  // Join the enquiry's thread.
  let enq = null;
  if (linked) {
    try { enq = _findRow(_openSheet(), "Ref", enqRef); } catch (err) { console.error("enquiry lookup failed: " + err); }
    if (enq && _cell(enq, "Link key", 40) !== salt) { linked = false; enq = null; }
  }
  if (!linked) console.error("brief without a valid link: " + String(p.name || "?").slice(0, 60) + " <" + addr.slice(0, 120) + ">");

  // The quote joins the enquiry's thread only when it goes to the address that thread went to.
  const joins = !!(enq && _get(enq, "Thread ID") && _cell(enq, "Email", 120).toLowerCase() === addr);

  let sheetError = "";
  const values = { "Status": !linked ? "No link" : notify ? "New" : "Rate-limited", "Source page": p.page, "Locale": p.locale,
    "UTM source": p.utm_source, "UTM medium": p.utm_medium, "UTM campaign": p.utm_campaign, "User agent": p.userAgent,
    "Timestamp": now, "Enquiry ref": linked ? enqRef : "",
    "Thread ID": joins ? _get(enq, "Thread ID") : "", "Thread subject": joins ? _get(enq, "Thread subject") : "" };
  BRIEF_FIELDS.forEach(function (f) { values[f[0]] = p[f[1]]; });
  try {
    const sheet = _openBriefSheet();
    const idx = _headerIndex(sheet);
    // Same person, same event, same date sent again: "... \u00B7 2", so each brief keeps its own row.
    if (idx["Ref"] !== undefined && sheet.getLastRow() >= 2) {
      const taken = sheet.getRange(2, idx["Ref"] + 1, sheet.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); });
      const base = ref;
      for (let n = 2; taken.indexOf(ref) >= 0; n++) ref = base + DOT + n;
    }
    values["Ref"] = ref;
    _writeRow(sheet, values, ["Timestamp"]);
  } catch (err) {
    sheetError = String(err);
    console.error("brief sheet write failed: " + err);
  }
  if (enq) {
    try {
      _set(enq, "Brief", ref);
      const st = String(_get(enq, "Status"));
      if (st === "New" || st === "Contacted" || st === "Link sent" || !st) _set(enq, "Status", "Brief received");
    } catch (err) { console.error("enquiry update failed: " + err); }
  }

  if (notify) {
    try {
      const first = String(p.name || "there").split(" ")[0];
      const wa = _waLink(p.phone, "Hi " + first + ", this is Ganesh Partheeban. I have your brief for the " + _briefEvent(p) +
        (p.date ? " on " + _niceDate(p.date) : "") + " and I'm putting the quote together.");
      const thread = joins
        ? "The quote goes into their enquiry thread (\"" + _get(enq, "Thread subject") + "\")."
        : enq && _get(enq, "Thread ID")
          ? "They gave a different email on the brief, so the quote starts a new email to " + addr + "."
          : "No enquiry thread, so the quote starts a new email to them.";
      const lines = sheetError
        ? ["NOT SAVED TO THE SHEET: " + sheetError + "  (check SHEET_ID in Script properties).",
           "The quote page needs the sheet row, so reply to the client yourself.", "", _briefLines(p, now)]
        : ["Review and quote:", _quoteLink("brief", ref), thread, "", _briefLines(p, now)];
      if (!linked) lines.unshift("This brief came without the client's own link: from an old copy of the page, a link you've since replaced, or someone typing another person's details. Check it's genuine before you reply or quote.", "");
      if (wa) lines.push("", "WhatsApp the client: " + wa);
      MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), "Shoot brief" + (linked ? "" : " (no link)") + DOT + ref,
        lines.join("\n"), _validEmail(addr) ? { replyTo: addr } : {});
    } catch (err) { console.error("brief notify failed: " + err); }
  }
  return _json(linked ? { ok: true, ref: ref } : { ok: false, kept: true, error: "This form opens from the link in your email." });
}

function _esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

/** "Mehendi", or what the client typed for "Other". */
function _briefEvent(p) {
  const e = String(p.eventType || "").trim();
  const other = String(p.eventOther || "").trim();
  return ((e === "Other" || !e) && other ? other : e || "shoot").slice(0, 40);
}

/** The brief's event as it reads mid-sentence: "your wedding", "your Mehendi". */
function _shootName(p) {
  const map = { "Wedding": "wedding", "Reception": "reception", "Engagement": "engagement", "Family function": "family function",
    "Concert / show": "concert or show", "Portraits": "portrait session" };
  return map[String(p.eventType || "").trim()] || _briefEvent(p);
}

/** "2027-01-26" (or a sheet date) as "26 Jan 2027"; anything else unchanged. */
function _niceDate(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, "d MMM yyyy");
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || "").trim());
  if (!m) return String(v || "").trim();
  return Number(m[3]) + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1] + " " + m[1];
}

/** How a brief is known everywhere: event, name and date. */
function _briefTitle(p) {
  const name = String(p.name || "").trim().replace(/\s+/g, " ").slice(0, 40);
  return [_briefEvent(p), name, _niceDate(p.date)].filter(function (x) { return x; }).join(DOT);
}

/** The answers as [label, value] pairs, in form order. */
function _briefPairs(p) {
  const out = [];
  BRIEF_FIELDS.forEach(function (f) {
    const raw = p[f[1]];
    const v = raw instanceof Date ? Utilities.formatDate(raw, TZ, "d MMM yyyy") : String(raw || "").trim();
    if (v) out.push([f[2], f[1] === "date" ? _niceDate(v) : v]);
  });
  return out;
}

/** The answers, one per line. */
function _briefLines(p, when) {
  const lines = when ? ["Received: " + Utilities.formatDate(when, TZ, "d MMM yyyy, h:mm a") + " IST", ""] : [];
  _briefPairs(p).forEach(function (kv) {
    lines.push(kv[1].indexOf("\n") >= 0 ? kv[0] + ":\n  " + kv[1].split("\n").join("\n  ") : kv[0] + ": " + kv[1]);
  });
  return lines.join("\n");
}

function _openBriefSheet() {
  const ss = _spreadsheet();
  let sheet = ss.getSheetByName(BRIEF_SHEET);
  if (!sheet) sheet = ss.insertSheet(BRIEF_SHEET);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, BRIEF_HEADERS.length).setValues([BRIEF_HEADERS]);
    sheet.setFrozenRows(1);
    return sheet;
  }
  const lastCol = sheet.getLastColumn();
  const existing = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  const missing = BRIEF_HEADERS.filter(function (h) { return existing.indexOf(h) < 0; });
  if (missing.length) sheet.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]);
  return sheet;
}

/* ---------- quotes (owner only) ---------- */

/** True only for the account the script runs as (the "Only myself" deployment). */
function _isOwner() {
  try {
    const a = String(Session.getActiveUser().getEmail() || "").toLowerCase();
    return !!a && a === _me();
  } catch (err) {
    return false;
  }
}

function _prices() {
  const out = {};
  Object.keys(PRICE_DEFAULTS).forEach(function (k) { out[k] = PRICE_DEFAULTS[k]; });
  try {
    const o = JSON.parse(_cfg("PRICES") || "{}");
    Object.keys(o).forEach(function (k) { if (typeof o[k] === "number" && isFinite(o[k])) out[k] = o[k]; });
  } catch (err) { console.error("PRICES is not valid JSON"); }
  return out;
}

/** A per-client starting price (e.g. someone quoted before a price change). */
function _exception(c) {
  let list = [];
  try { list = JSON.parse(_cfg("PRICE_EXCEPTIONS") || "[]"); } catch (err) { console.error("PRICE_EXCEPTIONS is not valid JSON"); }
  if (!Array.isArray(list)) return null;
  const who = (String(c.name || "") + " " + String(c.email || "")).toLowerCase();
  for (let i = 0; i < list.length; i++) {
    const x = list[i] || {};
    if (!x.match || typeof x.base !== "number") continue;
    if (who.indexOf(String(x.match).toLowerCase()) < 0) continue;
    // A date, when given, must match a brief's date; enquiry dates are free text, so they never block a match.
    if (x.date && /^\d{4}-\d{2}-\d{2}$/.test(String(c.date)) && String(c.date) !== String(x.date)) continue;
    return { base: x.base, floor: typeof x.floor === "number" ? x.floor : x.base };
  }
  return null;
}

/** Everything the quote needs about one enquiry or brief, from its sheet row. */
function _loadCase(kind, ref) {
  if (kind === "brief") {
    const f = _findRow(_openBriefSheet(), "Ref", ref);
    if (!f) throw new Error("No brief called \"" + ref + "\" in the Briefs sheet.");
    const p = {};
    BRIEF_FIELDS.forEach(function (fl) { p[fl[1]] = _get(f, fl[0]); });
    if (p.date instanceof Date) p.date = Utilities.formatDate(p.date, TZ, "yyyy-MM-dd");
    return { kind: kind, ref: ref, found: f, p: p, name: String(p.name), email: String(p.email).trim(), phone: String(p.phone),
      date: String(p.date), shoot: "your " + _shootName(p) + (p.date ? " on " + _niceDate(p.date) : ""),
      title: _briefEvent(p) + (p.date ? DOT + _niceDate(p.date) : ""),
      threadId: String(_get(f, "Thread ID")), threadSubject: String(_get(f, "Thread subject")),
      enquiryRef: String(_get(f, "Enquiry ref")), details: _briefPairs(p) };
  }
  if (kind === "enquiry") {
    const f = _findRow(_openSheet(), "Ref", ref);
    if (!f) throw new Error("No enquiry with this reference in the Enquiries sheet.");
    const date = _cell(f, "Date", 60);
    const nice = _niceDate(date);
    // In the client's email, a date only when it reads as one ("on 26 Jan 2027", "on Oct or Nov 2027").
    const iso = _parseLooseDate(date);
    const when = iso ? _niceDate(iso) : _safeDateText(date);
    const et = _cell(f, "EventType", 80);
    // "Other" with no words (a lead saved before the event was known) reads as "your shoot".
    const named = et && et.toLowerCase() !== "other" ? et : "";
    const ev = _enquiryEvent(named) || (named ? _shootName({ eventType: named }) : "");
    const details = [["Name", _get(f, "Name")], ["Email", _get(f, "Email")], ["Phone", _get(f, "Phone")],
      ["Event", et], ["Date", nice], ["Coverage starts", _cell(f, "Start time", 5)], ["Hours", _cell(f, "Hours", 20)],
      ["Venue", _get(f, "Venue")], ["Google Maps", _get(f, "Maps link")], ["City", _typedCity(f)], ["Budget", _get(f, "Budget")],
      ["Message", _get(f, "Message")]].filter(function (kv) { return String(kv[1]).trim(); })
      .map(function (kv) { return [kv[0], String(kv[1])]; });
    return { kind: kind, ref: ref, found: f, p: { hours: _cell(f, "Hours", 20) }, name: String(_get(f, "Name")), email: String(_get(f, "Email")).trim(),
      phone: String(_get(f, "Phone")), date: date, shoot: "your " + (ev || "shoot") + (when ? " on " + when : ""),
      title: (named || "Enquiry") + (when ? DOT + when : ""),
      threadId: String(_get(f, "Thread ID")), threadSubject: String(_get(f, "Thread subject")), enquiryRef: ref, details: details };
  }
  throw new Error("Unknown kind");
}

/** Starting lines for a quote, from the brief's hours and add-ons. */
function _quoteDefaults(c) {
  const P = _prices();
  const ex = _exception(c);
  const lines = [{ label: "Candid photography by " + OWNER_NAME + ", up to " + P.baseHours + " hours", amount: ex ? ex.base : P.base, note: "" }];
  const h = String(c.p.hours || "").trim();
  const hours = /full/i.test(h) ? P.fullDayHours : Number(h) || 0;
  const addons = String(c.p.addons || "").split(", ").map(function (s) { return s.trim(); }).filter(String);
  let extra = Math.max(0, hours - P.baseHours);
  if (!extra && addons.some(function (a) { return /extra hours/i.test(a); })) extra = 1;
  if (extra) lines.push({ label: "Extra coverage, " + extra + " hour" + (extra > 1 ? "s" : ""), amount: extra * P.extraHour, note: "" });
  addons.forEach(function (a) {
    if (/extra hours/i.test(a)) return;
    if (/second photographer/i.test(a)) lines.push({ label: "Second photographer", amount: P.second, note: "" });
    else if (/group|stage photos|band or cast/i.test(a)) lines.push({ label: a, amount: P.groups, note: "" });
    else if (/directed/i.test(a)) lines.push({ label: a, amount: P.directed, note: "" });
    else if (/outstation/i.test(a)) lines.push({ label: "Outstation travel and stay", amount: 0, note: "At actual cost" });
    else if (/something else/i.test(a)) lines.push({ label: String(c.p.addonOther || "Add-on").slice(0, 120), amount: 0, note: "" });
    else lines.push({ label: a.slice(0, 120), amount: 0, note: "" });
  });
  return { lines: lines, advancePct: P.advancePct, validDays: P.validDays, note: "",
    floor: ex ? ex.floor : P.floor, exception: !!ex, prices: P };
}

function _int(v, lo, hi, dflt) {
  const n = Math.round(Number(String(v === undefined || v === null ? "" : v).replace(/[^\d.\-]/g, "")));
  if (!isFinite(n) || String(v).trim() === "") return dflt;
  return Math.min(hi, Math.max(lo, n));
}
function _clip(v, n) { return String(v || "").replace(/[\r\n]+/g, " ").trim().slice(0, n); }

/** Clean the page's input and work out the totals; the server's numbers are the ones sent. */
function _quoteBuild(c, q) {
  q = q || {};
  const d = _quoteDefaults(c);
  const lines = (Array.isArray(q.lines) ? q.lines : []).slice(0, 20).map(function (l) {
    return { label: _clip(l && l.label, 120), amount: _int(l && l.amount, -1000000, 1000000, 0), note: _clip(l && l.note, 60) };
  }).filter(function (l) { return l.label; });
  const total = lines.reduce(function (s, l) { return s + l.amount; }, 0);
  const pct = _int(q.advancePct, 0, 100, d.advancePct);
  const days = _int(q.validDays, 1, 60, d.validDays);
  const advance = Math.round(total * pct / 100 / 100) * 100;
  const errors = [];
  if (!lines.length) errors.push("Add at least one line.");
  if (total < d.floor) errors.push("The total can't be below " + _inr(d.floor) + ".");
  const validUntil = new Date(Date.now() + days * 86400000);
  return { lines: lines, total: total, advancePct: pct, advance: advance, balance: total - advance, validDays: days,
    validUntil: validUntil, note: String(q.note || "").trim().slice(0, 1500), errors: errors, floor: d.floor };
}

/** Rupees, Indian grouping: 120000 -> "\u20B91,20,000". */
function _inr(n) {
  const neg = n < 0;
  const s = String(Math.abs(Math.round(n)));
  let last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  if (rest) last3 = "," + last3;
  return (neg ? "-" : "") + "\u20B9" + rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + last3;
}
function _amountText(l) { return l.amount ? _inr(l.amount) : l.note || "Included"; }

/** The quote email: note, lines, booking terms, then the brief for reference. */
function _quoteEmail(c, b) {
  const first = _firstName(c.name);
  const until = Utilities.formatDate(b.validUntil, TZ, "d MMM yyyy");
  const pay = String(_cfg("PAYMENT_DETAILS") || "").trim();
  const td = 'style="padding:10px 0;border-bottom:1px solid #e6e2da;vertical-align:top"';
  const tdr = 'style="padding:10px 0 10px 16px;border-bottom:1px solid #e6e2da;text-align:right;white-space:nowrap;vertical-align:top"';
  const rows = b.lines.map(function (l) {
    return "<tr><td " + td + ">" + _esc(l.label) + (l.amount && l.note ? '<br><span style="color:#6b6760;font-size:14px">' + _esc(l.note) + "</span>" : "") +
      "</td><td " + tdr + ">" + _esc(_amountText(l)) + "</td></tr>";
  }).join("");
  const booking = (b.advancePct
    ? "To confirm your date, the advance is " + b.advancePct + "% (" + _inr(b.advance) + "). The balance of " + _inr(b.balance) + " is due on the event day."
    : "The full amount is due on the event day.") +
    " This quote is valid until " + until + ", and the date is held once the advance is received.";
  const next = pay ? "Payment details: " + pay : "If you'd like to go ahead, just reply to this email and I'll send the payment details.";
  const noteHtml = b.note ? b.note.split(/\n{2,}/).map(function (para) { return "<p>" + _esc(para).replace(/\n/g, "<br>") + "</p>"; }).join("") : "";
  const brief = c.kind === "brief" && c.details.length
    ? '<p style="margin:32px 0 8px;font-weight:600">Your brief, for reference</p><table style="border-collapse:collapse;width:100%;font-size:14px;color:#3d3a35">' +
      c.details.map(function (kv) {
        return '<tr><td style="padding:4px 12px 4px 0;color:#6b6760;vertical-align:top;white-space:nowrap">' + _esc(kv[0]) +
          '</td><td style="padding:4px 0;vertical-align:top">' + _esc(kv[1]).replace(/\n/g, "<br>") + "</td></tr>";
      }).join("") + "</table><p style=\"font-size:14px;color:#6b6760\">If anything here changes, just reply to this email.</p>"
    : "";
  const html = _mailHtml(
    "<p>Hi " + _esc(first) + ",</p>" + noteHtml +
    "<p>Here is your quote for " + _esc(c.shoot) + ".</p>" +
    '<table style="border-collapse:collapse;width:100%;margin:8px 0 4px">' + rows +
    '<tr><td style="padding:12px 0;font-weight:700">Total</td><td style="padding:12px 0 12px 16px;text-align:right;font-weight:700;white-space:nowrap">' + _inr(b.total) + "</td></tr></table>" +
    "<p>" + _esc(booking) + "</p><p>" + _esc(next) + "</p>" +
    '<p>What\'s included, delivery and booking terms: <a style="color:#1c1b19" href="' + SITE_URL + '/terms">How I work</a>.</p>' +
    brief + _signature()
  );
  const text = ["Hi " + first + ",", ""]
    .concat(b.note ? [b.note, ""] : [])
    .concat(["Here is your quote for " + c.shoot + ".", ""])
    .concat(b.lines.map(function (l) { return "- " + l.label + ": " + _amountText(l) + (l.amount && l.note ? " (" + l.note + ")" : ""); }))
    .concat(["Total: " + _inr(b.total), "", booking, next, "",
      "What's included, delivery and booking terms: " + SITE_URL + "/terms"])
    .concat(c.kind === "brief" && c.details.length ? ["", "Your brief, for reference:", _briefLines(c.p, null), "", "If anything here changes, just reply to this email."] : [])
    .join("\n") + "\n" + _signatureText();
  const subject = "Your quote" + DOT + c.title + DOT + BRAND;
  return { subject: subject, html: html, text: text };
}

function _ownerOnly() {
  if (!_isOwner()) throw new Error("Not allowed");
}

/** Called by the quote page: totals, problems and the email as the client will see it. */
function quotePreview(kind, ref, q) {
  _ownerOnly();
  const c = _loadCase(String(kind), String(ref));
  const b = _quoteBuild(c, q);
  const m = _quoteEmail(c, b);
  return { total: _inr(b.total), advance: _inr(b.advance), balance: _inr(b.balance),
    validUntil: Utilities.formatDate(b.validUntil, TZ, "d MMM yyyy"), errors: b.errors, subject: m.subject, html: m.html };
}

/** Called by the quote page: send a test to the owner, or the quote to the client in their thread. */
function quoteSend(kind, ref, q, test) {
  _ownerOnly();
  const c = _loadCase(String(kind), String(ref));
  const b = _quoteBuild(c, q);
  if (b.errors.length) return { ok: false, errors: b.errors };
  const m = _quoteEmail(c, b);
  if (test) {
    _send({ to: _me(), subject: "[Test] " + m.subject, html: m.html, text: m.text });
    return { ok: true, test: true, to: _me() };
  }
  if (!_validEmail(c.email)) return { ok: false, errors: ["This " + c.kind + " has no valid client email."] };
  let info = null;
  if (c.threadId && typeof Gmail !== "undefined") {
    try { info = _threadInfo(c.threadId); } catch (err) { console.error("thread lookup failed: " + err); }
  }
  const base = info && info.subject ? info.subject : c.threadSubject;
  const subject = base ? "Re: " + String(base).replace(/^(\s*re:\s*)+/i, "") : m.subject;
  const sent = _send({ to: c.email, subject: subject, html: m.html, text: m.text,
    threadId: info ? c.threadId : "", inReplyTo: info ? info.last : "", references: info ? info.refs : "" });
  const record = JSON.stringify({ lines: b.lines, advancePct: b.advancePct, validDays: b.validDays, note: b.note, total: b.total });
  _set(c.found, "Quote sent", new Date());
  _set(c.found, "Quote total", b.total);
  _set(c.found, "Quote", record);
  _set(c.found, "Status", "Quoted");
  if (!info && sent.threadId) {
    _setText(c.found, "Thread ID", sent.threadId);
    _setText(c.found, "Thread subject", subject);
  }
  // Keep the enquiry in step: quoted, and due for a follow-up when the quote lapses.
  try {
    const enq = c.kind === "enquiry" ? c.found : c.enquiryRef ? _findRow(_openSheet(), "Ref", c.enquiryRef) : null;
    if (enq) {
      if (enq !== c.found) { _set(enq, "Status", "Quoted"); _set(enq, "Quote sent", new Date()); _set(enq, "Quote total", b.total); }
      _set(enq, "Follow-up date", b.validUntil);
    }
  } catch (err) { console.error("enquiry update failed: " + err); }
  return { ok: true, to: c.email, threaded: !!info, total: _inr(b.total) };
}

/** Page data as JSON that is safe inside a <script> tag. */
function _pageJson(data) {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/** The owner's quote page: the client's details, editable lines, preview, send. */
function _quotePage(kind, ref) {
  let c;
  try { c = _loadCase(kind, ref); } catch (err) { return _json({ ok: false, error: String(err) }); }
  const d = _quoteDefaults(c);
  let last = null;
  try { last = JSON.parse(String(_get(c.found, "Quote") || "null")); } catch (err) { last = null; }
  const sentAt = _get(c.found, "Quote sent");
  const data = {
    kind: kind, ref: ref, title: c.title, name: c.name, email: c.email, phone: c.phone,
    wa: _waLink(c.phone, "Hi " + _firstName(c.name) + ", this is Ganesh Partheeban."),
    details: c.details, threaded: !!c.threadId, threadSubject: c.threadSubject,
    floor: _inr(d.floor), exception: d.exception,
    lastSent: sentAt instanceof Date ? Utilities.formatDate(sentAt, TZ, "d MMM yyyy, h:mm a") : String(sentAt || ""),
    lastTotal: last && typeof last.total === "number" ? _inr(last.total) : "",
    start: last && Array.isArray(last.lines) ? last : { lines: d.lines, advancePct: d.advancePct, validDays: d.validDays, note: "" },
    quick: [
      { label: "Extra hour", amount: d.prices.extraHour },
      { label: "Second photographer", amount: d.prices.second },
      { label: "Group & family portraits", amount: d.prices.groups },
      { label: "Directed portraits", amount: d.prices.directed },
      { label: "Outstation travel and stay", amount: 0, note: "At actual cost" },
      { label: "Discount", amount: -1000 },
    ],
  };
  const json = _pageJson(data);
  const css = [
    "*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1c1b19;background:#f7f5f0}",
    "main{max-width:760px;margin:0 auto;padding:20px 16px 80px}h1{font-size:22px;margin:4px 0 2px}h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:#6b6760;margin:28px 0 8px}",
    ".muted{color:#6b6760}.box{background:#fff;border:1px solid #e0dbd1;border-radius:10px;padding:14px}",
    "a{color:#1c1b19}dl{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;margin:0}dt{color:#6b6760}dd{margin:0;white-space:pre-wrap;word-break:break-word}",
    ".line{display:grid;grid-template-columns:1fr 120px 32px;gap:8px;margin-bottom:8px}.line .note{grid-column:1/3}",
    "input,textarea{font:inherit;width:100%;padding:9px 10px;border:1px solid #cfc8bb;border-radius:8px;background:#fff;color:#1c1b19}input.amt{text-align:right}",
    "button{font:inherit;cursor:pointer;border-radius:999px;border:1px solid #1c1b19;background:#fff;color:#1c1b19;padding:8px 14px}",
    "button.x{border:none;padding:0;font-size:20px;color:#9a948a}button.primary{background:#1c1b19;color:#fff}button:disabled{opacity:.45;cursor:not-allowed}",
    ".chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.chips button{font-size:13px;padding:5px 10px}",
    ".row{display:grid;grid-template-columns:1fr 1fr;gap:10px}.sum{display:grid;grid-template-columns:1fr auto;gap:4px 12px;font-size:16px}.sum b{font-size:20px}",
    ".err{color:#b42318;margin:8px 0 0}.ok{color:#1f7a3d}iframe{width:100%;height:640px;border:1px solid #e0dbd1;border-radius:10px;background:#fff}",
    ".actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}#status{margin-top:12px;font-weight:600}",
  ].join("");
  const html = "<!doctype html><html><head><meta charset=\"utf-8\"><base target=\"_blank\"><style>" + css + "</style></head><body><main id=\"app\"></main>" +
    "<script>var DATA=" + json + ";(" + _quoteClient.toString() + ")();</script></body></html>";
  return HtmlService.createHtmlOutput(html)
    .setTitle("Quote" + DOT + c.title)
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

/** Runs in the owner's browser (serialised into the quote page); never on the server. */
function _quoteClient() {
  var D = DATA;
  var app = document.getElementById("app");
  var state = { lines: D.start.lines.map(function (l) { return { label: l.label, amount: l.amount, note: l.note || "" }; }),
    advancePct: D.start.advancePct, validDays: D.start.validDays, note: D.start.note || "" };
  var busy = false, timer = null, lastPreview = null;
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k.indexOf("on") === 0) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function payload() {
    return { lines: state.lines.map(function (l) { return { label: l.label, amount: l.amount, note: l.note }; }),
      advancePct: state.advancePct, validDays: state.validDays, note: state.note };
  }
  var linesBox = el("div", { id: "lines" });
  var sumBox = el("div", { class: "box sum", id: "sum" });
  var errBox = el("div", { id: "errors" });
  var frame = el("iframe", { id: "preview", sandbox: "", title: "Email preview" });
  var status = el("p", { id: "status", role: "status" });
  var testBtn = el("button", { type: "button", id: "test", text: "Send test to me", onclick: function () { send(true); } });
  var sendBtn = el("button", { type: "button", id: "send", class: "primary", text: "Send to " + D.email, onclick: function () { send(false); } });

  function renderLines() {
    linesBox.textContent = "";
    state.lines.forEach(function (l, i) {
      var label = el("input", { "aria-label": "Line " + (i + 1) + " description", value: l.label, oninput: function (e) { l.label = e.target.value; schedule(); } });
      var amt = el("input", { class: "amt", inputmode: "numeric", "aria-label": "Line " + (i + 1) + " amount in rupees", value: String(l.amount),
        oninput: function (e) { l.amount = Number(String(e.target.value).replace(/[^\d\-]/g, "")) || 0; schedule(); } });
      var x = el("button", { type: "button", class: "x", "aria-label": "Remove line " + (i + 1), text: "\u00D7",
        onclick: function () { state.lines.splice(i, 1); renderLines(); schedule(); } });
      var note = el("input", { class: "note", placeholder: "Small print (optional), e.g. At actual cost", "aria-label": "Line " + (i + 1) + " note", value: l.note,
        oninput: function (e) { l.note = e.target.value; schedule(); } });
      linesBox.appendChild(el("div", { class: "line" }, [label, amt, x, note]));
    });
  }
  function schedule() {
    clearTimeout(timer);
    sendBtn.disabled = true;
    testBtn.disabled = true;
    timer = setTimeout(preview, 400);
  }
  function preview() {
    google.script.run.withSuccessHandler(function (r) {
      lastPreview = r;
      sumBox.textContent = "";
      [["Total", r.total], ["Advance (" + state.advancePct + "%)", r.advance], ["Balance on the day", r.balance], ["Valid until", r.validUntil]]
        .forEach(function (kv, i) {
          sumBox.appendChild(el("span", { text: kv[0] }));
          sumBox.appendChild(i === 0 ? el("b", { id: "total", text: kv[1] }) : el("span", { text: kv[1] }));
        });
      errBox.textContent = "";
      r.errors.forEach(function (m) { errBox.appendChild(el("p", { class: "err", text: m })); });
      frame.setAttribute("srcdoc", r.html);
      sendBtn.disabled = busy || r.errors.length > 0;
      testBtn.disabled = busy || r.errors.length > 0;
    }).withFailureHandler(function (e) { errBox.textContent = ""; errBox.appendChild(el("p", { class: "err", text: String(e && e.message || e) })); })
      .quotePreview(D.kind, D.ref, payload());
  }
  function send(test) {
    if (!test && !window.confirm("Send this quote (" + (lastPreview ? lastPreview.total : "") + ") to " + D.email + "?")) return;
    busy = true;
    sendBtn.disabled = true;
    testBtn.disabled = true;
    status.className = "";
    status.textContent = test ? "Sending a test to you\u2026" : "Sending to " + D.email + "\u2026";
    google.script.run.withSuccessHandler(function (r) {
      busy = false;
      if (!r.ok) { status.className = "err"; status.textContent = r.errors.join(" "); preview(); return; }
      status.className = "ok";
      status.textContent = r.test ? "Test sent to " + r.to + ". Check your inbox." :
        "Quote of " + r.total + " sent to " + r.to + (r.threaded ? ", in the same email thread." : ".");
      preview();
    }).withFailureHandler(function (e) {
      busy = false;
      status.className = "err";
      status.textContent = "Not sent: " + String(e && e.message || e);
      preview();
    }).quoteSend(D.kind, D.ref, payload(), !!test);
  }

  var head = el("div", {}, [
    el("p", { class: "muted", text: "Quote" + (D.kind === "enquiry" ? " from an enquiry" : " from a brief") }),
    el("h1", { text: D.title }),
    el("p", {}, [document.createTextNode(D.name + " \u00B7 "), el("a", { href: "mailto:" + D.email, text: D.email })].concat(
      D.phone ? [document.createTextNode(" \u00B7 "), el("a", { href: D.wa || ("tel:" + D.phone), target: "_blank", rel: "noopener", text: D.phone })] : [])),
    el("p", { class: "muted", id: "thread", text: D.threaded
      ? "Sends as a reply in your thread \u201C" + D.threadSubject + "\u201D."
      : "No thread yet, so this starts a new email to the client." }),
  ]);
  if (D.lastSent) head.appendChild(el("p", { class: "box", id: "last", text: "Last quote sent " + D.lastSent + (D.lastTotal ? ", " + D.lastTotal : "") + ". Sending again sends a revised quote in the same thread." }));
  var dl = el("dl");
  D.details.forEach(function (kv) { dl.appendChild(el("dt", { text: kv[0] })); dl.appendChild(el("dd", { text: kv[1] })); });
  var chips = el("div", { class: "chips" });
  D.quick.forEach(function (q) {
    chips.appendChild(el("button", { type: "button", text: "+ " + q.label, onclick: function () {
      state.lines.push({ label: q.label, amount: q.amount, note: q.note || "" }); renderLines(); schedule(); } }));
  });
  chips.appendChild(el("button", { type: "button", text: "+ Blank line", onclick: function () {
    state.lines.push({ label: "", amount: 0, note: "" }); renderLines(); schedule(); } }));
  var pct = el("input", { id: "pct", inputmode: "numeric", value: String(state.advancePct), oninput: function (e) { state.advancePct = Number(e.target.value) || 0; schedule(); } });
  var days = el("input", { id: "days", inputmode: "numeric", value: String(state.validDays), oninput: function (e) { state.validDays = Number(e.target.value) || 0; schedule(); } });
  var note = el("textarea", { id: "note", rows: "3", placeholder: "A personal line above the quote (optional)", oninput: function (e) { state.note = e.target.value; schedule(); } });
  note.value = state.note;

  [head,
    el("h2", { text: "What they asked for" }), el("div", { class: "box" }, [dl]),
    el("h2", { text: "Quote lines" }), linesBox, chips,
    el("p", { class: "muted", text: "Minimum total " + D.floor + (D.exception ? " (special price for this client)" : "") + ". A line at \u20B90 shows its small print, or \u201CIncluded\u201D." }),
    el("div", { class: "row" }, [el("label", {}, [el("span", { class: "muted", text: "Advance %" }), pct]), el("label", {}, [el("span", { class: "muted", text: "Valid for (days)" }), days])]),
    el("h2", { text: "Personal note" }), note,
    el("h2", { text: "Totals" }), sumBox, errBox,
    el("div", { class: "actions" }, [testBtn, sendBtn]), status,
    el("h2", { text: "Email preview" }), frame,
  ].forEach(function (n) { app.appendChild(n); });
  renderLines();
  schedule();
}

/* ---------- brief links (owner only) ---------- */

/** What the owner's page offers: the same lists as the brief on the site. */
const BRIEF_EVENTS = ["Mehendi", "Haldi", "Sangeet", "Engagement", "Wedding", "Reception", "Family function", "Concert / show", "Portraits", "Other"];
const BRIEF_HOURS = ["1", "2", "3", "4", "6", "8", "Full day"];
const BRIEF_BUDGETS = ["\u20B915,000 to \u20B925,000", "\u20B925,000 to \u20B950,000", "\u20B950,000 to \u20B91,00,000", "Above \u20B91,00,000", "Not sure yet"];

/** An enquiry's event as one of the brief's: [event, the words for "Other"]. */
function _briefEventOf(t) {
  const v = String(t || "").trim().replace(/\s+/g, " ");
  if (!v) return ["", ""];
  const low = v.toLowerCase();
  for (let i = 0; i < BRIEF_EVENTS.length; i++) if (BRIEF_EVENTS[i].toLowerCase() === low) return [BRIEF_EVENTS[i], ""];
  const map = { "family / cultural": "Family function", "event / concert / show": "Concert / show" };
  return map[low] ? [map[low], ""] : ["Other", v.slice(0, 80)];
}

/** A typed date ("18 Oct 2027", "October 18, 2027", "18/10/2027", "2027-10-18") as yyyy-MM-dd, or "". */
function _parseLooseDate(v) {
  const t = String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  let y = 0, m = 0, d = 0, x = null;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) { y = +x[1]; m = +x[2]; d = +x[3]; }
  else if ((x = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(t))) { d = +x[1]; m = +x[2]; y = +x[3]; }
  else if ((x = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)\.?,? (\d{4})$/.exec(t))) { d = +x[1]; m = months.indexOf(x[2].slice(0, 3)) + 1; y = +x[3]; }
  else if ((x = /^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/.exec(t))) { m = months.indexOf(x[1].slice(0, 3)) + 1; d = +x[2]; y = +x[3]; }
  else return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (m < 1 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  return y + "-" + ("0" + m).slice(-2) + "-" + ("0" + d).slice(-2);
}

/** The Google Maps link in what was pasted (Maps' Share copies the place name too), or "". */
function _mapsUrl(v) {
  const m = /https?:\/\/[^\s<>"]+/.exec(String(v || ""));
  if (!m) return "";
  const url = m[0].replace(/[),.;]+$/, "");
  const h = /^https?:\/\/([^\/?#]+)(.*)$/i.exec(url);
  if (!h) return "";
  const host = h[1].toLowerCase();
  const path = h[2];
  const google = /^(www\.|maps\.)?google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;
  const ok = host === "maps.app.goo.gl" || (host === "goo.gl" && path.indexOf("/maps") === 0) ||
    (host === "g.co" && path.indexOf("/kgs") === 0) ||
    (google.test(host) && (host.indexOf("maps.") === 0 || path.indexOf("/maps") === 0));
  return ok ? url : "";
}

/** The owner's answers, cleaned and checked: { d, errors }. */
function _linkClean(raw, today) {
  raw = raw || {};
  const s = function (k, n) { return String(raw[k] === undefined || raw[k] === null ? "" : raw[k]).replace(/[\r\n]+/g, " ").trim().slice(0, n); };
  const d = {
    name: s("name", 100), email: s("email", 120), phone: s("phone", 30),
    event: s("event", 40), eventOther: s("eventOther", 80), date: s("date", 10), startTime: s("startTime", 5),
    hours: s("hours", 10), venue: s("venue", 200), mapsUrl: s("mapsUrl", 500), city: s("city", 80), budget: s("budget", 40),
    notes: String(raw.notes || "").trim().slice(0, 2000), note: String(raw.note || "").trim().slice(0, 1500),
  };
  const errors = [];
  if (d.name.length < 2) errors.push("Add the client's name.");
  if (d.email && !_validEmail(d.email)) errors.push("That email doesn't look right.");
  if (BRIEF_EVENTS.indexOf(d.event) < 0) d.event = "";
  if (d.event !== "Other") d.eventOther = "";
  if (d.date && !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) errors.push("Pick the date from the calendar, or leave it empty.");
  else if (d.date && d.date < today) errors.push("That date has passed.");
  if (d.startTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.startTime)) errors.push("Pick the start time, or leave it empty.");
  if (BRIEF_HOURS.indexOf(d.hours) < 0) d.hours = "";
  if (BRIEF_BUDGETS.indexOf(d.budget) < 0) d.budget = "";
  if (d.mapsUrl) {
    const u = _mapsUrl(d.mapsUrl);
    if (u) d.mapsUrl = u;
    else errors.push("The Maps link should be a Google Maps link (in Maps: Share, then Copy link).");
  }
  return { d: d, errors: errors };
}

/** The email that brings the client their brief link: { subject, html, text }. */
function _linkEmail(d, link) {
  const p = { eventType: d.event, eventOther: d.eventOther };
  const named = !!d.event && !(d.event === "Other" && !d.eventOther);
  const what = (named ? _shootName(p) : "shoot") + (d.date ? " on " + _niceDate(d.date) : "");
  const first = _firstName(d.name);
  const wa = "https://wa.me/" + OWNER_WHATSAPP + "?text=" + encodeURIComponent("Hi Ganesh Partheeban, I have a question about my shoot.");
  const a = 'style="color:#1c1b19"';
  const ask = "Thank you for considering me for your " + what + ". To plan the coverage and send you an exact quote, I'd love a few details about the day: the venue, timings, hours and what matters most to you. I've filled in what I already know, so it takes about three minutes";
  const noteHtml = d.note ? d.note.split(/\n{2,}/).map(function (para) { return "<p>" + _esc(para).replace(/\n/g, "<br>") + "</p>"; }).join("") : "";
  const html = _mailHtml(
    "<p>Hi " + _esc(first) + ",</p>" + noteHtml +
    "<p>" + _esc(ask) + ".</p>" +
    '<p style="margin:24px 0"><a href="' + link + '" style="display:inline-block;background:#1c1b19;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600">Fill in your shoot details</a></p>' +
    "<p>If you'd rather talk, call me on <a " + a + ' href="tel:+' + OWNER_WHATSAPP + '">' + OWNER_PHONE + "</a> or message me on <a " + a + ' href="' + wa + '">WhatsApp</a>.</p>' +
    _signature()
  );
  const text = ["Hi " + first + ",", ""].concat(d.note ? [d.note, ""] : [])
    .concat([ask + ":", link, "", "If you'd rather talk, call or WhatsApp me on " + OWNER_PHONE + "."])
    .join("\n") + "\n" + _signatureText();
  return { subject: "Your " + what + DOT + BRAND, html: html, text: text };
}

/**
 * Two spellings of one person's name, loosely: "Asha" and "Asha K", "Sri Devi" and "Sridevi",
 * "K. Ravi" and "Ravi Krishnan" (initials, titles and word order aside).
 */
function _sameName(a, b) {
  const words = function (t) {
    return String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);
  };
  const wa = words(a);
  const wb = words(b);
  if (!wa.length || !wb.length) return true;
  const ja = wa.join("");
  const jb = wb.join("");
  if (ja.indexOf(jb) >= 0 || jb.indexOf(ja) >= 0) return true;
  const TITLES = ["dr", "mr", "mrs", "ms", "miss", "smt", "shri", "thiru", "tmt", "selvi"];
  const names = function (w) { return w.filter(function (x) { return x.length > 1 && TITLES.indexOf(x) < 0; }); };
  const na = names(wa);
  const nb = names(wb);
  const within = function (x, y) { return x.length > 0 && x.every(function (v) { return y.indexOf(v) >= 0; }); };
  return within(na, nb) || within(nb, na);
}

/**
 * Whether the owner's answers still describe the saved lead: the same email, a name that reads as
 * the same person's (a corrected spelling is never taken for someone else), or the same phone when
 * the emails don't say otherwise (a phone left over from the last lead doesn't count).
 */
function _samePerson(found, d) {
  const was = _cell(found, "Email", 120).toLowerCase();
  const now = String(d.email || "").trim().toLowerCase();
  if (was && was === now) return true;
  if (_sameName(_cell(found, "Name", 100), d.name)) return true;
  const digits = function (t) { return String(t || "").replace(/\D/g, "").slice(-10); };
  const phone = digits(_cell(found, "Phone", 30));
  return phone.length >= 6 && phone === digits(d.phone) && (!was || !now);
}

/**
 * Whether saving `d` over the lead retires the links sent so far and the email thread: both
 * belong to the address they went to. So a changed or removed email retires them, and so does
 * someone else's name over the lead. A corrected name alone keeps them.
 */
function _retires(found, d) {
  const email = _cell(found, "Email", 120).toLowerCase();
  return !_samePerson(found, d) || (!!email && email !== String(d.email || "").trim().toLowerCase());
}

/**
 * Save the owner's answers to the enquiry `ref`, or to a new row for a new lead. Returns
 * { found, retired } (retired: the links sent before stopped working), or { replace: name } when
 * the answers describe someone else and that wasn't confirmed.
 */
function _linkSave(ref, d, replace) {
  const sheet = _openSheet();
  const values = {
    "Name": d.name, "Email": d.email, "Phone": d.phone,
    "EventType": d.event === "Other" ? d.eventOther || "Other" : d.event,
    "Date": d.date, "Start time": d.startTime, "Hours": d.hours, "Venue": d.venue, "Maps link": d.mapsUrl,
    "City/Location": d.city, "Budget": d.budget, "Message": d.notes,
    "Checked": Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd HH:mm"),
  };
  if (ref) {
    const found = _findRow(sheet, "Ref", ref);
    if (!found) throw new Error("No enquiry with this reference in the Enquiries sheet.");
    // Typing a different person over a saved lead would replace them: the owner confirms first.
    // A new name with the same email or phone is the same person, and just saves.
    const was = _cell(found, "Name", 100);
    if (!_samePerson(found, d) && !replace) return { replace: was };
    const retired = _retires(found, d);
    // What the page could only show as a hint (a date in words, an older budget, the city guessed
    // from their IP address) stays as it is when the owner leaves the field empty.
    const today = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
    const typed = _cell(found, "Date", 60);
    const iso = _parseLooseDate(typed);
    if (!d.date && typed && !(iso && iso >= today)) delete values["Date"];
    const budget = _cell(found, "Budget", 40);
    if (!d.budget && budget && BRIEF_BUDGETS.indexOf(budget) < 0) delete values["Budget"];
    if (!d.city && _cell(found, "City/Location", 80) && !_typedCity(found)) delete values["City/Location"];
    // A message longer than the page shows stays whole unless the owner changed it.
    const msg = String(_get(found, "Message") || "").trim();
    if (msg.length > 2000 && msg.slice(0, 2000).trim() === d.notes) delete values["Message"];
    // A changed or removed email, or someone else, retires the links sent before (so a copy at
    // the old address stops working), and the next email starts a new thread at the new one.
    if (retired) {
      _setText(found, "Link key", _newSalt());
      _setText(found, "Thread ID", "");
      _setText(found, "Thread subject", "");
    }
    Object.keys(values).forEach(function (h) { _setText(found, h, values[h]); });
    return { found: found, retired: retired };
  }
  const now = new Date();
  const fresh = _newRef();
  _writeRow(sheet, Object.assign({ "Timestamp": now, "Type": "enquiry", "Status": "New", "Source page": "owner page",
    "Ref": fresh, "Follow-up date": new Date(now.getTime() + 24 * 60 * 60 * 1000) }, values), ["Timestamp", "Follow-up date"]);
  const found = _findRow(sheet, "Ref", fresh);
  if (!found) throw new Error("Could not save the lead to the Enquiries sheet.");
  return { found: found };
}

/** Called by the brief link page: problems, and the email as the client will see it. */
function linkPreview(ref, raw) {
  _ownerOnly();
  const c = _linkClean(raw, Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"));
  let thread = "";
  if (ref) {
    const found = _findRow(_openSheet(), "Ref", String(ref));
    if (found && _get(found, "Thread ID") && !_retires(found, c.d)) thread = String(_get(found, "Thread subject"));
  }
  const m = _linkEmail(c.d, SITE_URL + "/brief");
  return { errors: c.errors, to: c.d.email, html: m.html,
    subject: thread ? "Re: " + thread.replace(/^(\s*re:\s*)+/i, "") : m.subject };
}

/** Called by the brief link page: save, then email the link to the client, send a test to the owner, or just return it. */
function linkSend(ref, raw, mode, replace) {
  _ownerOnly();
  mode = String(mode || "");
  if (mode !== "send" && mode !== "test" && mode !== "copy") throw new Error("Unknown action");
  const c = _linkClean(raw, Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"));
  if (mode === "send" && !c.d.email) c.errors.push("Add the client's email to send the link, or copy the link instead.");
  if (c.errors.length) return { ok: false, errors: c.errors };
  const saved = _linkSave(ref ? String(ref) : "", c.d, replace === true);
  if (saved.replace !== undefined) return { ok: false, replace: saved.replace };
  const found = saved.found;
  const retired = !!saved.retired;
  const fresh = String(_get(found, "Ref"));
  const link = _briefLink(fresh, _cell(found, "Link key", 40));
  const markSent = function () {
    const st = String(_get(found, "Status"));
    if (!st || st === "New" || st === "Contacted") _setText(found, "Status", "Link sent");
  };
  if (mode === "copy") {
    markSent();
    return { ok: true, ref: fresh, name: c.d.name, link: link, retired: retired };
  }
  const m = _linkEmail(c.d, link);
  if (mode === "test") {
    // Saved either way, and the page keeps this lead, so trying again never adds another.
    try { _send({ to: _me(), subject: "[Test] " + m.subject, html: m.html, text: m.text }); } catch (err) {
      console.error("link test failed: " + err);
      return { ok: false, ref: fresh, name: c.d.name, retired: retired, errors: ["Saved, but the test didn't send: " + _errText(err) + "."] };
    }
    return { ok: true, test: true, to: _me(), ref: fresh, name: c.d.name, link: link, retired: retired };
  }
  const threadId = String(_get(found, "Thread ID"));
  let info = null;
  if (threadId && typeof Gmail !== "undefined") {
    try { info = _threadInfo(threadId); } catch (err) { console.error("thread lookup failed: " + err); }
  }
  const base = info && info.subject ? info.subject : threadId ? String(_get(found, "Thread subject")) : "";
  const subject = base ? "Re: " + String(base).replace(/^(\s*re:\s*)+/i, "") : m.subject;
  let sent = null;
  try {
    sent = _send({ to: c.d.email, subject: subject, html: m.html, text: m.text,
      threadId: info ? threadId : "", inReplyTo: info ? info.last : "", references: info ? info.refs : "" });
  } catch (err) {
    console.error("link send failed: " + err);
    return { ok: false, ref: fresh, name: c.d.name, retired: retired, errors: ["Saved, but the email didn't send: " + _errText(err) + ". Try again in a minute."] };
  }
  // The email is out: a sheet problem from here on is reported, never retried as a second email.
  let warning = "";
  try {
    if (!info && sent.threadId) {
      _setText(found, "Thread ID", sent.threadId);
      _setText(found, "Thread subject", subject);
    }
    markSent();
  } catch (err) {
    console.error("link bookkeeping failed: " + err);
    warning = "Sent to " + c.d.email + ", but the sheet wasn't updated (" + _errText(err) + "). Set its Status to \u201CLink sent\u201D yourself.";
  }
  return { ok: true, to: c.d.email, threaded: !!info, ref: fresh, name: c.d.name, link: link, warning: warning, retired: retired };
}

function _errText(err) { return String(err && err.message || err).slice(0, 200); }

/** The owner's page: what's known about a lead, editable, with the email preview and the actions. */
function _linkPage(ref) {
  let f = null;
  if (ref) {
    if (!/^[a-f0-9]{16}$/.test(ref)) return _json({ ok: false, error: "That isn't an enquiry reference." });
    try { f = _findRow(_openSheet(), "Ref", ref); } catch (err) { return _json({ ok: false, error: String(err) }); }
    if (!f) return _json({ ok: false, error: "No enquiry with this reference in the Enquiries sheet." });
  }
  const today = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
  const g = function (h, n) { return f ? _cell(f, h, n) : ""; };
  const ev = _briefEventOf(g("EventType", 80));
  const typedDate = g("Date", 60);
  const iso = _parseLooseDate(typedDate);
  const dateOk = !!iso && iso >= today;
  const budget = g("Budget", 40);
  const hours = g("Hours", 20);
  const time = g("Start time", 5);
  const ts = f ? _get(f, "Timestamp") : "";
  const data = {
    ref: f ? ref : "",
    today: today,
    received: ts instanceof Date ? Utilities.formatDate(ts, TZ, "d MMM yyyy, h:mm a") : "",
    status: g("Status", 40),
    instant: g("Instant reply", 120),
    threadSubject: g("Thread ID", 60) ? g("Thread subject", 200) : "",
    typedDate: typedDate && !dateOk ? typedDate : "",
    typedBudget: budget && BRIEF_BUDGETS.indexOf(budget) < 0 ? budget : "",
    form: {
      name: g("Name", 100), email: g("Email", 120), phone: g("Phone", 30), event: ev[0], eventOther: ev[1],
      date: dateOk ? iso : "", startTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : "",
      hours: BRIEF_HOURS.indexOf(hours) >= 0 ? hours : "", venue: g("Venue", 200), mapsUrl: g("Maps link", 500),
      city: f ? _typedCity(f) : "Chennai", budget: BRIEF_BUDGETS.indexOf(budget) >= 0 ? budget : "",
      notes: g("Message", 2000), note: "",
    },
    events: BRIEF_EVENTS, hours: BRIEF_HOURS, budgets: BRIEF_BUDGETS,
    newUrl: _linkToolLink(""),
    quoteUrl: f ? _quoteLink("enquiry", ref) : "",
  };
  const css = [
    "*{box-sizing:border-box}body{margin:0;font:15px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1c1b19;background:#f7f5f0}",
    "main{max-width:760px;margin:0 auto;padding:20px 16px 80px}h1{font-size:22px;margin:4px 0 2px}h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:#6b6760;margin:28px 0 8px}",
    ".muted{color:#6b6760}.box{background:#fff;border:1px solid #e0dbd1;border-radius:10px;padding:14px}a{color:#1c1b19}",
    ".grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.wide{grid-column:1/-1}label.field{display:block}label.field>span{display:block;font-size:13px;margin-bottom:4px}",
    "input,textarea,select{font:inherit;width:100%;padding:9px 10px;border:1px solid #cfc8bb;border-radius:8px;background:#fff;color:#1c1b19}",
    "button{font:inherit;cursor:pointer;border-radius:999px;border:1px solid #1c1b19;background:#fff;color:#1c1b19;padding:8px 14px}",
    "button.primary{background:#1c1b19;color:#fff}button:disabled{opacity:.45;cursor:not-allowed}.hint{font-size:13px;color:#6b6760;margin:4px 0 0}",
    ".err{color:#b42318;margin:8px 0 0}.ok{color:#1f7a3d}iframe{width:100%;height:560px;border:1px solid #e0dbd1;border-radius:10px;background:#fff}",
    ".actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}#status{margin-top:12px;font-weight:600}.row{display:flex;gap:8px}.row input{flex:1}",
    ".links{display:flex;flex-wrap:wrap;gap:16px;margin-top:6px;font-size:14px}[hidden]{display:none!important}@media (max-width:560px){.grid{grid-template-columns:1fr}}",
  ].join("");
  const html = "<!doctype html><html><head><meta charset=\"utf-8\"><base target=\"_blank\"><style>" + css + "</style></head><body><main id=\"app\"></main>" +
    "<script>var DATA=" + _pageJson(data) + ";(" + _linkClient.toString() + ")();</script></body></html>";
  return HtmlService.createHtmlOutput(html)
    .setTitle("Brief link" + DOT + (f ? data.form.name || "enquiry" : "new lead"))
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

/** Runs in the owner's browser (serialised into the brief link page); never on the server. */
function _linkClient() {
  var D = DATA;
  var app = document.getElementById("app");
  var state = JSON.parse(JSON.stringify(D.form));
  var ref = D.ref;
  var busy = false, timer = null, ready = false, to = state.email;
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k.indexOf("on") === 0) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  var status = el("p", { id: "status", role: "status" });
  var errBox = el("div", { id: "errors" });
  var meta = el("p", { class: "muted", id: "meta" });
  var frame = el("iframe", { id: "preview", sandbox: "", title: "Email preview" });
  var testBtn = el("button", { type: "button", id: "test", text: "Send test to me", onclick: function () { act("test"); } });
  var sendBtn = el("button", { type: "button", id: "send", class: "primary", text: "Send to client", onclick: function () { act("send"); } });
  var copyBtn = el("button", { type: "button", id: "copy", text: "Save and copy the link", onclick: function () { act("copy"); } });
  var linkInput = el("input", { id: "link", readonly: "", "aria-label": "The client's brief link" });
  var copyAgain = el("button", { type: "button", id: "copyagain", text: "Copy", onclick: function () { copyLink(); } });
  var linkBox = el("div", { id: "linkbox", class: "box", hidden: "" }, [
    el("p", { class: "muted", text: "The client's link. It opens their form with these details filled in." }),
    el("div", { class: "row" }, [linkInput, copyAgain]),
  ]);

  function buttons() {
    testBtn.disabled = busy || !ready;
    copyBtn.disabled = busy || !ready;
    sendBtn.disabled = busy || !ready || !to;
  }
  function wrap(label, control, hint, wide) {
    return el("label", { class: "field" + (wide ? " wide" : "") }, [el("span", { text: label }), control].concat(hint ? [el("p", { class: "hint", text: hint })] : []));
  }
  function input(key, label, type, hint, wide, extra) {
    var i = el(type === "textarea" ? "textarea" : "input", { id: key, name: key });
    if (type && type !== "textarea") i.setAttribute("type", type);
    Object.keys(extra || {}).forEach(function (k) { i.setAttribute(k, extra[k]); });
    i.value = state[key] || "";
    i.addEventListener("input", function () { state[key] = i.value; schedule(); });
    return wrap(label, i, hint, wide);
  }
  var otherRow = input("eventOther", "What is the event?", "text", "", true, { maxlength: "80" });
  function select(key, label, options, hint) {
    var s = el("select", { id: key, name: key });
    s.appendChild(el("option", { value: "", text: "Not known yet" }));
    options.forEach(function (o) { s.appendChild(el("option", { value: o, text: o })); });
    s.value = state[key] || "";
    s.addEventListener("change", function () {
      state[key] = s.value;
      if (key === "event") otherRow.hidden = s.value !== "Other";
      schedule();
    });
    return wrap(label, s, hint, false);
  }
  otherRow.hidden = state.event !== "Other";

  function schedule() {
    clearTimeout(timer);
    ready = false;
    buttons();
    timer = setTimeout(preview, 400);
  }
  function preview() {
    google.script.run.withSuccessHandler(function (r) {
      errBox.textContent = "";
      r.errors.forEach(function (m) { errBox.appendChild(el("p", { class: "err", text: m })); });
      to = r.to;
      meta.textContent = (r.to ? "To: " + r.to : "No email yet: add one to send it, or copy the link.") + " \u00B7 Subject: " + r.subject;
      threadLine.textContent = r.subject.indexOf("Re: ") === 0
        ? "Sends as a reply in the thread \u201C" + r.subject.slice(4) + "\u201D."
        : "No email thread yet, so this starts one. Their quote will reply in it.";
      frame.setAttribute("srcdoc", r.html);
      sendBtn.textContent = r.to ? "Send to " + r.to : "Send to client";
      ready = r.errors.length === 0;
      buttons();
    }).withFailureHandler(function (e) {
      errBox.textContent = "";
      errBox.appendChild(el("p", { class: "err", text: String(e && e.message || e) }));
    }).linkPreview(ref, state);
  }
  function copyLink() {
    linkInput.focus();
    linkInput.select();
    var done = function () { copyAgain.textContent = "Copied"; setTimeout(function () { copyAgain.textContent = "Copy"; }, 2000); };
    var fallback = function () { try { if (document.execCommand("copy")) done(); } catch (err) { /* select is enough */ } };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(linkInput.value).then(done, fallback); return; }
    } catch (err) { /* use the fallback */ }
    fallback();
  }
  function act(mode, replace) {
    if (mode === "send" && !replace && !window.confirm("Email the brief link to " + to + "?")) return;
    busy = true;
    buttons();
    status.className = "";
    status.textContent = mode === "test" ? "Sending a test to you\u2026" : mode === "send" ? "Sending to " + to + "\u2026" : "Saving\u2026";
    google.script.run.withSuccessHandler(function (r) {
      busy = false;
      buttons();
      if (r.replace !== undefined) {
        status.textContent = "";
        if (window.confirm("This page is saved as " + r.replace + ". Replace " + r.replace + "\u2019s details with " + (state.name || "these") + "\u2019s?\n\nOK: " + (state.name || "they") + " takes over this lead, and the link " + r.replace + " was sent stops working.\nCancel: " + r.replace + "\u2019s lead stays as it is. For a separate lead, open New lead.")) act(mode, true);
        else { status.className = "err"; status.textContent = "Not saved. For a different person, open New lead."; }
        return;
      }
      // Saved, even when the email then failed: the page now edits that one lead.
      if (r.ref) saved(r.ref, r.name);
      var gone = r.retired ? " The link they were sent before has stopped working." : "";
      if (!r.ok) { status.className = "err"; status.textContent = r.errors.join(" ") + gone; return; }
      linkInput.value = r.link;
      linkBox.hidden = false;
      status.className = r.warning ? "err" : "ok";
      status.textContent = r.warning ? r.warning : r.test ? "Test sent to " + r.to + ". Its button opens the client's real form, so you can check it." :
        mode === "copy" ? "Saved. Copy the link below and send it to the client." :
        "Sent to " + r.to + (r.threaded ? ", in the same email thread as their enquiry." : ".");
      if (!r.warning) status.textContent += gone;
      if (mode === "copy") copyLink();
      preview();
    }).withFailureHandler(function (e) {
      busy = false;
      buttons();
      status.className = "err";
      status.textContent = "Not done: " + String(e && e.message || e);
    }).linkSend(ref, state, mode, !!replace);
  }
  /** After a save, this page edits that one lead, and its header says whose. */
  function saved(r, name) {
    ref = r;
    name = name || state.name;
    eyebrow.textContent = "Brief link for a saved lead";
    title.textContent = name;
    savedLine.textContent = "Saved as " + name + ". Changes here now update " + name + "\u2019s lead. For a different person, open New lead.";
    savedLine.hidden = false;
  }

  var eyebrow = el("p", { class: "muted", text: D.ref ? "Brief link for an enquiry" + (D.received ? ", received " + D.received : "") : "Brief link for a new lead" });
  var title = el("h1", { text: D.ref ? D.form.name || "Enquiry" : "Send a brief link" });
  var savedLine = el("p", { class: "ok", id: "saved", hidden: "" });
  var head = el("div", {}, [
    eyebrow, title,
    el("p", { class: "muted", text: "Fill in what you know. It's filled in on the client's form, where they can check and change it." }),
    savedLine,
  ]);
  if (D.status) head.appendChild(el("p", { class: "muted", id: "state", text: "Status: " + D.status + (D.instant ? " \u00B7 Instant reply: " + D.instant : "") }));
  var threadLine = el("p", { class: "muted", id: "thread", text: D.threadSubject
    ? "Sends as a reply in the thread \u201C" + D.threadSubject + "\u201D."
    : "No email thread yet, so this starts one. Their quote will reply in it." });
  head.appendChild(threadLine);
  var links = el("p", { class: "links" }, [el("a", { href: D.newUrl, target: "_top", text: "New lead" })].concat(D.quoteUrl ? [el("a", { href: D.quoteUrl, text: "Quote this enquiry" })] : []));
  head.appendChild(links);

  var client = el("div", { class: "grid" }, [
    input("name", "Name", "text", "", true, { maxlength: "100", autocomplete: "off" }),
    input("email", "Email", "email", "Their link and, later, their quote go here.", false, { maxlength: "120", autocomplete: "off" }),
    input("phone", "WhatsApp number", "tel", "", false, { maxlength: "30", autocomplete: "off" }),
  ]);
  var event = el("div", { class: "grid" }, [
    select("event", "Event", D.events, ""),
    input("date", "Date", "date", D.typedDate ? "Their enquiry said \u201C" + D.typedDate + "\u201D." : "", false, { min: D.today }),
    otherRow,
    input("startTime", "Coverage starts at", "time", "", false, {}),
    select("hours", "Hours of coverage", D.hours, "Used on their form only when the event offers it."),
    input("venue", "Venue name and area", "text", "", true, { maxlength: "200" }),
    input("mapsUrl", "Google Maps link", "url", "", true, { maxlength: "500", placeholder: "https://maps.app.goo.gl/\u2026" }),
    input("city", "City", "text", "", false, { maxlength: "80" }),
    select("budget", "Budget", D.budgets, D.typedBudget ? "Their enquiry said \u201C" + D.typedBudget + "\u201D." : ""),
  ]);
  var notes = el("div", { class: "grid" }, [
    input("notes", "Their notes", "textarea", "Shows on their form under \u201CAnything else\u201D, so they can add to it.", true, { rows: "3", maxlength: "2000" }),
  ]);
  var note = el("div", { class: "grid" }, [
    input("note", "A personal line above the standard text (optional)", "textarea", "", true, { rows: "3", maxlength: "1500" }),
  ]);

  [head,
    el("h2", { text: "The client" }), client,
    el("h2", { text: "The event" }), event,
    el("h2", { text: "What they told you" }), notes,
    el("h2", { text: "Your email" }), note,
    errBox,
    el("div", { class: "actions" }, [testBtn, sendBtn, copyBtn]), status, linkBox,
    el("h2", { text: "Email preview" }), meta, frame,
  ].forEach(function (n) { app.appendChild(n); });
  schedule();
}

/* ---------- daily digest ---------- */

/** Run once from the editor to install the 9:00 IST daily trigger. */
function setupTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "dailyFollowUpDigest") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("dailyFollowUpDigest")
    .timeBased()
    .everyDays(1)
    .atHour(9)
    .inTimezone(TZ)
    .create();
}

function dailyFollowUpDigest() {
  const now = new Date();
  const sections = [];
  const sheet = _openSheet();
  const last = sheet.getLastRow();
  if (last >= 2) {
    const idx = _headerIndex(sheet);
    const data = sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
    const due = [];
    data.forEach(function (r) {
      const type = String(r[idx["Type"]] || "");
      if (type && type !== "enquiry") return;
      const status = String(r[idx["Status"]] || "");
      const fu = r[idx["Follow-up date"]];
      const isNew = status === "New";
      const isDue = fu instanceof Date && fu.getTime() <= now.getTime() && status !== "Booked" && status !== "Closed" && status !== "Lost";
      if (isNew || isDue) due.push(r);
    });
    if (due.length) {
      sections.push("Leads that are New or past their follow-up date:\n\n" + due.map(function (r) {
        const ts = r[idx["Timestamp"]];
        const when = ts instanceof Date ? Utilities.formatDate(ts, TZ, "d MMM") : "";
        const phone = r[idx["Phone"]];
        const wa = phone ? DOT + _waLink(phone, "Hi " + String(r[idx["Name"]] || "").split(" ")[0] + ", this is Ganesh Partheeban, following up on your enquiry.") : "";
        return "- " + (r[idx["Name"]] || "?") + DOT + (r[idx["EventType"]] || "") + DOT +
          (r[idx["Date"]] || "no date") + DOT + (r[idx["City/Location"]] || "") +
          DOT + r[idx["Status"]] + DOT + "received " + when + DOT + (r[idx["Email"]] || "") + wa;
      }).join("\n") + "\n\nUpdate the Status column (Contacted, Quoted, Booked, Closed, Lost) to take a lead off this list.");
    }
  }
  try {
    const bs = _openBriefSheet();
    const bl = bs.getLastRow();
    if (bl >= 2) {
      const bi = _headerIndex(bs);
      const waiting = bs.getRange(2, 1, bl - 1, bs.getLastColumn()).getValues().filter(function (r) {
        const st = String(r[bi["Status"]] || "");
        return st === "New" || st === "No link";
      });
      if (waiting.length) {
        sections.push("Briefs waiting for a quote:\n\n" + waiting.map(function (r) {
          const nolink = String(r[bi["Status"]] || "") === "No link" ? " (came without a link: check it's genuine)" : "";
          return "- " + r[bi["Ref"]] + nolink + "\n  " + _quoteLink("brief", String(r[bi["Ref"]]));
        }).join("\n"));
      }
    }
  } catch (err) { console.error("digest briefs failed: " + err); }
  if (!sections.length) return;
  sections.push("Send a brief link to a new lead (from WhatsApp or a call): " + _linkToolLink(""));
  MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), "Follow-up digest" + DOT + "leads and briefs waiting", sections.join("\n\n"));
}

function _json(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
