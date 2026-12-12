/**
 * Moments by Ganesh Partheeban - enquiry intake (Google Apps Script Web App).
 * Drop-in replacement for the existing script.
 *
 *  - Enquiry: logged to the "Enquiries" sheet, the owner is emailed, and the
 *    client gets an instant reply from the owner's Gmail with a link to the
 *    shoot brief (prefilled from the enquiry). That reply starts the email
 *    thread every later message joins.
 *  - Brief (/brief on the site): logged to the "Briefs" sheet and linked to the
 *    enquiry thread; the owner is emailed a "Review and quote" link.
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
 * LINK_SECRET is created automatically the first time a link is signed.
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
];

function _cfg(key) {
  const v = PropertiesService.getScriptProperties().getProperty(key);
  return v || CONFIG[key];
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === "prefill") {
    try { return _json(_prefill(String(p.e || ""), String(p.k || ""))); } catch (err) { return _json({ ok: false }); }
  }
  if (p.action === "quote") {
    // Owner only. Everyone else gets JSON, never a page.
    if (!_isOwner()) return _json({ ok: false, error: "Not allowed. Open this link while signed in to the Google account that owns the script." });
    return _quotePage(String(p.kind || ""), String(p.ref || ""));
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

/** The client's link from the instant reply: the brief, prefilled from their enquiry. */
function _briefLink(ref) {
  return SITE_URL + "/brief?e=" + ref + "&k=" + _sign("brief:" + ref);
}

/** The owner's quote page for an enquiry or a brief. */
function _quoteLink(kind, ref) {
  const base = _cfg("OWNER_TOOL_URL") || ScriptApp.getService().getUrl();
  return base + "?action=quote&kind=" + kind + "&ref=" + encodeURIComponent(ref);
}

/** What the brief page may fill in from the enquiry behind its link. */
function _prefill(ref, key) {
  if (!/^[a-f0-9]{16}$/.test(ref) || key !== _sign("brief:" + ref)) return { ok: false };
  if (!_allow("prefill", 300, 3600)) return { ok: false };
  const f = _findRow(_openSheet(), "Ref", ref);
  if (!f) return { ok: false };
  const date = _get(f, "Date");
  return {
    ok: true,
    name: String(_get(f, "Name")).slice(0, 80),
    email: String(_get(f, "Email")).slice(0, 120),
    phone: String(_get(f, "Phone")).slice(0, 30),
    eventType: String(_get(f, "EventType")).slice(0, 60),
    date: date instanceof Date ? Utilities.formatDate(date, TZ, "yyyy-MM-dd") : String(date).slice(0, 40),
    city: String(_get(f, "City/Location")).slice(0, 80),
  };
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
    lines.unshift(
      "Instant reply with the shoot-details link: " + (reply || "-"),
      "Their brief will come to you as \"Shoot brief\" with a quote link.",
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
  const date = String(p.date || "").replace(/[\r\n<>]+/g, " ").trim().slice(0, 40);
  const about = ev ? "your " + ev + (date ? " on " + date : "") : "";
  const subject = "Your " + (ev ? ev + " " : "") + "enquiry" + DOT + BRAND;
  const link = _briefLink(ref);
  const wa = "https://wa.me/" + OWNER_WHATSAPP + "?text=" + encodeURIComponent("Hi Ganesh Partheeban, I just sent an enquiry through your site.");
  const a = 'style="color:#1c1b19"';
  const html = _mailHtml(
    "<p>Hi " + _esc(first) + ",</p>" +
    "<p>Thank you for your enquiry" + (about ? " about " + _esc(about) : "") + ". " +
      "This is an automatic reply, so you have the next step straight away. I read every enquiry myself and will write to you personally " + REPLY_PROMISE + ".</p>" +
    "<p>To plan the coverage and quote exactly what you need, I'd love a few details about the day: the venue, timings, hours and what matters most to you. It takes about three minutes.</p>" +
    '<p style="margin:24px 0"><a href="' + link + '" style="display:inline-block;background:#1c1b19;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600">Fill in your shoot details</a></p>' +
    "<p>If you'd rather talk, call me on <a " + a + ' href="tel:+' + OWNER_WHATSAPP + '">' + OWNER_PHONE + "</a> or message me on <a " + a + ' href="' + wa + '">WhatsApp</a>.</p>' +
    _signature()
  );
  const text = [
    "Hi " + first + ",", "",
    "Thank you for your enquiry" + (about ? " about " + about : "") + ". This is an automatic reply, so you have the next step straight away. I read every enquiry myself and will write to you personally " + REPLY_PROMISE + ".", "",
    "To plan the coverage and quote exactly what you need, I'd love a few details about the day: the venue, timings, hours and what matters most to you. It takes about three minutes:",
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
  // The brief is known by its context, e.g. "Mehendi \u00B7 Shivansh Rao \u00B7 26 Jan 2027"; nobody has to quote a code.
  let ref = _briefTitle(p);
  const addr = String(p.email || "").trim().toLowerCase();
  const notify = _allow("owner", OWNER_MAILS_PER_HOUR, 3600) && _allow("brief:" + addr, BRIEFS_PER_ADDRESS, 86400);

  // Sent from the instant reply's link: join that enquiry's thread.
  let enq = null;
  const enqRef = String(p.enquiry || "");
  if (/^[a-f0-9]{16}$/.test(enqRef) && String(p.key || "") === _sign("brief:" + enqRef)) {
    try { enq = _findRow(_openSheet(), "Ref", enqRef); } catch (err) { console.error("enquiry lookup failed: " + err); }
  }

  let sheetError = "";
  const values = { "Status": notify ? "New" : "Rate-limited", "Source page": p.page, "Locale": p.locale,
    "UTM source": p.utm_source, "UTM medium": p.utm_medium, "UTM campaign": p.utm_campaign, "User agent": p.userAgent,
    "Timestamp": now, "Enquiry ref": enq ? enqRef : "",
    "Thread ID": enq ? _get(enq, "Thread ID") : "", "Thread subject": enq ? _get(enq, "Thread subject") : "" };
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
      if (st === "New" || st === "Contacted" || !st) _set(enq, "Status", "Brief received");
    } catch (err) { console.error("enquiry update failed: " + err); }
  }

  if (notify) {
    try {
      const first = String(p.name || "there").split(" ")[0];
      const wa = _waLink(p.phone, "Hi " + first + ", this is Ganesh Partheeban. I have your brief for the " + _briefEvent(p) +
        (p.date ? " on " + _niceDate(p.date) : "") + " and I'm putting the quote together.");
      const thread = enq && _get(enq, "Thread ID")
        ? "The quote goes into their enquiry thread (\"" + _get(enq, "Thread subject") + "\")."
        : "No enquiry thread, so the quote starts a new email to them.";
      const lines = sheetError
        ? ["NOT SAVED TO THE SHEET: " + sheetError + "  (check SHEET_ID in Script properties).",
           "The quote page needs the sheet row, so reply to the client yourself.", "", _briefLines(p, now)]
        : ["Review and quote:", _quoteLink("brief", ref), thread, "", _briefLines(p, now)];
      if (wa) lines.push("", "WhatsApp the client: " + wa);
      MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), "Shoot brief" + DOT + ref,
        lines.join("\n"), _validEmail(addr) ? { replyTo: addr } : {});
    } catch (err) { console.error("brief notify failed: " + err); }
  }
  return _json({ ok: true, ref: ref });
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
    let date = _get(f, "Date");
    date = date instanceof Date ? Utilities.formatDate(date, TZ, "d MMM yyyy") : String(date).trim();
    const ev = _enquiryEvent(_get(f, "EventType"));
    const details = [["Name", _get(f, "Name")], ["Email", _get(f, "Email")], ["Phone", _get(f, "Phone")],
      ["Event", _get(f, "EventType")], ["Date", date], ["City", _get(f, "City/Location")], ["Budget", _get(f, "Budget")],
      ["Message", _get(f, "Message")]].filter(function (kv) { return String(kv[1]).trim(); })
      .map(function (kv) { return [kv[0], String(kv[1])]; });
    return { kind: kind, ref: ref, found: f, p: {}, name: String(_get(f, "Name")), email: String(_get(f, "Email")).trim(),
      phone: String(_get(f, "Phone")), date: date, shoot: ev ? "your " + ev + (date ? " on " + date : "") : "your shoot",
      title: (String(_get(f, "EventType")) || "Enquiry") + (date ? DOT + date : ""),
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
    _set(c.found, "Thread ID", sent.threadId);
    _set(c.found, "Thread subject", subject);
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
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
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
        return String(r[bi["Status"]] || "") === "New";
      });
      if (waiting.length) {
        sections.push("Briefs waiting for a quote:\n\n" + waiting.map(function (r) {
          return "- " + r[bi["Ref"]] + "\n  " + _quoteLink("brief", String(r[bi["Ref"]]));
        }).join("\n"));
      }
    }
  } catch (err) { console.error("digest briefs failed: " + err); }
  if (!sections.length) return;
  MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), "Follow-up digest" + DOT + "leads and briefs waiting", sections.join("\n\n"));
}

function _json(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
