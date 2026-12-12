import {
  type Ask,
  BASE_HOURS,
  MIN_NOTICE_HOURS,
  OWNER_PHONE,
  askedEarlier,
  cleanAsks,
  hoursLabel,
  hoursUntil,
  istDate,
} from "./booking";

/**
 * The shoot brief (/brief): per-event options, the form's shape, validation,
 * the on-device draft and the payload posted to the Apps Script. No React and
 * no browser APIs except in the draft helpers, so the rules are easy to test.
 */

export const EVENTS = [
  "Mehendi",
  "Haldi",
  "Sangeet",
  "Engagement",
  "Wedding",
  "Reception",
  "Family function",
  "Concert / show",
  "Portraits",
  "Other",
] as const;
export type EventName = (typeof EVENTS)[number];

// Extra hours are not an add-on: the hours question asks for them (the base covers 3).
export type AddonKey = "groups" | "portraits" | "second" | "outstation" | "other";
export type Addon = { key: AddonKey; label: string; note: string };
const ADDON_KEYS: AddonKey[] = ["groups", "portraits", "second", "outstation", "other"];

/** Everything beyond the base package. Each one changes the price. */
const ADDON_BASE: Record<AddonKey, Omit<Addon, "key">> = {
  groups: {
    label: "Group & family portraits",
    note: "Posed. Needs a different lens and time set aside.",
  },
  portraits: { label: "Directed couple portraits", note: "A short, guided session on the day." },
  second: { label: "Second photographer", note: "A second person with me." },
  outstation: { label: "Outstation travel", note: "Outside Chennai: travel and stay at cost." },
  other: { label: "Something else", note: "Describe it below." },
};

/** What the form offers for one kind of event. */
export type Profile = {
  settings: string[];
  hours: string[];
  guestsLabel: string;
  guestsAsk: string;
  guests: string[];
  focusLabel: string;
  focusAsk: string;
  focus: string[];
  addons: Addon[];
  mustHint: string;
  startLabel: string;
  /** What the base package is, for this event. */
  base: string;
};

const pick = (
  keys: AddonKey[],
  over: Partial<Record<AddonKey, Partial<Omit<Addon, "key">>>> = {},
): Addon[] => keys.map((key) => ({ key, ...ADDON_BASE[key], ...over[key] }));

const GUESTS = ["Under 50", "50 to 150", "150 to 300", "300+"];
const BASE: Profile = {
  settings: ["Home", "Hall", "Temple", "Outdoor", "Other"],
  hours: ["3", "4", "5", "6", "8"],
  guestsLabel: "Guests",
  guestsAsk: "Roughly how many guests?",
  guests: GUESTS,
  focusLabel: "Focus",
  focusAsk: "Pick what the photographs should focus on.",
  focus: ["The main moments", "Everyone and everything"],
  addons: pick(ADDON_KEYS),
  mustHint: "The moment you'd hate to miss\nA photo with the grandparents",
  startLabel: "Coverage starts at",
  base: "candid coverage by me, alone, for up to 3 hours. Each extra hour is charged.",
};

export const PROFILES: Record<EventName, Profile> = {
  Mehendi: {
    ...BASE,
    settings: ["Home", "Hall", "Outdoor", "Other"],
    hours: ["3", "4", "5", "6"],
    focus: ["The bride and her mehendi", "Family and friends too", "Everyone and everything"],
    addons: pick(ADDON_KEYS, {
      portraits: {
        label: "Directed bridal portraits",
        note: "A short, guided session with the bride.",
      },
    }),
    mustHint: "The bride's hands, close up\nGrandmother with the bride",
  },
  Haldi: {
    ...BASE,
    settings: ["Home", "Hall", "Outdoor", "Other"],
    hours: ["3", "4", "5"],
    focus: ["The haldi ritual", "Family and friends too", "Everyone and everything"],
    addons: pick(["groups", "second", "outstation", "other"]),
    mustHint: "The first touch of turmeric\nCousins joining in",
  },
  Sangeet: {
    ...BASE,
    settings: ["Home", "Hall", "Outdoor", "Other"],
    hours: ["3", "4", "5", "6", "8"],
    focus: ["The performances", "Performances and the guests", "Everyone and everything"],
    addons: pick(["groups", "second", "outstation", "other"]),
    mustHint: "The couple's dance\nThe family performance",
  },
  Engagement: {
    ...BASE,
    hours: ["3", "4", "5", "6"],
    focus: [
      "The couple and the ring exchange",
      "Family and friends too",
      "Everyone and everything",
    ],
    mustHint: "The ring exchange\nBoth families together",
  },
  Wedding: {
    ...BASE,
    settings: ["Hall", "Temple", "Home", "Outdoor", "Other"],
    hours: ["3", "4", "5", "6", "8"],
    focus: ["The couple and the rituals", "Family and friends too", "Everyone and everything"],
    mustHint: "Kanyadaanam\nThe thali moment\nThe grandparents' blessings",
  },
  Reception: {
    ...BASE,
    settings: ["Hall", "Outdoor", "Home", "Other"],
    hours: ["3", "4", "5", "6"],
    focus: ["The couple on stage", "The couple and the guests", "Everyone and everything"],
    addons: pick(ADDON_KEYS, {
      groups: {
        label: "Stage photos with families",
        note: "Posed, family by family. Needs time set aside.",
      },
    }),
    mustHint: "The couple's entry\nThe cake cutting",
  },
  "Family function": {
    ...BASE,
    hours: ["3", "4", "5", "6"],
    focus: ["The ritual or the main moment", "Everyone and everything"],
    addons: pick(["groups", "second", "outstation", "other"]),
    mustHint: "The ritual itself\nThe whole family together",
  },
  "Concert / show": {
    ...BASE,
    settings: ["Auditorium", "Club or bar", "Outdoor", "Other"],
    hours: ["3", "4", "5", "6", "8"],
    guestsLabel: "Audience",
    guestsAsk: "Roughly how big is the audience?",
    focus: ["The performers on stage", "Stage, crowd and backstage"],
    addons: pick(["groups", "second", "outstation", "other"], {
      groups: { label: "Band or cast group photos", note: "Posed, before or after the show." },
    }),
    mustHint: "The headliner's entry\nThe encore",
  },
  Portraits: {
    ...BASE,
    settings: ["Outdoor", "Home", "Other"],
    hours: ["3", "4"],
    guestsLabel: "People in the photos",
    guestsAsk: "How many people will be in the photos?",
    guests: ["1", "2", "3 to 5", "6+"],
    focusLabel: "Style",
    focusAsk: "Pick a style.",
    focus: ["Natural and candid", "Directed and posed", "A mix of both"],
    addons: pick(["outstation", "other"]),
    mustHint: "A few frames by the window\nOne with the dog",
    startLabel: "Session starts at",
    base: "a portrait session with me, alone, for up to 3 hours. Each extra hour is charged.",
  },
  Other: BASE,
};

export const profileFor = (event: EventName | ""): Profile => (event ? PROFILES[event] : BASE);

/** Budget ranges, the same as the contact form's; coverage starts at ₹15,000. */
export const BUDGETS = [
  "₹15,000 to ₹25,000",
  "₹25,000 to ₹50,000",
  "₹50,000 to ₹1,00,000",
  "Above ₹1,00,000",
  "Not sure yet",
] as const;

export type BriefForm = {
  event: EventName | "";
  eventOther: string;
  name: string;
  email: string;
  phone: string;
  date: string;
  startTime: string;
  venue: string;
  mapsUrl: string;
  city: string;
  setting: string;
  hours: string;
  guests: string;
  focus: string;
  addons: AddonKey[];
  addonOther: string;
  budget: string;
  noPhoto: string;
  privateEvent: boolean;
  mustHaves: string;
  contactName: string;
  contactPhone: string;
  notes: string;
  agree: boolean;
};
export type FieldKey = keyof BriefForm;

export const EMPTY_BRIEF: BriefForm = {
  event: "",
  eventOther: "",
  name: "",
  email: "",
  phone: "",
  date: "",
  startTime: "",
  venue: "",
  mapsUrl: "",
  city: "Chennai",
  setting: "",
  hours: "",
  guests: "",
  focus: "",
  addons: [],
  addonOther: "",
  budget: "",
  noPhoto: "",
  privateEvent: false,
  mustHaves: "",
  contactName: "",
  contactPhone: "",
  notes: "",
  agree: false,
};

/** Switch the event, keeping only the choices the new event still offers. */
export function withEvent(f: BriefForm, event: EventName): BriefForm {
  const p = PROFILES[event];
  const keep = (v: string, list: string[]) => (list.includes(v) ? v : "");
  return {
    ...f,
    event,
    setting: keep(f.setting, p.settings),
    hours: keep(f.hours, p.hours),
    guests: keep(f.guests, p.guests),
    focus: keep(f.focus, p.focus),
    addons: f.addons.filter((k) => p.addons.some((a) => a.key === k)),
  };
}

export const MAX_MUST_HAVES = 10;
export const mustHaveLines = (v: string) =>
  v
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/** Indian mobile (with or without +91 / 0), or any number written with its country code. */
export function phoneOk(v: string): boolean {
  const s = v.replace(/[\s().-]/g, "");
  return /^(\+?91|0)?[6-9]\d{9}$/.test(s) || /^\+\d{8,15}$/.test(s);
}
export const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(v.trim());

/** Maps' Share often copies the place name with the link; keep just the link. */
export function extractUrl(v: string): string {
  const m = v.match(/https?:\/\/[^\s<>"]+/);
  return m ? m[0].replace(/[),.;]+$/, "") : v.trim();
}
export function mapsOk(v: string): boolean {
  if (!v.trim()) return true;
  let u: URL;
  try {
    u = new URL(extractUrl(v));
  } catch {
    return false;
  }
  const h = u.hostname.toLowerCase();
  if (h === "maps.app.goo.gl") return true;
  if (h === "goo.gl" && u.pathname.startsWith("/maps")) return true;
  if (h === "g.co" && u.pathname.startsWith("/kgs")) return true;
  // Google's own domains only: google.com, google.co.in, google.com.au and the like.
  const google = /^google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/;
  if (h.startsWith("maps.")) return google.test(h.slice(5));
  return google.test(h.replace(/^www\./, "")) && u.pathname.startsWith("/maps");
}

/** Today in India as YYYY-MM-DD: bookings follow India time wherever the client is. */
export const todayIso = (d: Date = new Date()): string => istDate(d);

/** Field order on the page: the first error in this order gets the focus. */
export const FIELD_ORDER: FieldKey[] = [
  "event",
  "eventOther",
  "date",
  "startTime",
  "venue",
  "mapsUrl",
  "city",
  "setting",
  "name",
  "email",
  "phone",
  "hours",
  "guests",
  "focus",
  "addonOther",
  "budget",
  "mustHaves",
  "contactName",
  "contactPhone",
  "agree",
];

export type Errors = Partial<Record<FieldKey, string>>;

/** Every problem with the form, as one short, polite sentence per field. */
/**
 * `from` is when the client first asked for this date (`askedAt`): the 16 hours count from it,
 * as in the script. It defaults to `now`. `null` (not known) doesn't block a start time: the
 * note under the date asks them to call, and the script flags a start that's too soon.
 */
export function validateBrief(
  f: BriefForm,
  today: string,
  now: Date = new Date(),
  from: Date | null = now,
): Errors {
  const e: Errors = {};
  const p = profileFor(f.event);
  const blank = (v: string) => !v.trim();
  if (!f.event) e.event = "Pick the event.";
  if (f.event === "Other" && blank(f.eventOther)) e.eventOther = "Tell me what the event is.";
  if (f.name.trim().length < 2) e.name = "Your name, please.";
  if (blank(f.email)) e.email = "Your email, please.";
  else if (!emailOk(f.email)) e.email = "That email doesn't look right.";
  if (blank(f.phone)) e.phone = "Your WhatsApp number, please.";
  else if (!phoneOk(f.phone))
    e.phone = "Enter a 10-digit mobile number, or include the country code.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) e.date = "Pick the date.";
  else if (f.date < today) e.date = "That date has already passed.";
  else if (f.date === today) e.date = "Same-day bookings aren't possible. Pick tomorrow or later.";
  if (!/^\d{2}:\d{2}/.test(f.startTime)) e.startTime = "When should I start?";
  else if (
    from &&
    !e.date &&
    /^\d{4}-\d{2}-\d{2}$/.test(f.date) &&
    hoursUntil(f.date, f.startTime, from) < MIN_NOTICE_HOURS
  )
    e.startTime = `That's less than ${MIN_NOTICE_HOURS} hours ${askedEarlier(from, now) ? "after you got in touch" : "from now"}. For something this soon, call or WhatsApp me on ${OWNER_PHONE}.`;
  if (f.venue.trim().length < 3) e.venue = "The venue's name and area, please.";
  if (!mapsOk(f.mapsUrl)) e.mapsUrl = "Paste a Google Maps link, or leave this empty.";
  if (blank(f.city)) e.city = "Which city?";
  // The choices below depend on the event, so they are only asked once it is picked.
  if (f.event) {
    if (!p.settings.includes(f.setting)) e.setting = "Pick the setting.";
    if (!p.hours.includes(f.hours)) e.hours = "How many hours of coverage?";
    if (!p.guests.includes(f.guests)) e.guests = p.guestsAsk;
    if (!p.focus.includes(f.focus)) e.focus = p.focusAsk;
  }
  if (f.addons.includes("other") && blank(f.addonOther)) e.addonOther = "Describe the add-on.";
  if (mustHaveLines(f.mustHaves).length > MAX_MUST_HAVES)
    e.mustHaves = "Keep it to ten, most important first.";
  if (blank(f.contactName)) e.contactName = "Who's the point of contact on the day?";
  if (blank(f.contactPhone)) e.contactPhone = "Their number, please.";
  else if (!phoneOk(f.contactPhone))
    e.contactPhone = "Enter a 10-digit mobile number, or include the country code.";
  if (!f.agree) e.agree = "Please confirm you've read the terms.";
  return e;
}

/** Field names and values posted to the Apps Script (it reads these exact names). */
export function briefPayload(f: BriefForm): Record<string, string> {
  const p = profileFor(f.event);
  return {
    name: f.name.trim(),
    email: f.email.trim(),
    phone: f.phone.trim(),
    eventType: f.event,
    eventOther: f.event === "Other" ? f.eventOther.trim() : "",
    date: f.date,
    startTime: f.startTime,
    venue: f.venue.trim(),
    mapsUrl: f.mapsUrl.trim() ? extractUrl(f.mapsUrl) : "",
    city: f.city.trim(),
    setting: f.setting,
    hours: f.hours,
    guests: f.guests,
    focus: f.focus,
    addons: p.addons
      .filter((a) => f.addons.includes(a.key))
      .map((a) => a.label)
      .join(", "),
    addonOther: f.addons.includes("other") ? f.addonOther.trim() : "",
    budget: f.budget,
    noPhoto: f.noPhoto.trim(),
    privateEvent: f.privateEvent ? "Yes" : "No",
    mustHaves: mustHaveLines(f.mustHaves).join("\n"),
    contactName: f.contactName.trim(),
    contactPhone: f.contactPhone.trim(),
    notes: f.notes.trim(),
    agree: "Yes",
  };
}

// ---- prefill from the enquiry (the link in the instant reply) ----

/**
 * The link's enquiry reference and key, when both look right. `s` is set when the owner has
 * re-issued the link (a corrected email), which retires the older links.
 */
export function enquiryLink(search: string): { e: string; k: string; s: string } | null {
  const q = new URLSearchParams(search);
  const e = q.get("e") ?? "";
  const k = q.get("k") ?? "";
  const s = q.get("s") ?? "";
  if (s && !/^[a-f0-9]{8}$/.test(s)) return null;
  return /^[a-f0-9]{16}$/.test(e) && /^[a-f0-9]{24}$/.test(k) ? { e, k, s } : null;
}

/**
 * What the Apps Script returns for a link: `ok` says the link is genuine (the form opens),
 * `bad` that it isn't (the only answer that keeps the form closed), `found` that the enquiry
 * behind it was found, `busy` that the check couldn't run, `threaded` that the enquiry has
 * an email thread the quote will join.
 */
export type Prefill = {
  ok?: boolean;
  bad?: boolean;
  found?: boolean;
  busy?: boolean;
  threaded?: boolean;
  name?: string;
  email?: string;
  phone?: string;
  eventType?: string;
  date?: string;
  startTime?: string;
  hours?: string;
  venue?: string;
  mapsUrl?: string;
  city?: string;
  budget?: string;
  notes?: string;
  /** When they first asked for each date, for the next-day price and the 16-hour rule. */
  asks?: Ask[];
};

/** The contact form's event types, as brief events. */
const ENQUIRY_EVENTS: Record<string, EventName> = {
  wedding: "Wedding",
  reception: "Reception",
  engagement: "Engagement",
  "family / cultural": "Family function",
  "event / concert / show": "Concert / show",
};

/** An enquiry's event as a brief event; anything else becomes "Other" with its own words. */
export function eventFromText(v: string): { event: EventName | ""; other: string } {
  const t = v.trim().replace(/\s+/g, " ");
  const low = t.toLowerCase();
  if (!t) return { event: "", other: "" };
  const own = EVENTS.find((e) => e.toLowerCase() === low);
  if (own) return { event: own, other: "" };
  if (ENQUIRY_EVENTS[low]) return { event: ENQUIRY_EVENTS[low], other: "" };
  return { event: "Other", other: t.slice(0, 80) };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAYS =
  "(sun|sunday|mon|monday|tue|tues|tuesday|wed|weds|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday)";
const WEEKDAY_FIRST = new RegExp(`^${WEEKDAYS}\\.?,? (.+)$`);
const WEEKDAY_LAST = new RegExp(`^(.+?),? \\(?${WEEKDAYS}\\)?\\.?$`);

/**
 * A typed date ("18 Oct 2027", "October 18, 2027", "18/10/2027", "2027-10-18", "Mon 18 Oct 2027",
 * "18th Oct 2027 (Monday)") as YYYY-MM-DD, or "". A weekday that doesn't fit the date makes it
 * unreadable. apps-script/Code.gs reads dates the same way.
 */
export function parseLooseDate(v: string): string {
  let t = v.trim().toLowerCase().replace(/\s+/g, " ");
  let wd = "";
  let x: RegExpExecArray | null;
  if ((x = WEEKDAY_FIRST.exec(t))) [wd, t] = [x[1], x[2]];
  else if ((x = WEEKDAY_LAST.exec(t))) [t, wd] = [x[1], x[2]];
  const iso = parseDateOnly(t);
  if (!iso || !wd) return iso;
  const day = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][
    new Date(`${iso}T00:00:00Z`).getUTCDay()
  ];
  return day === wd.slice(0, 3) ? iso : "";
}

/** The date part of `parseLooseDate`: lower-case text with no weekday. */
function parseDateOnly(t: string): string {
  let y = 0,
    m = 0,
    d = 0,
    x: RegExpExecArray | null;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t))) [d, m, y] = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)\.?,? (\d{4})$/.exec(t)))
    [d, m, y] = [+x[1], MONTHS.indexOf(x[2].slice(0, 3)) + 1, +x[3]];
  else if ((x = /^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/.exec(t)))
    [m, d, y] = [MONTHS.indexOf(x[1].slice(0, 3)) + 1, +x[2], +x[3]];
  else return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (m < 1 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d)
    return "";
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Hours in the brief's own spelling: the base covers 3, so "1" and "2" read as "3", and a
 * "Full day" (from older links and drafts) reads as "8".
 */
export function hoursFrom(v: string): string {
  const t = v.trim().toLowerCase();
  if (/^full( |-)?day$/.test(t)) return "8";
  const n = /^(\d{1,2})(?: ?(?:hours?|hrs?|h))?$/.exec(t);
  if (!n) return "";
  return String(Math.max(BASE_HOURS, Number(n[1])));
}

/**
 * Fill only what is still empty (the default city counts as empty). Choices that depend on the
 * event are kept only when the event offers them; a date that can't be used comes back as a hint.
 */
export function mergePrefill(
  f: BriefForm,
  d: Prefill,
  today: string,
): { form: BriefForm; dateHint: string } {
  const val = (v: string | undefined, n: number) => (v ?? "").trim().slice(0, n);
  const fill = (cur: string, v: string | undefined, n: number, blank = "") =>
    cur.trim() && cur !== blank ? cur : val(v, n) || cur;
  let next: BriefForm = {
    ...f,
    name: fill(f.name, d.name, 100),
    email: fill(f.email, d.email, 120),
    phone: fill(f.phone, d.phone, 20),
    venue: fill(f.venue, d.venue, 200),
    city: fill(f.city, d.city, 80, EMPTY_BRIEF.city),
    notes: fill(f.notes, d.notes, 2000),
  };
  const maps = val(d.mapsUrl, 500);
  if (!next.mapsUrl.trim() && maps && mapsOk(maps)) next = { ...next, mapsUrl: extractUrl(maps) };
  const time = val(d.startTime, 5);
  if (!next.startTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    next = { ...next, startTime: time };
  const budget = val(d.budget, 40);
  if (!next.budget && (BUDGETS as readonly string[]).includes(budget)) next = { ...next, budget };

  let dateHint = "";
  const typed = val(d.date, 60).replace(/[\r\n]+/g, " ");
  if (!next.date && typed) {
    const iso = parseLooseDate(typed);
    // Today can't be booked, so it stays a hint like any date that can't be used.
    if (iso && iso > today) next = { ...next, date: iso };
    else dateHint = typed;
  }

  const ev = eventFromText(val(d.eventType, 80));
  if (!next.event && ev.event) {
    next = withEvent(next, ev.event);
    if (ev.event === "Other" && !next.eventOther.trim()) next = { ...next, eventOther: ev.other };
  }
  const hours = hoursFrom(val(d.hours, 20));
  if (!next.hours && hours && profileFor(next.event).hours.includes(hours))
    next = { ...next, hours };
  return { form: next, dateHint };
}

// ---- on-device draft ----

/** One draft per link, so two enquiries on one device never mix. */
export const draftKey = (e: string) => `rms-brief-draft-v2:${e}`;
const OLD_DRAFT_KEY = "rms-brief-draft-v1";

/** Only well-typed known fields survive, so an old or tampered draft can't break the form. */
export function cleanDraft(raw: unknown): Partial<BriefForm> {
  if (!raw || typeof raw !== "object") return {};
  const o = raw as Record<string, unknown>;
  const out: Partial<BriefForm> = {};
  // Before the hours chips showed extra hours, "Extra hours" was an add-on: one more hour.
  const extraHour = Array.isArray(o.addons) && o.addons.includes("extraHours");
  for (const k of Object.keys(EMPTY_BRIEF) as FieldKey[]) {
    const v = o[k];
    if (k === "addons") {
      if (Array.isArray(v))
        out.addons = v.filter((x): x is AddonKey => ADDON_KEYS.includes(x as AddonKey));
    } else if (k === "event") {
      if (v === "" || (EVENTS as readonly unknown[]).includes(v)) out.event = v as EventName | "";
    } else if (typeof v === typeof EMPTY_BRIEF[k]) {
      (out as Record<string, unknown>)[k] = typeof v === "string" ? v.slice(0, 2000) : v;
    }
  }
  // Drafts from before the base covered 3 hours ("2", "Full day") move to today's choices.
  if (out.hours) out.hours = hoursFrom(out.hours);
  // The old "Extra hours" add-on counted only when no extra hour was picked, as one hour.
  if (extraHour && out.hours === String(BASE_HOURS)) out.hours = String(BASE_HOURS + 1);
  return out;
}

/**
 * What a device remembers for one link: the form as the client left it, and the form as the
 * link alone filled it in (`base`). Only fields that differ from `base` are the client's own;
 * the rest is filled in afresh on each visit, so the owner's later corrections show up.
 * `old` marks a draft from before drafts were kept per link.
 */
export type Draft = {
  form: Partial<BriefForm>;
  base: Partial<BriefForm>;
  /** When they first asked for each date, from the last check that answered; null if none did. */
  asks: Ask[] | null;
  old?: boolean;
};

export function loadDraft(e: string): Draft | null {
  try {
    const t = localStorage.getItem(draftKey(e));
    if (t) {
      const o = JSON.parse(t) as { form?: unknown; base?: unknown; asks?: unknown } | null;
      return { form: cleanDraft(o?.form), base: cleanDraft(o?.base), asks: cleanAsks(o?.asks) };
    }
    const old = localStorage.getItem(OLD_DRAFT_KEY);
    return old ? { form: cleanDraft(JSON.parse(old)), base: {}, asks: null, old: true } : null;
  } catch {
    return null;
  }
}

/** The draft from before drafts were kept per link, once it has been taken over. */
export function dropOldDraft() {
  try {
    localStorage.removeItem(OLD_DRAFT_KEY);
  } catch {
    // Nothing to drop.
  }
}

/**
 * The client's own changes from `draft`, on top of what the link fills in now (`base`).
 * `own`: some of their answers are on the form. `lost`: their picks the event no longer
 * offers (I changed the event since), which give way to what the link fills in now.
 */
export function applyDraft(
  draft: Draft | null,
  base: BriefForm,
): { form: BriefForm; own: boolean; lost: string[] } {
  if (!draft) return { form: base, own: false, lost: [] };
  const was: BriefForm = { ...EMPTY_BRIEF, ...draft.base };
  const saved: BriefForm = { ...EMPTY_BRIEF, ...draft.form };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const keys = Object.keys(EMPTY_BRIEF) as FieldKey[];
  const mine = keys.filter((k) => !same(saved[k], was[k]));
  let form: BriefForm = { ...base };
  for (const k of mine) form = { ...form, [k]: saved[k] } as BriefForm;
  const lost: string[] = [];
  const ev = form.event;
  if (ev) {
    const p = PROFILES[ev];
    const offers = { setting: p.settings, hours: p.hours, guests: p.guests, focus: p.focus };
    for (const k of Object.keys(offers) as (keyof typeof offers)[]) {
      const v = saved[k];
      if (mine.includes(k) && v && !offers[k].includes(v)) {
        lost.push(k === "hours" ? hoursLabel(v) : v);
        form = { ...form, [k]: base[k] };
      }
    }
    if (mine.includes("addons")) {
      const before = profileFor(saved.event || was.event);
      for (const a of saved.addons) {
        if (!p.addons.some((x) => x.key === a)) {
          lost.push(before.addons.find((x) => x.key === a)?.label ?? ADDON_BASE[a].label);
        }
      }
    }
    form = withEvent(form, ev);
  }
  // Only what is still on the form counts as theirs.
  const own = mine.some((k) => same(form[k], saved[k]));
  return { form, own, lost };
}

export function saveDraft(e: string, form: BriefForm, base: BriefForm, asks: Ask[] | null) {
  try {
    localStorage.setItem(draftKey(e), JSON.stringify({ form, base, asks }));
  } catch {
    // Storage blocked or full: the form still works, it just won't be remembered.
  }
}

export function clearDraft(e: string) {
  try {
    localStorage.removeItem(draftKey(e));
  } catch {
    // Nothing to clear.
  }
}

/** After a brief is sent, keep who they are for the next one and clear the event. */
export const keepAfterSend = (f: BriefForm): BriefForm => ({
  ...EMPTY_BRIEF,
  name: f.name,
  email: f.email,
  phone: f.phone,
  city: f.city,
});
