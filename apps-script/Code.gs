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
 *   PRICES           optional JSON overriding PRICE_DEFAULTS. The site also says "twice the usual
 *                    price" for next-day bookings (terms, contact and brief pages), so a change
 *                    to nextDay needs the site's wording changed too.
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
  nextDayAdvancePct: 50, // the advance for a next-day booking
  validDays: 7,        // a quote lapses after this many days, or on the day before the event when that's sooner
  nextDay: 2,          // asked for the day before the event: this many times the usual price
};

/** Booking windows, all in India time. */
const MIN_NOTICE_HOURS = 16;     // the least notice for a booking: from their message to the start
const SHORT_NOTICE_DAYS = 7;     // closer than this, a quote must be confirmed by the day before
const FOLLOW_UP_DAYS_BEFORE = 2; // a quote's one reminder goes out this many days before it lapses (never on a Sunday)
const REMINDER_HOUR = 11;        // ...at about 11:00, two hours after the owner's 9:00 digest lists it
// Not "the full amount you pay": a quote can list travel and stay at actual cost, outside the total.
const TAX_LINE = "Nothing is added for tax: no GST is charged or included. I'm not registered under GST, so I can't issue GST tax invoices, but you'll get a receipt for every payment.";
const SCRIPT_VERSION = "2026-12-12.6";
const NEXT_DAY_LABEL = "Next-day booking";

const HEADERS = [
  "Timestamp", "Type", "Status", "Name", "Email", "Phone",
  "EventType", "Date", "City/Location", "Budget", "Message",
  "FoundVia", "Source page", "Landing page",
  "UTM source", "UTM medium", "UTM campaign", "Locale",
  "IP location", "User agent", "Follow-up date", "Notes",
  "Ref", "Instant reply", "Thread ID", "Thread subject", "Brief",
  "Quote sent", "Quote total", "Quote",
  "Venue", "Maps link", "Start time", "Hours", "Link key", "Checked",
  "Valid until", "Follow-up on", "Follow-up sent", "Quote message", "Date set",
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
  return _json({ ok: true, service: "Moments enquiry intake", v: SCRIPT_VERSION,
    digest: _triggerOn("dailyFollowUpDigest"), reminders: _triggerOn("sendQuoteReminders"), time: new Date().toISOString() });
}

/** Whether a daily trigger for `handler` is installed (see setupTriggers); null when that can't be read. */
function _triggerOn(handler) {
  try {
    return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === handler; });
  } catch (err) {
    return null;
  }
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
    // When they first asked for each date (the enquiry's, and their briefs'): the brief page counts
    // the 16-hour minimum, and whether it's a next-day booking, from then.
    asks: _asksFor(f),
    threaded: !!_cell(f, "Thread ID", 200),
    name: _plainText(_cell(f, "Name", 100)),
    email: _cell(f, "Email", 120),
    phone: /^[+\d\s().\-]{6,20}$/.test(phone) ? phone : "",
    eventType: checked || _knownEvent(et) ? et : "",
    date: _safeDateText(_cell(f, "Date", 60)),
    startTime: _cell(f, "Start time", 5),
    hours: _hoursOption(_cell(f, "Hours", 20)),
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

/**
 * Text that means a date but can't be read as one ("14-15 Dec 2026", "13 Dec 2026 evening", a weekday
 * that doesn't fit); "" for no date at all ("Not fixed yet", "may be next year", "in 2 days"). A month
 * word next to a number, a numeric date ("13/12") or a day like "26th" counts as a date.
 */
function _datedText(t) {
  t = String(t || "").replace(/\s+/g, " ").trim();
  if (!t || _parseLooseDate(t)) return "";
  const low = t.toLowerCase();
  const m = "(" + MONTH_WORDS.join("|") + ")";
  const dated = new RegExp("\\b\\d{1,4}(st|nd|rd|th)?[ ,.\\/-]*(of )?" + m + "\\b").test(low) ||
    new RegExp("\\b" + m + "\\.?[ ,.\\/-]*\\d{1,4}\\b").test(low) ||
    /\b\d{1,4}[\/.\-]\d{1,2}([\/.\-]\d{1,4})?\b/.test(low) || /\b\d{1,2}(st|nd|rd|th)\b/.test(low);
  return dated ? t.slice(0, 60) : "";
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
  const t = Gmail.Users.Threads.get("me", threadId, { format: "metadata", metadataHeaders: ["Message-ID", "Subject", "To"] });
  const msgs = (t && t.messages) || [];
  if (!msgs.length) throw new Error("empty thread");
  const header = function (m, name) {
    const hs = (m.payload && m.payload.headers) || [];
    for (let i = 0; i < hs.length; i++) if (String(hs[i].name).toLowerCase() === name.toLowerCase()) return String(hs[i].value);
    return "";
  };
  const ids = msgs.map(function (m) { return header(m, "Message-ID"); }).filter(function (x) { return x; });
  const end = msgs[msgs.length - 1];
  return { subject: header(msgs[0], "Subject"), last: ids[ids.length - 1] || "", refs: ids.slice(-10).join(" "),
    lastId: String(end.id || ""), lastTo: header(end, "To"), lastLabels: end.labelIds || [] };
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
  const iso = type === "enquiry" ? _parseLooseDate(p.date) : "";
  const win = _dateWindow(iso, when);
  const flag = WINDOW_FLAGS[win] || "";
  const subject = label + (flag ? DOT + flag : "") + DOT + (p.name || "anon") + (p.eventType ? DOT + p.eventType : "");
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
    "Date: " + (iso ? _dayText(iso) : p.date || "-"),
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
      "Instant reply" + (win === "today" ? " (same-day, so without the shoot-details link)" : " with the shoot-details link") + ": " + (r || "-"),
      /^sent/.test(r) && win === "today" ? "It said same-day bookings aren't possible, and asked them to reply if the date is wrong."
        : /^sent/.test(r) ? "Their brief will come to you as \"Shoot brief\" with a quote link."
        : r === "no valid email" ? "They gave no email, so they don't have the brief link yet. Ask for it (WhatsApp link below), then send the link from the page below."
        : "The instant reply didn't go out, so they don't have the brief link yet. Send it from the page below.",
      "Add details (venue, timings) and send the brief link yourself: " + _linkToolLink(ref),
      "To quote now, without waiting for the brief: " + _quoteLink("enquiry", ref),
      ""
    );
    const soon = _windowNote(win, iso, when);
    if (soon) lines.unshift(soon, "");
  }
  if (p._sheetError) lines.unshift("NOT SAVED TO THE SHEET: " + p._sheetError + "  (check SHEET_ID in Script properties)", "");
  if (wa) lines.push("", "WhatsApp the client (prefilled): " + wa);
  const opts = {};
  if (p.email && type === "enquiry") opts.replyTo = p.email;
  MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), subject, lines.join("\n"), opts);
}

/**
 * Instant reply to an enquiry. Returns the thread it started. The wording follows their date: the
 * usual reply with the brief link; a priority one when the date is under a week away; "call me now"
 * for tomorrow; and for today a kind no, as same-day bookings aren't offered.
 */
function _autoReply(p, ref) {
  const email = String(p.email || "").trim();
  const first = _firstName(p.name);
  const ev = _enquiryEvent(p.eventType);
  // Their date only when it reads as one: anyone can type someone else's email into a public form.
  const iso = _parseLooseDate(p.date);
  const win = _dateWindow(iso);
  const date = win === "past" ? "" : iso ? _niceDate(iso) : _safeDateText(p.date);
  const when = win === "today" ? "today" : win === "next-day" ? "tomorrow, " + date : date ? "on " + date : "";
  const about = ev ? "your " + ev + (when ? " " + when : "") : "";
  const subject = "Your " + (ev ? ev + " " : "") + "enquiry" + DOT + BRAND;
  const link = _briefLink(ref);
  const wa = "https://wa.me/" + OWNER_WHATSAPP + "?text=" + encodeURIComponent("Hi Ganesh Partheeban, I just sent an enquiry through your site.");
  const a = 'style="color:#1c1b19"';
  const tel = "<a " + a + ' href="tel:+' + OWNER_WHATSAPP + '">' + OWNER_PHONE + "</a>";
  const button = function (href, label) {
    return '<p style="margin:24px 0"><a href="' + href + '" style="display:inline-block;background:#1c1b19;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600">' + label + "</a></p>";
  };
  const talkHtml = "<p>If you'd rather talk, call me on " + tel + " or message me on <a " + a + ' href="' + wa + '">WhatsApp</a>.</p>';
  const talkText = "If you'd rather talk, call or WhatsApp me on " + OWNER_PHONE + ".";
  const thanks = "Thank you for your enquiry" + (about ? " about " + about : "") + ".";
  const quick = thanks + " This is an automatic reply, so you have the next step straight away.";
  const day = "the venue, timings, hours and what matters most to you";
  let html = "<p>Hi " + _esc(first) + ",</p>";
  let text = ["Hi " + first + ",", ""];
  if (win === "today") {
    const p1 = thanks + " This is an automatic reply.";
    const p2 = (about ? "" : "Your date is today, and ") + "I'm sorry, I can't take same-day bookings: every shoot needs a little planning to do it well. If the date isn't right, just reply to this email with the correct one, and I'll get back to you " + REPLY_PROMISE + ".";
    html += "<p>" + _esc(p1) + "</p><p>" + _esc(p2) + "</p>" + talkHtml;
    text = text.concat([p1, "", p2, "", talkText]);
  } else if (win === "next-day") {
    const lead = about ? "As it's tomorrow" : "As your date is tomorrow";
    const p3 = "I can take a next-day booking when the coverage starts at least " + MIN_NOTICE_HOURS + " hours after you got in touch" +
      (_prices().nextDay > 1 ? ", and it's charged at " + _timesText() + " the usual price, since I rearrange my schedule to be there. The advance for a next-day booking is " + _prices().nextDayAdvancePct + "%." : ".");
    html += "<p>" + _esc(quick) + "</p>" +
      "<p>" + lead + ", the quickest way is to call or WhatsApp me now on " + tel + ", so we can settle the details today.</p>" +
      button(wa, "WhatsApp me now") + "<p>" + _esc(p3) + "</p>" +
      "<p>If I miss your call, <a " + a + ' href="' + link + '">fill in your shoot details</a> (' + day + ") and I'll reply as soon as I can.</p>";
    text = text.concat([quick, "", lead + ", the quickest way is to call or WhatsApp me now on " + OWNER_PHONE + ", so we can settle the details today.", "",
      p3, "", "If I miss your call, fill in your shoot details (" + day + ") here, and I'll reply as soon as I can:", link]);
  } else if (win === "short") {
    const p2 = "As your date is only " + _daysAway(iso) + " days away, I'll make it a priority: fill in a few details about the day (" + day + ") and I'll send your quote " + REPLY_PROMISE + ". I've filled in what you've already told me, so it takes about three minutes.";
    const p3 = "To hold the date, the quote will need confirming by " + _dayText(_addDays(iso, -1)) + ", the day before.";
    html += "<p>" + _esc(quick) + "</p><p>" + _esc(p2) + "</p>" + button(link, "Fill in your shoot details") + "<p>" + _esc(p3) + "</p>" + talkHtml;
    text = text.concat([quick, "", p2.replace(/\.$/, ":"), link, "", p3, "", talkText]);
  } else {
    const p1 = quick + " I read every enquiry myself and will write to you personally " + REPLY_PROMISE + ".";
    const p2 = "To plan the coverage and quote exactly what you need, I'd love a few details about the day: " + day + ". I've filled in what you've already told me, so it takes about three minutes.";
    html += "<p>" + _esc(p1) + "</p><p>" + _esc(p2) + "</p>" + button(link, "Fill in your shoot details") + talkHtml;
    text = text.concat([p1, "", p2.replace(/\.$/, ":"), link, "", talkText]);
  }
  const sent = _send({ to: email, subject: subject, html: _mailHtml(html + _signature()), text: text.join("\n") + "\n" + _signatureText() });
  return { threadId: sent.threadId, subject: subject };
}

/* ---------- dates, hours and booking windows ---------- */

const WINDOW_FLAGS = { "past": "DATE PASSED", "today": "SAME-DAY", "next-day": "NEXT-DAY", "short": "SHORT NOTICE" };

/** Whole days from today (India time, or the day of `now`) to `iso`, a yyyy-MM-dd date; NaN when it isn't one. */
function _daysAway(iso, now) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) return NaN;
  const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(Utilities.formatDate(now || new Date(), TZ, "yyyy-MM-dd"));
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(+t[1], +t[2] - 1, +t[3])) / 86400000);
}

/** How close a date is: "past", "today", "next-day", "short" (2 to 6 days away), "normal", or "" for no date. */
function _dateWindow(iso, now) {
  const d = _daysAway(iso, now);
  if (!isFinite(d)) return "";
  return d < 0 ? "past" : d === 0 ? "today" : d === 1 ? "next-day" : d < SHORT_NOTICE_DAYS ? "short" : "normal";
}

/** Hours from `now` to the start (yyyy-MM-dd and HH:mm, India time); NaN when either is missing. */
function _hoursToStart(iso, time, now) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  const t = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(time || ""));
  if (!m || !t) return NaN;
  const start = Date.UTC(+m[1], +m[2] - 1, +m[3], +t[1], +t[2]) - 330 * 60000;
  return (start - (now || new Date()).getTime()) / 3600000;
}

/**
 * When the client asked for an enquiry's date: its Timestamp, or later, when the date was given or
 * changed afterwards on the brief link page ("Date set"). null when there's no Timestamp.
 */
function _askedAt(found) {
  const ts = _get(found, "Timestamp");
  let t = ts instanceof Date ? ts : null;
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(_cell(found, "Date set", 20));
  if (m) {
    const set = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - 330 * 60000);
    if (!t || set.getTime() > t.getTime()) t = set;
  }
  return t;
}

/**
 * When they first asked for a brief's date (yyyy-MM-dd `iso`): the earliest of the brief's own time
 * (`fallback`), the enquiry's time when the enquiry named that date, and an earlier brief of the
 * same enquiry for that date (the row `skipRow` aside).
 */
function _briefAsked(enq, iso, fallback, skipRow) {
  if (!enq || !iso) return fallback;
  let best = fallback instanceof Date ? fallback : null;
  const earlier = function (t) { if (t instanceof Date && (!best || t.getTime() < best.getTime())) best = t; };
  if (_parseLooseDate(_cell(enq, "Date", 60)) === iso) earlier(_askedAt(enq));
  try { earlier(_briefsAsking(String(_get(enq, "Ref")), skipRow || 0)[iso]); } catch (err) { console.error("brief dates lookup failed: " + err); }
  return best || fallback;
}

/** The briefs of the enquiry `enqRef` (the row `skipRow` aside): { yyyy-MM-dd date: its earliest Timestamp }. */
function _briefsAsking(enqRef, skipRow) {
  const out = {};
  const sheet = _openBriefSheet();
  const idx = _headerIndex(sheet);
  const last = sheet.getLastRow();
  if (!enqRef || last < 2 || idx["Enquiry ref"] === undefined || idx["Date"] === undefined || idx["Timestamp"] === undefined) return out;
  sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues().forEach(function (r, i) {
    if (i + 2 === skipRow || String(r[idx["Enquiry ref"]]) !== enqRef) return;
    const v = r[idx["Date"]];
    const iso = v instanceof Date ? Utilities.formatDate(v, TZ, "yyyy-MM-dd") : _parseLooseDate(String(v));
    const t = r[idx["Timestamp"]];
    if (iso && t instanceof Date && (!out[iso] || t.getTime() < out[iso].getTime())) out[iso] = t;
  });
  return out;
}

/** Each date the lead `enq` has asked for (its own, and its briefs'), with when it first did: [{ date, at }]. */
function _asksFor(enq) {
  const out = {};
  const put = function (iso, t) { if (iso && t instanceof Date && (!out[iso] || t.getTime() < out[iso].getTime())) out[iso] = t; };
  put(_parseLooseDate(_cell(enq, "Date", 60)), _askedAt(enq));
  try {
    const briefs = _briefsAsking(String(_get(enq, "Ref")), 0);
    Object.keys(briefs).forEach(function (iso) { put(iso, briefs[iso]); });
  } catch (err) { console.error("brief dates lookup failed: " + err); }
  return Object.keys(out).sort().slice(-12).map(function (iso) { return { date: iso, at: out[iso].toISOString() }; });
}

/** A yyyy-MM-dd date plus `n` days. */
function _addDays(iso, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) + n * 86400000).toISOString().slice(0, 10);
}

/** "Sat 19 Dec 2026" for a yyyy-MM-dd date; anything else unchanged. */
function _dayText(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] + " " + _niceDate(iso);
}

/** Hours on a form ("4", 4, "Full day", an older "2") as hours of coverage, never below the base; 0 when unknown. */
function _hoursNum(v) {
  const P = _prices();
  const t = String(v === undefined || v === null ? "" : v).trim();
  if (!t) return 0;
  if (/full/i.test(t)) return P.fullDayHours;
  const n = parseFloat(t);
  return isFinite(n) && n > 0 ? Math.max(P.baseHours, Math.round(n)) : 0;
}

/** How hours read to a client: "Up to 3 hours (included)", "5 hours (3 included + 2 extra)". */
function _hoursText(v) {
  const n = _hoursNum(v);
  if (!n) return String(v === undefined || v === null ? "" : v).trim();
  const P = _prices();
  if (n <= P.baseHours) return "Up to " + P.baseHours + " hours (included)";
  return n + " hours" + (n >= P.fullDayHours ? ", a full day" : "") + " (" + P.baseHours + " included + " + (n - P.baseHours) + " extra)";
}

/** "2 extra hours, beyond the 3 included": the quote line for extra hours. */
function _extraLabel(n) {
  return n + " extra hour" + (n > 1 ? "s" : "") + ", beyond the " + _prices().baseHours + " included";
}

/** "twice", for the next-day price in a sentence. */
function _timesText() {
  const n = _prices().nextDay;
  return n === 2 ? "twice" : n + " times";
}
function _nextDayNote() {
  const t = _timesText();
  return t.charAt(0).toUpperCase() + t.slice(1) + " the usual price, for a booking made the day before";
}

/** The owner's heads-up about an enquiry's date: "" unless it's close (or wrong). */
function _windowNote(win, iso, asked) {
  if (win === "past") return "DATE PASSED: their date, " + _dayText(iso) + ", has already gone (probably a typo). The instant reply left it out.";
  if (win === "today") return "SAME-DAY: their date is today. Same-day bookings aren't offered.";
  if (win === "next-day") {
    const earliest = asked.getTime() + MIN_NOTICE_HOURS * 3600000;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    const dayStart = Date.UTC(+m[1], +m[2] - 1, +m[3]) - 330 * 60000;
    const start = earliest <= dayStart ? "Any start time tomorrow is at least " + MIN_NOTICE_HOURS + " hours away"
      : "Take it only if the coverage starts at " + Utilities.formatDate(new Date(earliest), TZ, "h:mm a") + " or later (" + MIN_NOTICE_HOURS + " hours after they asked)";
    return "NEXT-DAY: their date is tomorrow, " + _dayText(iso) + ". Call them now. " + start + "." +
      (_prices().nextDay > 1 ? " It's " + _timesText() + " the usual price; the quote page adds that line." : "");
  }
  if (win === "short") return "SHORT NOTICE: their date is " + _dayText(iso) + ", " + _daysAway(iso, asked) + " days away. Quote within 12 hours; the quote will be valid until " + _dayText(_addDays(iso, -1)) + ", the day before.";
  return "";
}

/**
 * The owner's heads-up about a brief's date and start time: { tag, line }, both empty unless it's
 * close. `asked`: when they first asked for this date (their enquiry's time, when it named it).
 */
function _briefFlag(p, now, asked) {
  asked = asked instanceof Date ? asked : now;
  const iso = _parseLooseDate(String(p.date || ""));
  const win = _dateWindow(iso, now);
  const lead = _hoursToStart(iso, String(p.startTime || "").trim(), asked);
  const earlier = asked.getTime() < now.getTime() - 60000;
  if (win === "past") return { tag: "DATE PASSED", line: "DATE PASSED: " + _dayText(iso) + " has already gone. Check the date with them." };
  if (win === "today") return { tag: "SAME-DAY", line: "SAME-DAY: the date is today. Same-day bookings aren't offered, so call them if you want to make an exception." };
  if (isFinite(lead) && lead < MIN_NOTICE_HOURS) return { tag: "UNDER " + MIN_NOTICE_HOURS + " HOURS",
    line: "UNDER " + MIN_NOTICE_HOURS + " HOURS: the coverage starts about " + Math.max(0, Math.floor(lead)) + " hours after they " + (earlier ? "first asked" : "sent this") + ", inside your " + MIN_NOTICE_HOURS + "-hour minimum. Call them before you quote." };
  if (win === "next-day") {
    // A next-day booking (and its price) only when they first asked the day before.
    const dayBefore = _dateWindow(iso, asked) === "next-day";
    if (!dayBefore) return { tag: "TOMORROW", line: "TOMORROW: the event is tomorrow, so call them now. They first asked on " +
      _dayText(Utilities.formatDate(asked, TZ, "yyyy-MM-dd")) + ", so it isn't a next-day booking: the usual price. The quote is valid until the end of today." };
    return { tag: "NEXT-DAY", line: "NEXT-DAY: it's tomorrow, so call them now. " +
      (_prices().nextDay > 1 ? "The quote page adds the next-day line (" + _timesText() + " the usual price), and the" : "The") + " quote is valid until the end of today." };
  }
  if (win === "short") return { tag: "SHORT NOTICE", line: "SHORT NOTICE: " + _dayText(iso) + " is " + _daysAway(iso, now) + " days away. Quote within 12 hours; the quote will be valid until " + _dayText(_addDays(iso, -1)) + ", the day before." };
  return { tag: "", line: "" };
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
    "Enquiry ref", "Thread ID", "Thread subject", "Quote total", "Quote", "Valid until", "Follow-up on", "Follow-up sent", "Quote message"]);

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
      // New answers make the quotes sent so far out of date: their reminders wait for the next quote.
      if (_cell(enq, "Follow-up on", 40) && !_cell(enq, "Follow-up sent", 80)) _setText(enq, "Follow-up on", "");
      _dropBriefFollowUps(enqRef, 0, false);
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
      const flag = _briefFlag(p, now, _briefAsked(enq, _parseLooseDate(String(p.date || "")), now));
      if (flag.line) lines.unshift(flag.line, "");
      if (!linked) lines.unshift("This brief came without the client's own link: from an old copy of the page, a link you've since replaced, or someone typing another person's details. Check it's genuine before you reply or quote.", "");
      if (wa) lines.push("", "WhatsApp the client: " + wa);
      MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), "Shoot brief" + (linked ? "" : " (no link)") + (flag.tag ? DOT + flag.tag : "") + DOT + ref,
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
    if (v) out.push([f[2], f[1] === "date" ? (/^\d{4}-\d{2}-\d{2}$/.test(v) ? _dayText(v) : _niceDate(v)) : f[1] === "hours" ? _hoursText(v) : v]);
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
    // A date the owner retyped by hand ("13/12/2026") still counts.
    const iso = _parseLooseDate(String(p.date));
    const enqRef = String(_get(f, "Enquiry ref"));
    let enq = null;
    if (enqRef && iso) { try { enq = _findRow(_openSheet(), "Ref", enqRef); } catch (err) { console.error("enquiry lookup failed: " + err); } }
    const ts = _get(f, "Timestamp");
    return { kind: kind, ref: ref, found: f, p: p, name: String(p.name), email: String(p.email).trim(), phone: String(p.phone),
      date: String(p.date), iso: iso,
      startTime: _cell(f, "Start time", 5), asked: _briefAsked(enq, iso, ts instanceof Date ? ts : null, f.rowNo), shoot: "your " + _shootName(p) + (p.date ? " on " + _niceDate(p.date) : ""),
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
      ["Event", et], ["Date", iso ? _dayText(iso) : nice], ["Coverage starts", _cell(f, "Start time", 5)], ["Hours", _hoursText(_cell(f, "Hours", 20))],
      ["Venue", _get(f, "Venue")], ["Google Maps", _get(f, "Maps link")], ["City", _typedCity(f)], ["Budget", _get(f, "Budget")],
      ["Message", _get(f, "Message")]].filter(function (kv) { return String(kv[1]).trim(); })
      .map(function (kv) { return [kv[0], String(kv[1])]; });
    return { kind: kind, ref: ref, found: f, p: { hours: _cell(f, "Hours", 20) }, name: String(_get(f, "Name")), email: String(_get(f, "Email")).trim(),
      phone: String(_get(f, "Phone")), date: date, iso: iso, startTime: _cell(f, "Start time", 5), asked: _askedAt(f), shoot: "your " + (ev || "shoot") + (when ? " on " + when : ""),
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
  const hours = _hoursNum(c.p.hours);
  const addons = String(c.p.addons || "").split(", ").map(function (s) { return s.trim(); }).filter(String);
  let extra = Math.max(0, hours - P.baseHours);
  if (!extra && addons.some(function (a) { return /extra hours/i.test(a); })) extra = 1;
  if (extra) lines.push({ label: _extraLabel(extra), amount: extra * P.extraHour, note: "" });
  addons.forEach(function (a) {
    if (/extra hours/i.test(a)) return;
    if (/second photographer/i.test(a)) lines.push({ label: "Second photographer", amount: P.second, note: "" });
    else if (/group|stage photos|band or cast/i.test(a)) lines.push({ label: a, amount: P.groups, note: "" });
    else if (/directed/i.test(a)) lines.push({ label: a, amount: P.directed, note: "" });
    else if (/outstation/i.test(a)) lines.push({ label: "Outstation travel and stay", amount: 0, note: "At actual cost" });
    else if (/something else/i.test(a)) lines.push({ label: String(c.p.addonOther || "Add-on").slice(0, 120), amount: 0, note: "" });
    else lines.push({ label: a.slice(0, 120), amount: 0, note: "" });
  });
  // Asked for the day before the event: a next-day booking, at twice the usual price, with a bigger advance.
  let advancePct = P.advancePct;
  if (P.nextDay > 1 && c.asked instanceof Date && _dateWindow(c.iso, c.asked) === "next-day") {
    const usual = lines.reduce(function (s, l) { return s + Math.max(0, l.amount); }, 0);
    lines.push({ label: NEXT_DAY_LABEL, amount: Math.round(usual * (P.nextDay - 1)), note: _nextDayNote() });
    advancePct = P.nextDayAdvancePct;
  }
  return { lines: lines, advancePct: advancePct, validDays: P.validDays, note: "",
    floor: ex ? ex.floor : P.floor, exception: !!ex, prices: P };
}

function _int(v, lo, hi, dflt) {
  const n = Math.round(Number(String(v === undefined || v === null ? "" : v).replace(/[^\d.\-]/g, "")));
  if (!isFinite(n) || v === undefined || v === null || String(v).trim() === "") return dflt;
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
  // Valid for `days`, but only until the day before the event (or today, when the event is tomorrow).
  const today = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
  let until = _addDays(today, days);
  let capped = false;
  if (c.iso) {
    const eve = _addDays(c.iso, -1);
    if (eve < until) { until = eve > today ? eve : today; capped = true; }
  }
  const warnings = [];
  const win = _dateWindow(c.iso);
  if (win === "past") warnings.push("The event date, " + _dayText(c.iso) + ", has passed. Check the date with them before you send.");
  else if (win === "today") warnings.push("The event is today.");
  // A date only a person can read ("14-15 Dec 2026") can't cut the quote off or time its reminder.
  const dateText = c.iso ? "" : _datedText(c.date);
  if (dateText) warnings.push("The event date (\"" + dateText + "\") can't be read as one date, so this quote isn't cut off at the day before the event, and it gets no automatic reminder. Set the days it's valid for so it ends before the event.");
  const lead = c.asked instanceof Date ? _hoursToStart(c.iso, c.startTime, c.asked) : NaN;
  if (isFinite(lead) && lead < MIN_NOTICE_HOURS) warnings.push("They asked " + Math.max(0, Math.floor(lead)) + " hours before the start, inside your " + MIN_NOTICE_HOURS + "-hour minimum.");
  // The next-day line is the usual price again (times one less than the multiplier): it has to match the other lines.
  const P = d.prices;
  const nd = lines.filter(function (l) { return l.label === NEXT_DAY_LABEL; });
  const due = c.asked instanceof Date && _dateWindow(c.iso, c.asked) === "next-day";
  if (nd.length > 1) warnings.push("There are " + nd.length + " \"" + NEXT_DAY_LABEL + "\" lines: keep one.");
  else if (nd.length === 1 && P.nextDay > 1 && !due) {
    warnings.push("There's a \"" + NEXT_DAY_LABEL + "\" line, but this isn't a next-day booking: " +
      (c.iso && c.asked instanceof Date ? "they first asked for " + _dayText(c.iso) + " on " + _dayText(Utilities.formatDate(c.asked, TZ, "yyyy-MM-dd")) + "." :
        c.iso ? "there's no record of when they asked." : "the event date can't be read.") + " Remove it unless you mean to charge it.");
  } else if (nd.length === 1 && P.nextDay > 1) {
    const rest = lines.reduce(function (s, l) { return l.label === NEXT_DAY_LABEL ? s : s + Math.max(0, l.amount); }, 0);
    const want = Math.round(rest * (P.nextDay - 1));
    if (nd[0].amount !== want) warnings.push("The \"" + NEXT_DAY_LABEL + "\" line is " + _inr(nd[0].amount) + ", but at " + _timesText() + " the usual price it would be " + _inr(want) + " (the other lines come to " + _inr(rest) + ").");
  } else if (!nd.length && P.nextDay > 1 && win === "next-day") {
    warnings.push("The event is tomorrow and there's no \"" + NEXT_DAY_LABEL + "\" line." +
      (c.asked instanceof Date ? " They asked on " + _dayText(Utilities.formatDate(c.asked, TZ, "yyyy-MM-dd")) + "." : "") +
      " If they first asked for this date today, add it with + Next-day; if they asked earlier, it isn't needed.");
  }
  // Booked anywhere in the lead (this row, its enquiry, another brief of it): a revised quote, not a new offer.
  const booked = _leadBooked(c);
  if (booked) warnings.push("This lead is marked Booked: the email says the date is already confirmed, with no new advance or deadline, and sending keeps it Booked, with no reminder.");
  return { lines: lines, total: total, advancePct: pct, advance: advance, balance: total - advance, validDays: days,
    validUntil: until, validCapped: capped, today: today, note: String(q.note || "").trim().slice(0, 1500), errors: errors,
    warnings: warnings, floor: d.floor, dateUnreadable: !!dateText, booked: booked };
}

/** When a quote lapses, in words: "Sat 19 Dec 2026", "Tue 15 Dec 2026, the day before your event", "the end of today". */
function _validText(b, yours) {
  if (b.validUntil === b.today) return "the end of today";
  return _dayText(b.validUntil) + (b.validCapped ? ", the day before " + (yours ? "your" : "the") + " event" : "");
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
  const until = _validText(b, true);
  const pay = String(_cfg("PAYMENT_DETAILS") || "").trim();
  const td = 'style="padding:10px 0;border-bottom:1px solid #e6e2da;vertical-align:top"';
  const tdr = 'style="padding:10px 0 10px 16px;border-bottom:1px solid #e6e2da;text-align:right;white-space:nowrap;vertical-align:top"';
  const rows = b.lines.map(function (l) {
    return "<tr><td " + td + ">" + _esc(l.label) + (l.amount && l.note ? '<br><span style="color:#6b6760;font-size:14px">' + _esc(l.note) + "</span>" : "") +
      "</td><td " + tdr + ">" + _esc(_amountText(l)) + "</td></tr>";
  }).join("");
  const booking = b.booked
    ? "Your date is already confirmed. This revised quote replaces the earlier one: the advance you've paid counts towards the new total, and the balance is due on the event day."
    : (b.advancePct
      ? "To confirm your date, the advance is " + b.advancePct + "% (" + _inr(b.advance) + "). The balance of " + _inr(b.balance) + " is due on the event day."
      : "The full amount is due on the event day.") +
      " This quote is valid until " + until + ", and the date is held once the advance is received.";
  const next = b.booked
    ? (pay ? "Payment details: " + pay + ". " : "") + "If anything here needs changing, just reply to this email."
    : pay ? "Payment details: " + pay : "If you'd like to go ahead, just reply to this email and I'll send the payment details.";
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
    '<p style="margin:0 0 16px;color:#6b6760;font-size:14px">' + _esc(TAX_LINE) + "</p>" +
    "<p>" + _esc(booking) + "</p><p>" + _esc(next) + "</p>" +
    '<p>What\'s included, delivery and booking terms: <a style="color:#1c1b19" href="' + SITE_URL + '/terms">How I work</a>.</p>' +
    brief + _signature()
  );
  const text = ["Hi " + first + ",", ""]
    .concat(b.note ? [b.note, ""] : [])
    .concat(["Here is your quote for " + c.shoot + ".", ""])
    .concat(b.lines.map(function (l) { return "- " + l.label + ": " + _amountText(l) + (l.amount && l.note ? " (" + l.note + ")" : ""); }))
    .concat(["Total: " + _inr(b.total), TAX_LINE, "", booking, next, "",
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
  return { total: _inr(b.total), advance: _inr(b.advance), balance: _inr(b.balance), booked: b.booked,
    validUntil: _validText(b, false), errors: b.errors, warnings: b.warnings, subject: m.subject, html: m.html };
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
  // What was quoted, for its reminder: the reminder names this shoot, and stops if the date changes.
  const record = JSON.stringify({ lines: b.lines, advancePct: b.advancePct, advance: b.advance, validDays: b.validDays,
    validUntil: b.booked ? "" : b.validUntil, note: b.note, total: b.total, iso: c.iso || "", shoot: c.shoot, booked: b.booked });
  // The email is out: a sheet problem from here on is reported, never retried as a second email.
  let warning = "";
  try {
    const enq = c.kind === "enquiry" ? c.found : c.enquiryRef ? _findRow(_openSheet(), "Ref", c.enquiryRef) : null;
    // A booked lead stays Booked: a revised quote never puts it back to Quoted or sets a reminder.
    const booked = b.booked;
    _set(c.found, "Quote sent", new Date());
    _set(c.found, "Quote total", b.total);
    _set(c.found, "Quote", record);
    _set(c.found, "Status", booked ? "Booked" : "Quoted");
    if (!info && sent.threadId) {
      _setText(c.found, "Thread ID", sent.threadId);
      _setText(c.found, "Thread subject", subject);
    }
    // One reminder, in this thread, a couple of days before the quote lapses (see _sendFollowUps);
    // none for a booked lead, or when the event date can't be read.
    _setText(c.found, "Valid until", booked ? "" : b.validUntil);
    _setText(c.found, "Follow-up on", booked || b.dateUnreadable ? "" : _followUpDay(b.today, b.validUntil));
    _setText(c.found, "Follow-up sent", "");
    _setText(c.found, "Quote message", sent.id || "");
    // Keep the enquiry in step: quoted, and on the digest's list the morning after the quote lapses.
    // Only the newest quote for a lead counts: older ones lose their reminder and their validity.
    if (enq) {
      if (enq !== c.found) {
        const est = String(_get(enq, "Status"));
        if (booked) { if (est !== "Closed" && est !== "Lost") _set(enq, "Status", "Booked"); }
        else if (est !== "Booked") _set(enq, "Status", "Quoted");
        _set(enq, "Quote sent", new Date()); _set(enq, "Quote total", b.total);
        _setText(enq, "Follow-up on", "");
        _setText(enq, "Valid until", "");
      }
      if (!booked) _set(enq, "Follow-up date", new Date(_addDays(b.validUntil, 1) + "T09:00:00+05:30"));
    }
    if (c.enquiryRef) _dropBriefFollowUps(c.enquiryRef, c.kind === "brief" ? c.found.rowNo : 0, true);
  } catch (err) {
    console.error("quote bookkeeping failed: " + err);
    warning = "Sent to " + c.email + ", but the sheet wasn't fully updated (" + _errText(err) + "). Don't send it again: set its Status to Quoted yourself.";
  }
  return { ok: true, to: c.email, threaded: !!info, total: _inr(b.total), warning: warning };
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
    nextDay: d.prices.nextDay,
    nextDayLabel: NEXT_DAY_LABEL,
    advancePcts: [d.prices.advancePct, d.prices.nextDayAdvancePct],
    quick: [
      { chip: "Extra hour", label: _extraLabel(1), amount: d.prices.extraHour },
    ].concat(d.prices.nextDay > 1 ? [{ chip: "Next-day (\u00D7" + d.prices.nextDay + ")", label: NEXT_DAY_LABEL, amount: 0, note: _nextDayNote(), double: true }] : []).concat([
      { label: "Second photographer", amount: d.prices.second },
      { label: "Group & family portraits", amount: d.prices.groups },
      { label: "Directed portraits", amount: d.prices.directed },
      { label: "Outstation travel and stay", amount: 0, note: "At actual cost" },
      { label: "Discount", amount: -1000 },
    ]),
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
    ".err{color:#b42318;margin:8px 0 0}.warn{color:#8a5a00;margin:8px 0 0}.ok{color:#1f7a3d}iframe{width:100%;height:640px;border:1px solid #e0dbd1;border-radius:10px;background:#fff}",
    ".actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}#status{margin-top:12px;font-weight:600}",
  ].join("");
  const html = "<!doctype html><html><head><meta charset=\"utf-8\"><base target=\"_blank\"><style>" + css + "</style></head><body><main id=\"app\"></main><p style=\"max-width:760px;margin:0 auto;padding:0 16px 32px;color:#9a948a;font-size:12px\">Script version " + SCRIPT_VERSION + "</p>" +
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
  var ND = D.nextDayLabel;
  // The next-day line is the usual price again (times one less than the multiplier): it follows the
  // other lines until its amount is typed over.
  function nextDayAmount() {
    return Math.round(state.lines.reduce(function (s, l) { return l.label === ND ? s : s + Math.max(0, l.amount); }, 0) * (D.nextDay - 1));
  }
  state.lines.forEach(function (l) { if (l.label === ND) l.auto = l.amount === nextDayAmount(); });
  // A next-day line brings the next-day advance; removing it puts the usual one back, unless the owner typed one.
  state.pctAuto = state.advancePct === D.advancePcts[1] && state.lines.some(function (l) { return l.label === ND; });
  function setPct(v, auto) {
    state.advancePct = v;
    state.pctAuto = auto;
    var pe = document.getElementById("pct");
    if (pe) pe.value = String(v);
  }
  function syncNextDay() {
    state.lines.forEach(function (l) {
      if (l.label !== ND || !l.auto) return;
      var a = nextDayAmount();
      if (l.amount === a) return;
      l.amount = a;
      if (l.amt && document.activeElement !== l.amt) l.amt.value = String(a);
    });
  }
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
        oninput: function (e) { l.amount = Number(String(e.target.value).replace(/[^\d\-]/g, "")) || 0; l.auto = false; schedule(); } });
      l.amt = amt;
      var x = el("button", { type: "button", class: "x", "aria-label": "Remove line " + (i + 1), text: "\u00D7",
        onclick: function () {
          var gone = state.lines.splice(i, 1)[0];
          // Without a next-day line, the next-day advance it brought goes back to the usual one.
          if (gone && gone.label === ND && state.pctAuto && !state.lines.some(function (l) { return l.label === ND; })) setPct(D.advancePcts[0], false);
          renderLines(); schedule(); } });
      var note = el("input", { class: "note", placeholder: "Small print (optional), e.g. At actual cost", "aria-label": "Line " + (i + 1) + " note", value: l.note,
        oninput: function (e) { l.note = e.target.value; schedule(); } });
      linesBox.appendChild(el("div", { class: "line" }, [label, amt, x, note]));
    });
  }
  function schedule() {
    syncNextDay();
    clearTimeout(timer);
    sendBtn.disabled = true;
    testBtn.disabled = true;
    timer = setTimeout(preview, 400);
  }
  function preview() {
    google.script.run.withSuccessHandler(function (r) {
      lastPreview = r;
      sumBox.textContent = "";
      (r.booked ? [["Total", r.total], ["Already booked", "no new advance or deadline"]]
        : [["Total", r.total], ["Advance (" + state.advancePct + "%)", r.advance], ["Balance on the day", r.balance], ["Valid until", r.validUntil]])
        .forEach(function (kv, i) {
          sumBox.appendChild(el("span", { text: kv[0] }));
          sumBox.appendChild(i === 0 ? el("b", { id: "total", text: kv[1] }) : el("span", { text: kv[1] }));
        });
      errBox.textContent = "";
      r.errors.forEach(function (m) { errBox.appendChild(el("p", { class: "err", text: m })); });
      (r.warnings || []).forEach(function (m) { errBox.appendChild(el("p", { class: "warn", text: m })); });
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
      status.className = r.warning ? "err" : "ok";
      status.textContent = r.warning ? r.warning : r.test ? "Test sent to " + r.to + ". Check your inbox." :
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
    chips.appendChild(el("button", { type: "button", text: "+ " + (q.chip || q.label), onclick: function () {
      // One next-day line, worked out from the other lines (schedule() fills in its amount).
      if (q.double) state.lines = state.lines.filter(function (l) { return l.label !== q.label; });
      state.lines.push({ label: q.label, amount: q.double ? 0 : q.amount, note: q.note || "", auto: !!q.double });
      // A next-day booking's advance, unless the owner has already changed the usual one.
      if (q.double && state.advancePct === D.advancePcts[0]) setPct(D.advancePcts[1], true);
      renderLines(); schedule(); } }));
  });
  chips.appendChild(el("button", { type: "button", text: "+ Blank line", onclick: function () {
    state.lines.push({ label: "", amount: 0, note: "" }); renderLines(); schedule(); } }));
  var pct = el("input", { id: "pct", inputmode: "numeric", value: String(state.advancePct), oninput: function (e) { state.advancePct = Number(e.target.value) || 0; state.pctAuto = false; schedule(); } });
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
const BRIEF_HOURS = ["3", "4", "5", "6", "8"];
const BRIEF_BUDGETS = ["\u20B915,000 to \u20B925,000", "\u20B925,000 to \u20B950,000", "\u20B950,000 to \u20B91,00,000", "Above \u20B91,00,000", "Not sure yet"];

/** Hours as one of the brief's choices ("3" to "8"; an older "2" is "3", "Full day" is "8"), or "" when unknown. */
function _hoursOption(v) {
  const n = _hoursNum(v);
  if (!n) return "";
  for (let i = 0; i < BRIEF_HOURS.length; i++) if (Number(BRIEF_HOURS[i]) >= n) return BRIEF_HOURS[i];
  return BRIEF_HOURS[BRIEF_HOURS.length - 1];
}

/** An enquiry's event as one of the brief's: [event, the words for "Other"]. */
function _briefEventOf(t) {
  const v = String(t || "").trim().replace(/\s+/g, " ");
  if (!v) return ["", ""];
  const low = v.toLowerCase();
  for (let i = 0; i < BRIEF_EVENTS.length; i++) if (BRIEF_EVENTS[i].toLowerCase() === low) return [BRIEF_EVENTS[i], ""];
  const map = { "family / cultural": "Family function", "event / concert / show": "Concert / show" };
  return map[low] ? [map[low], ""] : ["Other", v.slice(0, 80)];
}

const WEEKDAY_WORDS = "(sun|sunday|mon|monday|tue|tues|tuesday|wed|weds|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday)";

/**
 * A typed date ("18 Oct 2027", "October 18, 2027", "18/10/2027", "2027-10-18", "Mon 18 Oct 2027",
 * "18th Oct 2027 (Monday)") as yyyy-MM-dd, or "". A weekday that doesn't fit the date makes it unreadable.
 */
function _parseLooseDate(v) {
  let t = String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
  let wd = "", x = null;
  if ((x = new RegExp("^" + WEEKDAY_WORDS + "\\.?,? (.+)$").exec(t))) { wd = x[1]; t = x[2]; }
  else if ((x = new RegExp("^(.+?),? \\(?" + WEEKDAY_WORDS + "\\)?\\.?$").exec(t))) { wd = x[2]; t = x[1]; }
  const iso = _parseDateOnly(t);
  if (!iso || !wd) return iso;
  return ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][_isoWeekday(iso)] === wd.slice(0, 3) ? iso : "";
}

/** The date part of _parseLooseDate, lower-cased, with no weekday. */
function _parseDateOnly(t) {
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
  else if (d.date && d.date === today) errors.push("Same-day bookings aren't offered: pick tomorrow or later.");
  if (d.startTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.startTime)) errors.push("Pick the start time, or leave it empty.");
  d.hours = _hoursOption(d.hours);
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
    if (!d.date && typed && !(iso && iso > today)) delete values["Date"];
    // A date given or changed now counts as asked now (for the next-day price and the 16-hour minimum).
    const given = values["Date"] ? _parseLooseDate(values["Date"]) : "";
    const replacing = !_samePerson(found, d);
    if (given && (given !== iso || replacing)) values["Date set"] = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd HH:mm");
    // The quotes sent so far were for another date, event or person: their reminders stop (and the
    // earlier person's quote leaves the row), so nothing automatic goes out about a shoot that changed.
    const evWas = _briefEventOf(_cell(found, "EventType", 80)), evNow = _briefEventOf(values["EventType"]);
    const changed = (values["Date"] !== undefined && _parseLooseDate(String(values["Date"])) !== iso) ||
      (!!evWas[0] && !(evWas[0] === "Other" && !evWas[1]) && evWas.join("|") !== evNow.join("|"));
    let stopped = false, cleared = false;
    if (replacing) {
      cleared = !!_cell(found, "Quote sent", 40);
      ["Quote sent", "Quote total", "Quote", "Valid until", "Follow-up on", "Follow-up sent", "Quote message"].forEach(function (h) { _setText(found, h, ""); });
      if (String(_get(found, "Status")) !== "New") _set(found, "Status", "New");
    } else if (changed && String(_get(found, "Status")) === "Quoted") {
      stopped = !!_cell(found, "Follow-up on", 40) && !_cell(found, "Follow-up sent", 80);
      if (stopped) _setText(found, "Follow-up on", "");
      _setText(found, "Valid until", "");
    }
    if (replacing || changed) {
      // A brief's quote keeps its reminder on the brief's row: switching that off counts too.
      const dropped = _dropBriefFollowUps(ref, 0, true);
      if (replacing) {
        cleared = cleared || dropped;
        _detachBriefs(ref, Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd HH:mm"));
      } else stopped = stopped || dropped;
    }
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
    return { found: found, retired: retired, quoteStopped: stopped, quoteCleared: cleared };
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
  const stopped = !!saved.quoteStopped;
  const cleared = !!saved.quoteCleared;
  const fresh = String(_get(found, "Ref"));
  const link = _briefLink(fresh, _cell(found, "Link key", 40));
  const markSent = function () {
    const st = String(_get(found, "Status"));
    if (!st || st === "New" || st === "Contacted") _setText(found, "Status", "Link sent");
  };
  if (mode === "copy") {
    markSent();
    return { ok: true, ref: fresh, name: c.d.name, link: link, retired: retired, quoteStopped: stopped, quoteCleared: cleared };
  }
  const m = _linkEmail(c.d, link);
  if (mode === "test") {
    // Saved either way, and the page keeps this lead, so trying again never adds another.
    try { _send({ to: _me(), subject: "[Test] " + m.subject, html: m.html, text: m.text }); } catch (err) {
      console.error("link test failed: " + err);
      return { ok: false, ref: fresh, name: c.d.name, retired: retired, quoteStopped: stopped, quoteCleared: cleared, errors: ["Saved, but the test didn't send: " + _errText(err) + "."] };
    }
    return { ok: true, test: true, to: _me(), ref: fresh, name: c.d.name, link: link, retired: retired, quoteStopped: stopped, quoteCleared: cleared };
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
    return { ok: false, ref: fresh, name: c.d.name, retired: retired, quoteStopped: stopped, quoteCleared: cleared, errors: ["Saved, but the email didn't send: " + _errText(err) + ". Try again in a minute."] };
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
  return { ok: true, to: c.d.email, threaded: !!info, ref: fresh, name: c.d.name, link: link, warning: warning, retired: retired, quoteStopped: stopped, quoteCleared: cleared };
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
  const dateOk = !!iso && iso > today;
  const budget = g("Budget", 40);
  const hours = _hoursOption(g("Hours", 20));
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
      hours: hours, venue: g("Venue", 200), mapsUrl: g("Maps link", 500),
      city: f ? _typedCity(f) : "Chennai", budget: BRIEF_BUDGETS.indexOf(budget) >= 0 ? budget : "",
      notes: g("Message", 2000), note: "",
    },
    events: BRIEF_EVENTS, hours: BRIEF_HOURS.map(function (h) { return [h, _hoursText(h)]; }), budgets: BRIEF_BUDGETS,
    tomorrow: _addDays(today, 1), baseHours: _prices().baseHours,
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
  const html = "<!doctype html><html><head><meta charset=\"utf-8\"><base target=\"_blank\"><style>" + css + "</style></head><body><main id=\"app\"></main><p style=\"max-width:760px;margin:0 auto;padding:0 16px 32px;color:#9a948a;font-size:12px\">Script version " + SCRIPT_VERSION + "</p>" +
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
    options.forEach(function (o) {
      var pair = Array.isArray(o) ? o : [o, o];
      s.appendChild(el("option", { value: pair[0], text: pair[1] }));
    });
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
      var gone = (r.retired ? " The link they were sent before has stopped working." : "") +
        (r.quoteStopped ? " The earlier quote's reminder is off, as the date or event changed: send a new quote when you're ready." : "") +
        (r.quoteCleared ? " Their quote is off too, with its reminder." : "");
      if (!r.ok) { status.className = "err"; status.textContent = r.errors.join(" ") + gone; return; }
      linkInput.value = r.link;
      linkBox.hidden = false;
      status.className = r.warning ? "err" : "ok";
      status.textContent = r.warning ? r.warning : r.test ? "Test sent to " + r.to + ". Its button opens the client's real form, so you can check it." :
        mode === "copy" ? "Saved. Copy the link below and send it to the client." :
        "Sent to " + r.to + (r.threaded ? ", in the same email thread as their enquiry." : ".");
      status.textContent += gone;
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
    input("date", "Date", "date", D.typedDate ? "Their enquiry said \u201C" + D.typedDate + "\u201D." : "", false, { min: D.tomorrow }),
    otherRow,
    input("startTime", "Coverage starts at", "time", "", false, {}),
    select("hours", "Hours of coverage (" + D.baseHours + " included)", D.hours, "Used on their form only when the event offers it."),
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

/** Run once from the editor (again after an update) to install the daily triggers: the digest at 9:00 IST, quote reminders at 11:00. */
function setupTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    const h = t.getHandlerFunction();
    if (h === "dailyFollowUpDigest" || h === "sendQuoteReminders") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("dailyFollowUpDigest").timeBased().everyDays(1).atHour(9).inTimezone(TZ).create();
  ScriptApp.newTrigger("sendQuoteReminders").timeBased().everyDays(1).atHour(REMINDER_HOUR).inTimezone(TZ).create();
}

/** The 11:00 trigger: today's quote reminders. The next morning's digest says what went out. */
function sendQuoteReminders() {
  _sendFollowUps(new Date());
}

function dailyFollowUpDigest() {
  const now = new Date();
  const sections = [];
  let fu = null;
  let installed = false;
  try {
    // Without the 11:00 trigger (setupTriggers not run since the update), it's set up now, so today's
    // reminders still wait until 11:00. Only if that fails do they go out now instead.
    if (_triggerOn("sendQuoteReminders") === false) {
      try {
        ScriptApp.newTrigger("sendQuoteReminders").timeBased().everyDays(1).atHour(REMINDER_HOUR).inTimezone(TZ).create();
        installed = true;
      } catch (err) {
        console.error("setting up the reminder trigger failed: " + err);
        fu = _sendFollowUps(now);
        if (fu.sent.length) sections.push("Quote reminders sent this morning, each in the client's quote thread:\n\n" + fu.sent.join("\n"));
        if (fu.skipped.length) sections.push("Quote reminders not sent:\n\n" + fu.skipped.join("\n"));
      }
    }
    const q = _quoteDigest(now, !fu);
    if (q.due.length && !fu) sections.push("Quote reminders going out at " + REMINDER_HOUR + ":00 today, each in the client's quote thread, unless they reply before then:\n\n" + q.due.join("\n") +
      "\n\nTo stop one, change its Status from Quoted (to Booked, Closed or Lost), or clear its \"Follow-up on\" cell. The WhatsApp link is for a nudge of your own.");
    if (q.wont.length && !fu) sections.push("Quote reminders due today that won't go out (follow up yourself if the quote is still open):\n\n" + q.wont.join("\n"));
    if (q.sent.length) sections.push("Quote reminders sent yesterday:\n\n" + q.sent.join("\n"));
    if (q.skipped.length) sections.push("Quote reminders not sent yesterday:\n\n" + q.skipped.join("\n"));
    if (q.lapsing.length) sections.push("Quotes that lapse today or tomorrow (a WhatsApp nudge helps):\n\n" + q.lapsing.join("\n"));
    if (q.bad.length) sections.push("Quote dates that can't be read (write them like " + Utilities.formatDate(now, TZ, "yyyy-MM-dd") + ", or the reminder won't go):\n\n" + q.bad.join("\n"));
    if (installed) sections.push("The " + REMINDER_HOUR + ":00 reminder run was missing (setupTriggers hadn't been run since the update), so it was set up this morning.");
  } catch (err) {
    console.error("digest quotes failed: " + err);
    sections.push("The quote reminders couldn't be checked this morning: " + _errText(err));
  }
  const sheet = _openSheet();
  const last = sheet.getLastRow();
  if (last >= 2) {
    const idx = _headerIndex(sheet);
    const data = sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
    const due = [];
    data.forEach(function (r) {
      const type = String(r[idx["Type"]] || "");
      if (type && type !== "enquiry") return;
      // Booked or lost through one of its briefs: not a lead to chase.
      let stop = "";
      try { stop = _briefStop(String(r[idx["Ref"]] || ""), 0); } catch (err) { console.error("brief status lookup failed: " + err); }
      if (stop) return;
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
          _digestDate(r[idx["Date"]], now) + DOT + (r[idx["City/Location"]] || "") +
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
          return "- " + r[bi["Ref"]] + _soonTag(r[bi["Date"]], now) + nolink + "\n  " + _quoteLink("brief", String(r[bi["Ref"]]));
        }).join("\n"));
      }
    }
  } catch (err) { console.error("digest briefs failed: " + err); }
  if (!sections.length) return;
  sections.push("Send a brief link to a new lead (from WhatsApp or a call): " + _linkToolLink(""));
  MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), "Follow-up digest" + DOT + "leads, briefs and quotes", sections.join("\n\n"));
}

/**
 * The quotes part of the digest, from both sheets: reminders due today (still to go out at 11:00),
 * yesterday's reminders (sent or not, when `yesterday`), and quotes that lapse today or tomorrow.
 */
function _quoteDigest(now, yesterday) {
  const today = Utilities.formatDate(now, TZ, "yyyy-MM-dd");
  const tomorrow = _addDays(today, 1);
  const prev = _addDays(today, -1);
  const out = { due: [], wont: [], sent: [], skipped: [], lapsing: [], bad: [] };
  [["brief", _openBriefSheet], ["enquiry", _openSheet]].forEach(function (kind) {
    const sheet = kind[1]();
    const last = sheet.getLastRow();
    const idx = _headerIndex(sheet);
    if (last < 2 || idx["Follow-up on"] === undefined) return;
    sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues().forEach(function (row, i) {
      const found = { sheet: sheet, idx: idx, rowNo: i + 2, row: row };
      const ref = String(_get(found, "Ref"));
      const name = _cell(found, "Name", 100) || "?";
      const who = "- " + name + DOT + (kind[0] === "brief" ? ref : _cell(found, "EventType", 80) || "enquiry");
      const mark = _cell(found, "Follow-up sent", 200);
      if (yesterday && mark.indexOf(prev) === 0) out.sent.push(who);
      else if (yesterday && mark.indexOf("Not sent (" + prev + ")") === 0) out.skipped.push(who + DOT + mark.replace(/^Not sent \(\d{4}-\d{2}-\d{2}\): /, ""));
      if (String(_get(found, "Status")) !== "Quoted") return;
      // Dates typed by hand ("18/12/2026") are read as dates; one that can't be read is listed to fix.
      const until = _dayCell(found, "Valid until");
      const day = _dayCell(found, "Follow-up on");
      if (until === "?" || day === "?") {
        const h = day === "?" ? "Follow-up on" : "Valid until";
        out.bad.push(who + DOT + "its \"" + h + "\" (" + _cell(found, h, 40) + ")");
        return;
      }
      const nudge = _waLink(_cell(found, "Phone", 30), "Hi " + _firstName(name) + ", this is Ganesh Partheeban. Just checking in on the quote I sent" +
        (until ? "; it's valid until " + _dayText(until) : "") + ". Happy to answer any questions.");
      // The 11:00 run's checks, the email thread's included, so the digest only promises what will go.
      if (day && !mark && day <= today && until >= today) {
        let k = null, note = "";
        try { k = _reminderCheck(kind[0], ref, found, today); } catch (err) { k = { skip: "it couldn't be checked (" + _errText(err) + ")" }; }
        if (!k.skip) {
          try { const g = _threadCheck(found); if (g.skip) k = g; } catch (err) { note = DOT + "its email thread couldn't be read just now (the 11:00 run checks again)"; }
        }
        if (k.skip) out.wont.push(who + DOT + k.skip + (nudge ? DOT + nudge : ""));
        else out.due.push(who + note + (nudge ? DOT + nudge : ""));
      } else if (until === today || until === tomorrow) {
        let stop = "";
        try { stop = _leadStop(kind[0], found); } catch (err) { console.error("lead status lookup failed: " + err); }
        if (!stop) out.lapsing.push(who + DOT + "valid until " + (until === today ? "today" : "tomorrow") + (nudge ? DOT + nudge : ""));
      }
    });
  });
  return out;
}

/** " (TOMORROW)", " (in 3 days)" and so on for a date under a week away; "" otherwise. */
function _soonTag(v, now) {
  const raw = v instanceof Date ? Utilities.formatDate(v, TZ, "yyyy-MM-dd") : String(v || "").trim();
  const d = _daysAway(_parseLooseDate(raw), now);
  if (!isFinite(d) || d >= SHORT_NOTICE_DAYS) return "";
  return d < 0 ? " (passed)" : d === 0 ? " (TODAY)" : d === 1 ? " (TOMORROW)" : " (in " + d + " days)";
}

/** A lead's date for the digest: "Sat 19 Dec 2026 (in 3 days)", or what they typed. */
function _digestDate(v, now) {
  const raw = v instanceof Date ? Utilities.formatDate(v, TZ, "yyyy-MM-dd") : String(v || "").trim();
  const iso = _parseLooseDate(raw);
  return iso ? _dayText(iso) + _soonTag(iso, now) : raw || "no date";
}

/* ---------- quote reminders ---------- */

/**
 * The day a quote's one reminder goes out: FOLLOW_UP_DAYS_BEFORE days before it lapses, moved from a
 * Sunday to the Monday. None ("") when the quote is valid for 3 days or less: the digest lists
 * those the day before they lapse, for a call or a WhatsApp instead.
 */
function _followUpDay(sentIso, untilIso) {
  if (_isoDiff(sentIso, untilIso) <= 3) return "";
  let day = _addDays(untilIso, -FOLLOW_UP_DAYS_BEFORE);
  if (_isoWeekday(day) === 0) day = _addDays(day, 1);
  return day < untilIso ? day : "";
}

/** Days from one yyyy-MM-dd date to another. */
function _isoDiff(a, b) {
  const x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(a));
  const y = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(b));
  return Math.round((Date.UTC(+y[1], +y[2] - 1, +y[3]) - Date.UTC(+x[1], +x[2] - 1, +x[3])) / 86400000);
}

/** 0 for a Sunday, 6 for a Saturday. */
function _isoWeekday(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
}

/**
 * The other quoted briefs of the enquiry `enqRef` stop counting. A newer quote was sent (`replaced`:
 * their validity is cleared too, so the digest stops listing them as lapsing), or a new brief came
 * in (their reminder waits for the next quote). `keepRow` is the brief row being quoted now.
 */
function _dropBriefFollowUps(enqRef, keepRow, replaced) {
  const sheet = _openBriefSheet();
  const idx = _headerIndex(sheet);
  const last = sheet.getLastRow();
  let dropped = false;
  if (!enqRef || last < 2 || idx["Enquiry ref"] === undefined || idx["Follow-up on"] === undefined) return dropped;
  sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues().forEach(function (row, i) {
    const found = { sheet: sheet, idx: idx, rowNo: i + 2, row: row };
    if (found.rowNo === keepRow || String(_get(found, "Enquiry ref")) !== enqRef || String(_get(found, "Status")) !== "Quoted") return;
    if (_cell(found, "Follow-up on", 40) && !_cell(found, "Follow-up sent", 80)) { _setText(found, "Follow-up on", ""); dropped = true; }
    if (replaced && _cell(found, "Valid until", 40)) _setText(found, "Valid until", "");
  });
  return dropped;
}

/**
 * Someone else took over the lead `enqRef`, so its briefs so far were the earlier person's: they leave
 * the lead (their Enquiry ref gets " (replaced <when>)") and no longer count for its first-asked dates,
 * its Booked or Lost status, or its quotes. They stay together, so one can still be quoted on its own.
 */
function _detachBriefs(enqRef, when) {
  const sheet = _openBriefSheet();
  const idx = _headerIndex(sheet);
  const last = sheet.getLastRow();
  if (!enqRef || last < 2 || idx["Enquiry ref"] === undefined) return;
  sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues().forEach(function (row, i) {
    const found = { sheet: sheet, idx: idx, rowNo: i + 2, row: row };
    if (String(_get(found, "Enquiry ref")) === enqRef) _setText(found, "Enquiry ref", enqRef + " (replaced " + when + ")");
  });
}

/**
 * "Booked" or "Lost" when a brief of the enquiry `enqRef` (the row `skipRow` aside) says so, Booked
 * first; "" otherwise. These end the whole lead. "Closed" on a brief is housekeeping (a wrong or
 * replaced brief), so it doesn't.
 */
function _briefStop(enqRef, skipRow) {
  const sheet = _openBriefSheet();
  const idx = _headerIndex(sheet);
  const last = sheet.getLastRow();
  if (!enqRef || last < 2 || idx["Enquiry ref"] === undefined || idx["Status"] === undefined) return "";
  let lost = "";
  const rows = sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (i + 2 === skipRow || String(rows[i][idx["Enquiry ref"]]) !== enqRef) continue;
    const st = String(rows[i][idx["Status"]]);
    if (st === "Booked") return st;
    if (st === "Lost") lost = st;
  }
  return lost;
}

/** True when the lead of the case `c` is booked: its row, its enquiry or any brief of that enquiry says Booked. */
function _leadBooked(c) {
  if (String(_get(c.found, "Status")) === "Booked") return true;
  if (c.kind === "brief" && c.enquiryRef) {
    let enq = null;
    try { enq = _findRow(_openSheet(), "Ref", c.enquiryRef); } catch (err) { console.error("enquiry lookup failed: " + err); }
    if (enq && String(_get(enq, "Status")) === "Booked") return true;
  }
  return _briefStop(c.enquiryRef, c.kind === "brief" ? c.found.rowNo : 0) === "Booked";
}

/**
 * Why the lead of a quoted row (`kind`, `found`) is no longer open: its enquiry (for a brief) isn't
 * Quoted, or a brief of the lead is Booked or Lost; "" while it's open.
 */
function _leadStop(kind, found) {
  const enqRef = kind === "brief" ? String(_get(found, "Enquiry ref")) : String(_get(found, "Ref"));
  if (kind === "brief" && enqRef) {
    const enq = _findRow(_openSheet(), "Ref", enqRef);
    const st = enq ? String(_get(enq, "Status")) : "Quoted";
    if (st !== "Quoted") return "the enquiry's Status is " + (st || "empty") + ", not Quoted";
  }
  const st = _briefStop(enqRef, kind === "brief" ? found.rowNo : 0);
  return st ? (kind === "brief" ? "another brief" : "a brief") + " of this lead is " + st : "";
}

/** A date cell the owner may have retyped ("2026-12-18", "18/12/2026") as yyyy-MM-dd: "" when empty, "?" when it can't be read. */
function _dayCell(found, h) {
  const t = _cell(found, h, 40);
  return t ? _parseLooseDate(t) || "?" : "";
}

/** Mark a sent reminder, trying once more after a moment; false when the sheet won't take it. */
function _markSent(found, stamp) {
  for (let i = 0; i < 2; i++) {
    try { _setText(found, "Follow-up sent", stamp); return true; } catch (err) {
      console.error("marking a sent reminder failed: " + err);
      if (i === 0 && typeof Utilities.sleep === "function") Utilities.sleep(2000);
    }
  }
  return false;
}

/** The address in a To header ("Asha <asha@example.com>", or a bare address). */
function _addressOf(t) {
  const m = /<([^<>\s]+@[^<>\s]+)>/.exec(String(t || ""));
  return (m ? m[1] : String(t || "")).trim();
}

/**
 * Send today's quote reminders: one per quote, in the quote's own thread, to the address the quote
 * went to, and only while nothing has happened since. The row (and, for a brief, its enquiry)
 * still says Quoted, the quote is still the last email in its thread, and neither the quote nor
 * the event has passed. One that's no longer wanted is marked "Not sent: ..." and never tried again.
 * Returns lines for a report: { sent, skipped }.
 */
function _sendFollowUps(now) {
  const today = Utilities.formatDate(now, TZ, "yyyy-MM-dd");
  const out = { sent: [], skipped: [] };
  let room = 15;
  [["brief", _openBriefSheet], ["enquiry", _openSheet]].forEach(function (kind) {
    let sheet;
    try { sheet = kind[1](); } catch (err) { out.skipped.push("- The " + kind[0] + " sheet couldn't be read: " + _errText(err)); return; }
    const last = sheet.getLastRow();
    const idx = _headerIndex(sheet);
    if (last < 2 || idx["Follow-up on"] === undefined) return;
    sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues().forEach(function (row, i) {
      const found = { sheet: sheet, idx: idx, rowNo: i + 2, row: row };
      // One row's trouble never stops the others.
      try {
        const day = _dayCell(found, "Follow-up on");
        if (!day || day === "?" || _cell(found, "Follow-up sent", 80) || String(_get(found, "Status")) !== "Quoted") return;
        const ref = String(_get(found, "Ref"));
        const who = "- " + (_cell(found, "Name", 100) || "?") + DOT + (kind[0] === "brief" ? ref : _cell(found, "EventType", 80) || "enquiry");
        if (day > today || room <= 0) return;
        room--;
        let r;
        try { r = _followUpOne(kind[0], ref, found, today); } catch (err) {
          console.error("quote reminder failed: " + err);
          r = { skip: "it failed (" + _errText(err) + "), so it tries again tomorrow", final: false };
        }
        if (r.sent) {
          const stamp = Utilities.formatDate(now, TZ, "yyyy-MM-dd HH:mm");
          if (_markSent(found, stamp)) out.sent.push(who + DOT + "to " + r.to);
          else {
            // Unmarked, tomorrow's run would report it as "the thread has moved on": the owner marks it.
            out.sent.push(who + DOT + "to " + r.to + " (its row couldn't be marked)");
            try {
              MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), "Quote reminder sent, but not marked in the sheet",
                "A quote reminder went to " + r.to + " (" + who.slice(2) + "), but the sheet couldn't be updated.\n\n" +
                "Type " + stamp + " in that row's \"Follow-up sent\" cell, so it isn't reported as not sent.");
            } catch (err) { console.error("telling the owner failed: " + err); }
          }
        } else {
          if (r.final) _setText(found, "Follow-up sent", "Not sent (" + today + "): " + r.skip);
          out.skipped.push(who + DOT + r.skip);
        }
      } catch (err) {
        console.error("quote reminder row failed: " + err);
        out.skipped.push("- Row " + (i + 2) + " of the " + kind[0] + " sheet: " + _errText(err));
      }
    });
  });
  return out;
}

/**
 * Whether a due reminder can go, from the sheets alone (no Gmail call): { c, rec, until }, or
 * { skip: why, final } (final: don't try again). The 9:00 digest asks this too.
 */
function _reminderCheck(kind, ref, found, today) {
  const until = _dayCell(found, "Valid until");
  if (until === "?") return { skip: "its \"Valid until\" (" + _cell(found, "Valid until", 40) + ") isn't a date", final: true };
  if (!until) return { skip: "it has no \"Valid until\" date", final: true };
  if (until < today) return { skip: "the quote has lapsed", final: true };
  const c = _loadCase(kind, ref);
  if (c.iso && c.iso <= today) return { skip: "the event is today or has passed", final: true };
  if (!c.iso && _datedText(c.date)) return { skip: "the event date (" + _datedText(c.date) + ") can't be read, so follow up yourself", final: true };
  let rec = null;
  try { rec = JSON.parse(String(_get(found, "Quote") || "null")); } catch (err) { rec = null; }
  if (!rec || typeof rec.total !== "number") return { skip: "the quote's details are missing", final: true };
  if (typeof rec.iso === "string" && rec.iso !== (c.iso || "")) return { skip: "the event date has changed since the quote, so send a new quote or follow up yourself", final: true };
  if (rec.booked) return { skip: "the quote went to a booked lead", final: true };
  const stop = _leadStop(kind, found);
  if (stop) return { skip: stop, final: true };
  if (!_cell(found, "Thread ID", 200) || !_cell(found, "Quote message", 200) || typeof Gmail === "undefined") return { skip: "there's no email thread to check, so follow up yourself", final: true };
  return { c: c, rec: rec, until: until };
}

/** The quote's email thread, as the reminder needs it: { info, to }, or { skip: why, final }. Throws when Gmail can't read it. */
function _threadCheck(found) {
  const info = _threadInfo(_cell(found, "Thread ID", 200));
  if (info.lastId !== _cell(found, "Quote message", 200)) return { skip: "the thread has moved on since the quote (a reply, or another email)", final: true };
  if (info.lastLabels.indexOf("TRASH") >= 0) return { skip: "the quote email is in the bin", final: true };
  const to = _addressOf(info.lastTo);
  if (!_validEmail(to)) return { skip: "the quote email has no address to write to", final: true };
  return { info: info, to: to };
}

/** One reminder: { sent, to }, or { skip: why, final } (final: don't try again). */
function _followUpOne(kind, ref, found, today) {
  const k = _reminderCheck(kind, ref, found, today);
  if (k.skip) return k;
  const c = k.c, rec = k.rec, until = k.until;
  const threadId = _cell(found, "Thread ID", 200);
  const g = _threadCheck(found);
  if (g.skip) return g;
  const info = g.info, to = g.to;
  const m = _followUpEmail(c, rec, until, today);
  _send({ to: to, subject: "Re: " + String(info.subject || m.subject).replace(/^(\s*re:\s*)+/i, ""), html: m.html, text: m.text,
    threadId: threadId, inReplyTo: info.last, references: info.refs });
  return { sent: true, to: to };
}

/** The reminder itself: short and warm, with the deadline, the advance and how to go ahead or change things. */
function _followUpEmail(c, rec, untilIso, today) {
  const first = _firstName(c.name);
  const until = untilIso === today ? "the end of today" : _dayText(untilIso);
  const pct = Number(rec.advancePct) || 0;
  const advance = typeof rec.advance === "number" ? rec.advance : Math.round(rec.total * pct / 100 / 100) * 100;
  const pay = String(_cfg("PAYMENT_DETAILS") || "").trim();
  const p1 = "A quick reminder that the quote I sent for " + (rec.shoot || c.shoot) + " (" + _inr(rec.total) + ") is valid until " + until +
    "; after that, I can't promise the date will still be free." +
    (pct ? " To hold the date, the advance is " + _inr(advance) + " (" + pct + "%), and the balance is due on the event day." : "");
  const p2 = "If you'd like to go ahead, or want anything in the quote changed, just reply to this email, or call or WhatsApp me on " + OWNER_PHONE + ".";
  const p3 = "If you've already confirmed with me on WhatsApp or a call, or have decided to go another way, please ignore this. Either way, thank you for considering me.";
  const html = _mailHtml("<p>Hi " + _esc(first) + ",</p><p>" + _esc(p1) + "</p>" + (pay ? "<p>Payment details: " + _esc(pay) + "</p>" : "") +
    "<p>" + _esc(p2) + "</p><p>" + _esc(p3) + "</p>" + _signature());
  const text = ["Hi " + first + ",", "", p1, ""].concat(pay ? ["Payment details: " + pay, ""] : []).concat([p2, "", p3]).join("\n") + "\n" + _signatureText();
  return { subject: "Your quote" + DOT + c.title + DOT + BRAND, html: html, text: text };
}

function _json(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
