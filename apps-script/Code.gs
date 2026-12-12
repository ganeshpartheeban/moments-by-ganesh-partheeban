/**
 * Moments by Ganesh Partheeban - enquiry intake (Google Apps Script Web App).
 * Drop-in replacement for the existing script. Handles enquiry, notify,
 * testimonial and brief submissions; logs enquiries to the "Enquiries" sheet
 * and shoot briefs to the "Briefs" sheet; emails the owner; auto-replies to
 * enquiries; sends a brief's copy to the client only when the owner clicks the
 * link in the brief email; sends a daily digest.
 *
 * Keep this file plain ASCII (non-ASCII text in strings is written as \uXXXX)
 * so copy-paste into the Apps Script editor can never garble it.
 *
 * Script Properties (Project Settings > Script properties) override the
 * constants below, so secrets need not live in the code:
 *   FORM_TOKEN, SHEET_ID, NOTIFY_EMAIL, BROCHURE_URL
 */

const CONFIG = {
  FORM_TOKEN: "REPLACE_WITH_SAME_VALUE_AS_VITE_FORM_TOKEN",
  SHEET_ID: "REPLACE_WITH_GOOGLE_SHEET_ID",
  NOTIFY_EMAIL: "ganeshpartheeban@gmail.com",
  BROCHURE_URL: "https://ganeshpartheeban.in/brochure.pdf",
};
const SHEET_NAME = "Enquiries";
const OWNER_NAME = "Ganesh Partheeban";
const OWNER_WHATSAPP = "919884426838";
const SITE_URL = "https://ganeshpartheeban.in";
const TZ = "Asia/Kolkata";

const HEADERS = [
  "Timestamp", "Type", "Status", "Name", "Email", "Phone",
  "EventType", "Date", "City/Location", "Budget", "Message",
  "FoundVia", "Source page", "Landing page",
  "UTM source", "UTM medium", "UTM campaign", "Locale",
  "IP location", "User agent", "Follow-up date", "Notes",
];

function _cfg(key) {
  const v = PropertiesService.getScriptProperties().getProperty(key);
  return v || CONFIG[key];
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === "copy") {
    // Link from the owner's brief email. The key is derived from the ref and the
    // form token, so only someone holding that email can trigger the copy.
    if (!p.ref || p.key !== _copyKey(String(p.ref))) return _html("That link isn't valid.");
    try { return _html(_sendBriefCopy(String(p.ref))); } catch (err) { return _html("Could not send: " + _esc(String(err))); }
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
    const followUp = new Date(now.getTime() + 24 * 60 * 60 * 1000);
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
    };
    // A sheet problem must never lose an enquiry: the owner email below still goes out.
    let sheetError = "";
    try {
      const sheet = _openSheet();
      const idx = _headerIndex(sheet);
      const row = new Array(sheet.getLastColumn()).fill("");
      Object.keys(values).forEach(function (h) {
        if (idx[h] !== undefined) row[idx[h]] = values[h] || "";
      });
      sheet.appendRow(row);
    } catch (err) {
      sheetError = String(err);
      console.error("sheet write failed: " + err);
    }
    if (sheetError) p._sheetError = sheetError;

    const addr = String(p.email || "").trim().toLowerCase();
    if (_allow("owner", OWNER_MAILS_PER_HOUR, 3600)) {
      try { _notifyOwner(p, type, now); } catch (err) { console.error("notify failed: " + err); }
    }
    if (type === "enquiry" && _allow("reply", REPLIES_PER_DAY, 86400) && _allow("reply:" + addr, REPLIES_PER_ADDRESS, 86400)) {
      try { _autoReply(p); } catch (err) { console.error("autoreply failed: " + err); }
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

/* ---------- email ---------- */

function _waLink(phone, text) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) digits = "91" + digits; // assume India
  return "https://wa.me/" + digits + "?text=" + encodeURIComponent(text);
}

function _notifyOwner(p, type, when) {
  const label = type === "enquiry" ? "New enquiry" : type === "notify" ? "Notify signup" : "New testimonial";
  const subject = label + " \u00B7 " + (p.name || "anon") + (p.eventType ? " \u00B7 " + p.eventType : "");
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
  if (p._sheetError) lines.unshift("NOT SAVED TO THE SHEET: " + p._sheetError + "  (check SHEET_ID in Script properties)", "");
  if (wa) lines.push("", "WhatsApp the client (prefilled): " + wa);
  const opts = {};
  if (p.email && type === "enquiry") opts.replyTo = p.email;
  MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), subject, lines.join("\n"), opts);
}

function _autoReply(p) {
  const email = String(p.email || "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return;
  const first = String(p.name || "").split(" ")[0] || "there";
  const brochure = _cfg("BROCHURE_URL");
  const wa = "https://wa.me/" + OWNER_WHATSAPP + "?text=" +
    encodeURIComponent("Hi Ganesh Partheeban, I just sent an enquiry through your site.");
  const body = [
    "Hi " + first + ",",
    "",
    "Thank you for writing. I have your note" +
      (p.eventType ? " about your " + String(p.eventType).toLowerCase() : "") +
      (p.date ? " on " + p.date : "") + ", and I'm glad you reached out.",
    "",
    "I reply to every enquiry personally, usually within 24 hours. Until then, my brochure has the way I work, what coverage looks like and how booking a date goes:",
    brochure,
    "",
    "If it's easier to talk, you can also reach me on WhatsApp:",
    wa,
    "",
    "Looking forward to hearing more about your day.",
    "",
    "Warmly,",
    OWNER_NAME,
    "Moments by Ganesh Partheeban \u00B7 Chennai, available across India",
    SITE_URL,
  ].join("\n");
  MailApp.sendEmail(email, "Thank you, I'll be in touch within a day", body, {
    name: OWNER_NAME,
    replyTo: _cfg("NOTIFY_EMAIL"),
  });
}

/* ---------- shoot brief (/brief on the site) ---------- */

const BRIEF_SHEET = "Briefs";
/** Column header, form field, label used in both emails. */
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
  ["Add-ons", "addons", "Add-ons (change the price)"],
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
  .concat(["Source page", "Locale", "UTM source", "UTM medium", "UTM campaign", "User agent", "Copy sent", "Quote sent", "Owner notes"]);

function _handleBrief(p, now) {
  // The brief is known by its context, e.g. "Mehendi \u00B7 Shivansh Rao \u00B7 26 Jan 2027"; nobody has to quote a code.
  let ref = _briefTitle(p);
  const addr = String(p.email || "").trim().toLowerCase();
  const notify = _allow("owner", OWNER_MAILS_PER_HOUR, 3600) && _allow("brief:" + addr, BRIEFS_PER_ADDRESS, 86400);
  let sheetError = "";
  const values = { "Status": notify ? "New" : "Rate-limited", "Source page": p.page, "Locale": p.locale,
    "UTM source": p.utm_source, "UTM medium": p.utm_medium, "UTM campaign": p.utm_campaign, "User agent": p.userAgent };
  BRIEF_FIELDS.forEach(function (f) { values[f[0]] = p[f[1]]; });
  try {
    const sheet = _openBriefSheet();
    const idx = _headerIndex(sheet);
    // Same person, same event, same date sent again: "... \u00B7 2", so the copy link finds the right row.
    if (idx["Ref"] !== undefined && sheet.getLastRow() >= 2) {
      const taken = sheet.getRange(2, idx["Ref"] + 1, sheet.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); });
      const base = ref;
      for (let n = 2; taken.indexOf(ref) >= 0; n++) ref = base + " \u00B7 " + n;
    }
    values["Ref"] = ref;
    const row = new Array(sheet.getLastColumn()).fill("");
    Object.keys(values).forEach(function (h) { if (idx[h] !== undefined) row[idx[h]] = values[h] || ""; });
    // Store answers as text so "2027-01-26" and "16:00" are not turned into dates; the timestamp stays a real date.
    const rowNo = sheet.getLastRow() + 1;
    sheet.getRange(rowNo, 1, 1, row.length).setNumberFormat("@").setValues([row]);
    if (idx["Timestamp"] !== undefined) sheet.getRange(rowNo, idx["Timestamp"] + 1).setNumberFormat("dd/MM/yyyy HH:mm").setValue(now);
  } catch (err) {
    sheetError = String(err);
    console.error("brief sheet write failed: " + err);
  }

  if (notify) {
    try {
      const first = String(p.name || "there").split(" ")[0];
      const wa = _waLink(p.phone, "Hi " + first + ", this is Ganesh Partheeban. I have your brief for the " + _briefEvent(p) +
        (p.date ? " on " + _niceDate(p.date) : "") + " and I'm putting the quote together.");
      const lines = sheetError
        ? ["NOT SAVED TO THE SHEET: " + sheetError + "  (check SHEET_ID in Script properties).",
           "The copy link needs the sheet row, so forward these answers to the client yourself.", "", _briefLines(p, now)]
        : ["Check the answers, then send the client their copy with one click:", _copyLink(ref), "", _briefLines(p, now)];
      if (wa) lines.push("", "WhatsApp the client: " + wa);
      MailApp.sendEmail(_cfg("NOTIFY_EMAIL"), "Shoot brief \u00B7 " + ref,
        lines.join("\n"), /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr) ? { replyTo: addr } : {});
    } catch (err) { console.error("brief notify failed: " + err); }
  }
  return _json({ ok: true, ref: ref });
}

/** Key for the owner's copy link: nobody can forge it without the form token. */
function _copyKey(ref) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, ref + ":" + _cfg("FORM_TOKEN"), Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ("0" + ((b + 256) % 256).toString(16)).slice(-2); }).join("").slice(0, 20);
}
function _copyLink(ref) {
  return ScriptApp.getService().getUrl() + "?action=copy&ref=" + encodeURIComponent(ref) + "&key=" + _copyKey(ref);
}

/** Owner-triggered: email the client the answers from the Briefs row with this ref. */
function _sendBriefCopy(ref) {
  const sheet = _openBriefSheet();
  const idx = _headerIndex(sheet);
  const last = sheet.getLastRow();
  if (last < 2 || idx["Ref"] === undefined) throw new Error("no briefs yet");
  const refs = sheet.getRange(2, idx["Ref"] + 1, last - 1, 1).getValues();
  let rowNo = -1;
  for (let i = refs.length - 1; i >= 0; i--) { if (String(refs[i][0]) === ref) { rowNo = i + 2; break; } }
  if (rowNo < 0) throw new Error("brief " + ref + " not found");
  const row = sheet.getRange(rowNo, 1, 1, sheet.getLastColumn()).getValues()[0];
  const p = {};
  BRIEF_FIELDS.forEach(function (f) { p[f[1]] = idx[f[0]] === undefined ? "" : row[idx[f[0]]]; });
  const email = String(p.email || "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("the brief has no valid email");
  const when = row[idx["Timestamp"]];
  const first = String(p.name || "").split(" ")[0] || "there";
  const shoot = _briefEvent(p) + (p.date ? " on " + _niceDate(p.date) : "");
  // A contextual subject keeps every reply in one Gmail conversation, so no reference is needed.
  MailApp.sendEmail(email, "Your " + shoot + " \u00B7 Moments by Ganesh Partheeban",
    ["Hi " + first + ",", "", "Thank you for sharing the details of your " + shoot + ". This is what we'll work from; I'll follow up with your quote.",
     "If anything changes, just reply to this email.", "", _briefLines(p, when instanceof Date ? when : new Date()), "",
     "Terms & how I work: " + SITE_URL + "/terms", "", "Warmly,", OWNER_NAME, SITE_URL].join("\n"),
    { name: OWNER_NAME, replyTo: _cfg("NOTIFY_EMAIL") });
  if (idx["Copy sent"] !== undefined) sheet.getRange(rowNo, idx["Copy sent"] + 1).setValue(new Date());
  return "Copy of " + _esc(ref) + " sent to " + _esc(email) + ".";
}

function _esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function _html(msg) {
  return HtmlService.createHtmlOutput('<p style="font:17px/1.5 system-ui, sans-serif; padding: 32px; max-width: 40rem">' + msg + "</p>");
}

/** "Mehendi", or what the client typed for "Other". */
function _briefEvent(p) {
  const e = String(p.eventType || "").trim();
  const other = String(p.eventOther || "").trim();
  return ((e === "Other" || !e) && other ? other : e || "shoot").slice(0, 40);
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
  return [_briefEvent(p), name, _niceDate(p.date)].filter(function (x) { return x; }).join(" \u00B7 ");
}

/** The answers, one per line, identical in the owner's and the client's email. */
function _briefLines(p, when) {
  const lines = ["Received: " + Utilities.formatDate(when, TZ, "d MMM yyyy, h:mm a") + " IST", ""];
  BRIEF_FIELDS.forEach(function (f) {
    const raw = p[f[1]];
    const v = raw instanceof Date ? Utilities.formatDate(raw, TZ, "d MMM yyyy") : String(raw || "").trim();
    if (!v) return;
    lines.push(v.indexOf("\n") >= 0 ? f[2] + ":\n  " + v.split("\n").join("\n  ") : f[2] + ": " + v);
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
  const sheet = _openSheet();
  const last = sheet.getLastRow();
  if (last < 2) return;
  const idx = _headerIndex(sheet);
  const data = sheet.getRange(2, 1, last - 1, sheet.getLastColumn()).getValues();
  const now = new Date();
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
  if (!due.length) return;
  const lines = due.map(function (r) {
    const ts = r[idx["Timestamp"]];
    const when = ts instanceof Date ? Utilities.formatDate(ts, TZ, "d MMM") : "";
    const phone = r[idx["Phone"]];
    const wa = phone ? " \u00B7 " + _waLink(phone, "Hi " + String(r[idx["Name"]] || "").split(" ")[0] + ", this is Ganesh Partheeban, following up on your enquiry.") : "";
    return "- " + (r[idx["Name"]] || "?") + " \u00B7 " + (r[idx["EventType"]] || "") + " \u00B7 " +
      (r[idx["Date"]] || "no date") + " \u00B7 " + (r[idx["City/Location"]] || "") +
      " \u00B7 " + r[idx["Status"]] + " \u00B7 received " + when + " \u00B7 " + (r[idx["Email"]] || "") + wa;
  });
  MailApp.sendEmail(
    _cfg("NOTIFY_EMAIL"),
    "Follow-up digest \u00B7 " + due.length + " lead" + (due.length === 1 ? "" : "s") + " waiting",
    "Leads that are New or past their follow-up date:\n\n" + lines.join("\n") +
      "\n\nUpdate the Status column (Contacted, Quoted, Booked, Closed, Lost) to take a lead off this list."
  );
}

function _json(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
