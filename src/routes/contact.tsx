import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  Aperture,
  Camera,
  Film,
  Instagram,
  Mail,
  MapPin,
  ArrowUpRight,
} from "@/components/icons";
import {
  absoluteUrl,
  buildBreadcrumbLD,
  buildFAQLD,
  ldScriptBody,
} from "@/lib/seo";
import { FORM_ENDPOINT, FORM_TOKEN } from "@/lib/form-config";
import { useI18n, translate, type Locale } from "@/lib/i18n";
import { getAttribution, track } from "@/lib/analytics";
import { markEngaged } from "@/lib/engagement";
import {
  MIN_NOTICE_HOURS,
  OWNER_PHONE,
  addDays,
  bookingWindow,
  istDate,
  niceDay,
} from "@/lib/booking";

export const Route = createFileRoute("/contact")({
  head: ({ match }) => {
    const locale = (match.context as { locale: Locale }).locale;
    const tr = (k: string) => translate(locale, k);
    return {
    meta: [
      { title: tr("meta.contact.title") },
      { name: "description", content: tr("meta.contact.desc") },
      { property: "og:title", content: tr("meta.contact.title") },
      { property: "og:description", content: tr("meta.contact.desc") },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: ldScriptBody(buildFAQLD(faqs)),
      } as Record<string, string>,
      {
        type: "application/ld+json",
        children: ldScriptBody(
          buildBreadcrumbLD([
            { name: "Work", url: "/" },
            { name: "Contact", url: "/contact" },
          ]),
        ),
      } as Record<string, string>,
    ],
    };
  },
  component: ContactPage,
});

const faqs = [
  {
    q: "Do you work alone?",
    a: "Yes. I personally handle photography coverage at every event.",
  },
  {
    q: "Do you provide albums or printed photos?",
    a: "No, all deliverables are digital only.",
  },
  {
    q: "How quickly are photos delivered?",
    a: "I prioritise fast turnaround and early sharing whenever possible.",
  },
  {
    q: "Do you travel outside your city?",
    a: "Yes. I accept bookings across India.",
  },
  {
    q: "Are travel and stay included?",
    a: "No. Travel and accommodation are separate from the event pricing.",
  },
  {
    q: "Is pricing hourly?",
    a: "Partly. One price covers up to 3 hours of coverage. If you need longer, each extra hour is added to that price, and your quote shows exactly how many. If the event runs past the hours you booked, the extra time is charged as set out in the terms.",
  },
  {
    q: "How do we lock a date?",
    a: "A quick chat over Instagram or email, then a signed agreement and a booking advance confirms the date on my calendar.",
  },
];

function ContactPage() {
  const { t } = useI18n();
  return (
    <div>
      <section className="mx-auto max-w-[1800px] px-4 pt-12 pb-14 sm:px-6 sm:pt-12 sm:pb-14 md:px-10 md:pt-18 md:pb-20">
        <p className="inline-flex items-center gap-2 font-mono-label text-muted-foreground">
          <Mail className="h-3.5 w-3.5 text-accent" />
          {t("contact.label")}
        </p>
        <h1 className="mt-6 max-w-4xl font-display text-4xl leading-[0.95] tracking-tight text-balance sm:text-5xl md:text-7xl lg:text-8xl xl:text-[7.5rem]">
          {t("contact.headline.l1")}
          <br />
          <em className="not-italic text-accent">
            {t("contact.headline.l2.accent")}
          </em>
          .
        </h1>
        <p className="mt-10 max-w-xl text-lg leading-relaxed text-muted-foreground">
          {t("contact.body")}
        </p>

        <div className="mt-16 grid gap-px border border-border bg-border md:grid-cols-2">
          <a
            href="https://www.instagram.com/ganeshpartheeban/"
            target="_blank"
            rel="noreferrer"
            className="group flex items-baseline justify-between bg-background p-8 transition-colors hover:bg-secondary md:p-12"
          >
            <div>
              <p className="inline-flex items-center gap-2 font-mono-label text-muted-foreground">
                <Instagram className="h-3.5 w-3.5 text-accent" />
                {t("contact.card.fastestReply")}
              </p>
              <p className="mt-4 font-display text-3xl md:text-5xl">
                Instagram DM
              </p>
              <p className="mt-2 text-muted-foreground">@ganeshpartheeban</p>
            </div>
            <ArrowUpRight className="h-6 w-6 text-accent transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </a>
          <a
            href="mailto:ganeshpartheeban@gmail.com"
            className="group flex items-baseline justify-between bg-background p-8 transition-colors hover:bg-secondary md:p-12"
          >
            <div>
              <p className="inline-flex items-center gap-2 font-mono-label text-muted-foreground">
                <Mail className="h-3.5 w-3.5 text-accent" />
                {t("contact.card.fullBriefs")}
              </p>
              <p className="mt-4 font-display text-3xl md:text-5xl">Email</p>
              <p className="mt-2 text-muted-foreground">
                ganeshpartheeban@gmail.com
              </p>
            </div>
            <ArrowUpRight className="h-6 w-6 text-accent transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </a>
        </div>
      </section>

      <BookingEnquiry />

      {/* FAQ */}
      <section className="border-t border-border bg-secondary/55">
        <div className="mx-auto max-w-[1800px] px-4 py-14 sm:px-6 sm:py-14 md:px-10 md:py-20">
        <div className="grid gap-10 md:grid-cols-12 md:gap-12">
          <div className="md:col-span-4">
            <p className="inline-flex items-center gap-2 font-mono-label text-muted-foreground">
              <Film className="h-3.5 w-3.5 text-accent" />
              {t("contact.faq.label")}
            </p>
            <h2 className="mt-6 font-display text-3xl leading-[1.05] tracking-tight text-balance sm:text-4xl md:text-5xl lg:text-6xl">
              {t("contact.faq.title")}
            </h2>
          </div>
          <dl className="space-y-px md:col-span-8">
            {faqs.map((f, i) => (
              <div
                key={i}
                className="grid gap-3 border-b border-border py-8 md:grid-cols-12 md:gap-8"
              >
                <dt className="font-display text-xl leading-tight md:col-span-5 md:text-2xl">
                  {f.q}
                </dt>
                <dd className="text-muted-foreground md:col-span-7">{f.a}</dd>
              </div>
            ))}
          </dl>
        </div>
        </div>
      </section>
    </div>
  );
}

const FOUND_VIA = [
  { value: "Instagram", key: "contact.form.foundVia.instagram" },
  { value: "Google search", key: "contact.form.foundVia.google" },
  { value: "Google Maps / Business Profile", key: "contact.form.foundVia.maps" },
  { value: "WhatsApp or a friend", key: "contact.form.foundVia.friend" },
  { value: "Wedding marketplace", key: "contact.form.foundVia.marketplace" },
  { value: "Press / Unsplash", key: "contact.form.foundVia.press" },
  { value: "Other", key: "contact.form.foundVia.other" },
] as const;

function CopyEmail({ email }: { email: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = email;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        // nothing more to try
      }
      ta.remove();
    }
    track("email_copy", { page_path: window.location.pathname });
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      onClick={onCopy}
      aria-live="polite"
      className="ml-3 rounded-full border border-background/30 px-3 py-0.5 font-mono-label text-xs text-background/80 transition-colors hover:border-accent hover:text-accent"
    >
      {copied ? t("contact.copied") : t("contact.copyEmail")}
    </button>
  );
}

const EVENT_TYPES = [
  "Wedding",
  "Reception",
  "Engagement",
  "Family / Cultural",
  "Event / Concert / Show",
  "Behind-the-scenes",
] as const;
type EventType = (typeof EVENT_TYPES)[number];

type FormStatus = "idle" | "sending" | "sent" | "error" | "limit";

const SUBMISSIONS_KEY = "rms-enquiry-emails";
const MAX_PER_EMAIL = 5;

function getSubmittedCount(email: string): number {
  try {
    const raw = localStorage.getItem(SUBMISSIONS_KEY);
    const map: Record<string, number> = raw ? JSON.parse(raw) : {};
    return map[email.toLowerCase().trim()] ?? 0;
  } catch {
    return 0;
  }
}

function recordSubmission(email: string) {
  try {
    const raw = localStorage.getItem(SUBMISSIONS_KEY);
    const map: Record<string, number> = raw ? JSON.parse(raw) : {};
    const key = email.toLowerCase().trim();
    map[key] = (map[key] ?? 0) + 1;
    localStorage.setItem(SUBMISSIONS_KEY, JSON.stringify(map));
  } catch {
    // localStorage may be unavailable (private mode, storage quota). Limit
    // becomes server-side-only · acceptable degradation.
  }
}

const LOCATION_TIMEOUT_MS = 4000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (err) => {
        clearTimeout(id);
        reject(err);
      },
    );
  });
}

async function resolveLocation(): Promise<string> {
  const providers: Array<() => Promise<string>> = [
    async () => {
      const r = await fetch("https://ipapi.co/json/");
      const j = await r.json();
      const parts = [j.city, j.region, j.country_name].filter(Boolean);
      return parts.length ? `${parts.join(", ")}${j.ip ? ` (${j.ip})` : ""}` : "";
    },
    async () => {
      const r = await fetch("https://ipwho.is/");
      const j = await r.json();
      if (j && j.success !== false) {
        const parts = [j.city, j.region, j.country].filter(Boolean);
        return parts.length ? `${parts.join(", ")}${j.ip ? ` (${j.ip})` : ""}` : "";
      }
      return "";
    },
    async () => {
      const r = await fetch("https://api.country.is/");
      const j = await r.json();
      return j && j.country ? `${j.country}${j.ip ? ` (${j.ip})` : ""}` : "";
    },
  ];
  for (const p of providers) {
    try {
      const result = await withTimeout(p(), LOCATION_TIMEOUT_MS);
      if (result) return result;
    } catch {
      // try next provider
    }
  }
  return "";
}

/** Budget ranges; coverage starts at ₹15,000, so nothing below it is offered. The value is what the sheet records. */
const BUDGETS = [
  { value: "₹15,000 to ₹25,000", key: "contact.form.budget.1" },
  { value: "₹25,000 to ₹50,000", key: "contact.form.budget.2" },
  { value: "₹50,000 to ₹1,00,000", key: "contact.form.budget.3" },
  { value: "Above ₹1,00,000", key: "contact.form.budget.4" },
  { value: "Not sure yet", key: "contact.form.budget.unsure" },
] as const;

function BookingEnquiry() {
  const { t, locale } = useI18n();
  const [eventType, setEventType] = useState<EventType>("Wedding");
  /** The event date from the calendar (YYYY-MM-DD), or "not fixed yet". */
  const [date, setDate] = useState("");
  const [dateUnsure, setDateUnsure] = useState(false);
  /** Tomorrow and three years out, in India time; set after load so the server can't disagree. */
  const [dateRange, setDateRange] = useState({ min: "", max: "" });
  /** How close the date was when the enquiry went out, for the thank-you note. */
  const [sentSoon, setSentSoon] = useState("");
  const [status, setStatus] = useState<FormStatus>("idle");
  /** Without an email there is no instant reply, so the thank-you note can't promise one. */
  const [sentNoEmail, setSentNoEmail] = useState(false);
  const [budget, setBudget] = useState<string>("");
  const locationRef = useRef<string>("");
  const locationPromiseRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    const set = () => {
      const today = istDate();
      const min = addDays(today, 1);
      setDateRange((r) => (r.min === min ? r : { min, max: addDays(today, 3 * 365) }));
    };
    set();
    // A page left open past midnight in India: the earliest date moves on when the tab is back.
    const onShow = () => {
      if (document.visibilityState === "visible") set();
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("focus", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("focus", onShow);
    };
  }, []);

  // Same-day bookings aren't offered; a close date says what it means for the booking.
  const win = bookingWindow(date);
  const dateNote =
    win.kind === "next-day"
      ? t("contact.form.date.nextDay", { hours: MIN_NOTICE_HOURS, phone: OWNER_PHONE })
      : win.kind === "short"
        ? t("contact.form.date.short", { days: win.days, by: niceDay(win.confirmBy, locale) })
        : win.kind === "today" || win.kind === "past"
          ? t("contact.form.date.invalid")
          : "";

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("eventType");
    if (requested && EVENT_TYPES.includes(requested as EventType)) {
      setEventType(requested as EventType);
    }
    if (window.location.hash === "#booking-enquiry") {
      requestAnimationFrame(() => {
        document
          .getElementById("booking-enquiry")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, []);

  // Defer the geo lookup to first form interaction. This avoids surfacing
  // console errors for blocked geo APIs on the home page (Lighthouse sees
  // those network failures even though we swallow them in code).
  const ensureLocationLookup = () => {
    if (locationPromiseRef.current) return;
    locationPromiseRef.current = resolveLocation()
      .then((loc) => {
        locationRef.current = loc;
      })
      .catch(() => {
        // All providers blocked / offline · submit will go through with empty location.
      });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (status === "sending") return;
    const form = e.currentTarget;
    // The page may have been open since yesterday: check the date against today as it is now.
    const w = bookingWindow(dateUnsure ? "" : date);
    if (w.kind === "today" || w.kind === "past") {
      const today = istDate();
      setDateRange({ min: addDays(today, 1), max: addDays(today, 3 * 365) });
      const input = form.elements.namedItem("date");
      if (input instanceof HTMLInputElement) {
        input.setCustomValidity(t("contact.form.date.invalid"));
        input.reportValidity();
      }
      return;
    }
    const data = new FormData(form);
    const email = String(data.get("email") || "").trim();

    if (getSubmittedCount(email) >= MAX_PER_EMAIL) {
      setStatus("limit");
      return;
    }

    data.set("eventType", eventType);
    data.set("token", FORM_TOKEN);
    data.set("type", "enquiry");
    data.set("source", "contact-form");
    data.set("userAgent", navigator.userAgent);
    for (const [k, v] of Object.entries(getAttribution())) data.set(k, v);

    // If the location lookup is still in flight, wait up to 2s for it.
    if (!locationRef.current && locationPromiseRef.current) {
      try {
        await withTimeout(locationPromiseRef.current, 2000);
      } catch {
        // Location lookup didn't finish in time · send without it.
      }
    }
    data.set("location", locationRef.current);
    data.set("ipLocation", locationRef.current);

    setStatus("sending");
    try {
      await fetch(FORM_ENDPOINT, { method: "POST", body: data, mode: "no-cors" });
      recordSubmission(email);
      track("form_submit", {
        form: "booking",
        found_via: String(data.get("foundVia") || ""),
        event_type: eventType,
        budget: String(data.get("budget") || ""),
        city: String(data.get("city") || ""),
      });
      setSentNoEmail(!email);
      setSentSoon(w.kind);
      setStatus("sent");
      markEngaged();
      form.reset();
      setEventType("Wedding");
      setBudget("");
      setDate("");
      setDateUnsure(false);
    } catch {
      setStatus("error");
    }
  };

  return (
    <section id="booking-enquiry" className="scroll-mt-20 bg-foreground text-background">
      <div className="mx-auto grid max-w-[1800px] gap-10 px-4 py-10 sm:px-6 sm:py-16 md:px-10 md:py-20 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <p className="inline-flex items-center gap-2 font-mono-label text-background/60">
            <Camera className="h-3.5 w-3.5 text-accent" />
            {t("contact.bookingEnquiry.label")}
          </p>
          <h2 className="mt-6 font-display text-4xl leading-[1] tracking-tight text-balance sm:text-5xl md:text-6xl lg:text-7xl">
            {t("contact.bookingEnquiry.headline.before")}{" "}
            <em className="not-italic text-accent">
              {t("contact.bookingEnquiry.headline.accent")}
            </em>
          </h2>
          <p className="mt-8 max-w-md text-background/70">
            {t("contact.bookingEnquiry.body")}
          </p>
          <dl className="mt-12 space-y-6">
            <div>
              <dt className="inline-flex items-center gap-2 font-mono-label text-background/50">
                <Instagram className="h-3.5 w-3.5 text-accent" />
                Instagram
              </dt>
              <dd className="mt-1">
                <a
                  href="https://www.instagram.com/ganeshpartheeban/"
                  target="_blank"
                  rel="noreferrer"
                  className="border-b border-transparent hover:border-accent hover:text-accent"
                >
                  @ganeshpartheeban
                </a>
              </dd>
            </div>
            <div>
              <dt className="inline-flex items-center gap-2 font-mono-label text-background/50">
                <Mail className="h-3.5 w-3.5 text-accent" />
                Email
              </dt>
              <dd className="mt-1">
                <a
                  href="mailto:ganeshpartheeban@gmail.com"
                  className="border-b border-transparent hover:border-accent hover:text-accent"
                >
                  ganeshpartheeban@gmail.com
                </a>
                <CopyEmail email="ganeshpartheeban@gmail.com" />
              </dd>
            </div>
            <div>
              <dt className="inline-flex items-center gap-2 font-mono-label text-background/50">
                <MapPin className="h-3.5 w-3.5 text-accent" />
                {t("contact.bookingEnquiry.basedIn")}
              </dt>
              <dd className="mt-1">{t("contact.bookingEnquiry.basedIn.value")}</dd>
            </div>
          </dl>
          <p className="mt-10 inline-flex items-center gap-2 rounded-full border border-accent/50 bg-accent/10 px-3 py-1 font-mono-label text-xs text-accent">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
            {t("footer.booking.badge")}
          </p>
          <p className="mt-6 font-mono-label text-xs leading-relaxed text-background/50">
            {t("contact.bookingEnquiry.footnote.l1")}
            <br />
            {t("contact.bookingEnquiry.footnote.l2")}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          onFocusCapture={ensureLocationLookup}
          data-track-form="booking"
          className="relative rounded-xs border border-background/25 bg-background/[0.03] p-4 sm:p-6 md:p-10 lg:col-span-7"
        >
          <Field n="01" label={t("contact.form.name")} name="name" placeholder="Sai Karthik" required autoComplete="name" />
          <Field
            n="02"
            label={t("contact.form.phone")}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            pattern="[+0-9][0-9 ()-]{8,18}"
            placeholder="+91 98XXX XXXXX"
            required
          />
          <Field
            n="03"
            label={t("contact.form.email")}
            name="email"
            type="email"
            autoComplete="email"
            placeholder="saikarthik@gmail.com"
          />
          <div className="border-b border-background/25 py-6">
            <label htmlFor="date" className="font-mono-label text-xs text-background/50">
              04 / {t("contact.form.date")}
            </label>
            <input
              id="date"
              name="date"
              type="date"
              min={dateRange.min || undefined}
              max={dateRange.max || undefined}
              required={!dateUnsure}
              disabled={dateUnsure}
              value={date}
              onChange={(e) => {
                e.currentTarget.setCustomValidity("");
                setDate(e.currentTarget.value);
              }}
              onInvalid={(e) =>
                e.currentTarget.setCustomValidity(
                  t(
                    e.currentTarget.validity.valueMissing
                      ? "contact.form.date.missing"
                      : e.currentTarget.validity.rangeOverflow
                        ? "contact.form.date.far"
                        : "contact.form.date.invalid",
                  ),
                )
              }
              aria-describedby={dateNote ? "date-note" : undefined}
              className="mt-3 w-full bg-transparent text-background [color-scheme:dark] focus:outline-none disabled:opacity-40"
            />
            <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-background/70">
              <input
                type="checkbox"
                checked={dateUnsure}
                onChange={(e) => {
                  setDateUnsure(e.target.checked);
                  if (e.target.checked) setDate("");
                }}
                className="h-4 w-4 accent-accent"
              />
              {t("contact.form.date.unsure")}
            </label>
            {/* A disabled field isn't sent, so "not fixed yet" goes as its own value. */}
            {dateUnsure && <input type="hidden" name="date" value="Not fixed yet" />}
            {dateNote && (
              <p id="date-note" className="mt-3 text-sm text-accent" aria-live="polite">
                {dateNote}
              </p>
            )}
          </div>
          <Field n="05" label={t("contact.form.city")} name="city" placeholder="Bengaluru" />

          <div className="border-b border-background/25 py-6">
            <p className="font-mono-label text-xs text-background/50">
              06 / {t("contact.form.eventType")}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {EVENT_TYPES.map((opt) => {
                const active = opt === eventType;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setEventType(opt)}
                    className={
                      "rounded-full border px-4 py-2 text-sm transition-colors " +
                      (active
                        ? "border-accent bg-accent text-background"
                        : "border-background/30 text-background/80 hover:border-background/60")
                    }
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-b border-background/25 py-6">
            <p id="budget-label" className="font-mono-label text-xs text-background/50">
              07 / {t("contact.form.budget")}
            </p>
            <input type="hidden" name="budget" value={budget} />
            <div className="mt-4 flex flex-wrap gap-3" role="group" aria-labelledby="budget-label">
              {BUDGETS.map((b) => {
                const active = b.value === budget;
                return (
                  <button
                    key={b.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setBudget(active ? "" : b.value)}
                    className={
                      "rounded-full border px-4 py-2 text-sm transition-colors " +
                      (active
                        ? "border-accent bg-accent text-background"
                        : "border-background/30 text-background/80 hover:border-background/60")
                    }
                  >
                    {t(b.key)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="py-6">
            <label
              htmlFor="notes"
              className="font-mono-label text-xs text-background/50"
            >
              08 / {t("contact.form.notes")}
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={4}
              placeholder={t("contact.form.notes.placeholder")}
              className="mt-3 w-full resize-y border-b border-background/30 bg-transparent pb-2 text-background placeholder:text-background/40 focus:border-accent focus:outline-none"
            />
          </div>

          <div className="border-b border-background/25 py-6">
            <label
              htmlFor="foundVia"
              className="font-mono-label text-xs text-background/50"
            >
              09 / {t("contact.form.foundVia")}
            </label>
            <select
              id="foundVia"
              name="foundVia"
              required
              defaultValue=""
              className="mt-3 w-full bg-transparent text-background focus:outline-none"
            >
              <option value="" disabled className="bg-foreground text-background">
                {t("contact.form.foundVia.placeholder")}
              </option>
              {FOUND_VIA.map((o) => (
                <option key={o.value} value={o.value} className="bg-foreground text-background">
                  {t(o.key)}
                </option>
              ))}
            </select>
          </div>

          {/* Honeypot · bots fill this; real users never see it. */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="absolute left-[-9999px] h-0 w-0 opacity-0"
          />

          <button
            type="submit"
            disabled={status === "sending" || status === "sent" || status === "limit"}
            className="mt-4 inline-flex w-full items-center justify-center gap-3 rounded-full bg-accent px-6 py-4 font-display text-lg text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {status === "sending"
              ? t("contact.form.sending")
              : status === "sent"
                ? t("contact.form.sent")
                : status === "limit"
                  ? t("contact.form.limit")
                  : status === "error"
                    ? t("contact.form.retry")
                    : `${t("contact.form.submit")} →`}
          </button>

          {status === "limit" && (
            <p className="mt-4 font-mono-label text-xs text-accent">
              {t("contact.form.limitNote")}
            </p>
          )}
          {status === "sent" && (
            <p className="mt-4 font-mono-label text-xs text-accent">
              {sentSoon === "next-day"
                ? t("contact.form.sentNote.nextDay", { phone: OWNER_PHONE })
                : t(
                    sentNoEmail
                      ? "contact.form.sentNoteNoEmail"
                      : sentSoon === "short"
                        ? "contact.form.sentNote.short"
                        : "contact.form.sentNote",
                  )}
            </p>
          )}
          {status === "error" && (
            <p className="mt-4 font-mono-label text-xs text-red-300">
              {t("contact.form.errorNote")}{" "}
              <a
                href="mailto:ganeshpartheeban@gmail.com"
                className="underline hover:text-accent"
              >
                ganeshpartheeban@gmail.com
              </a>{" "}
              .
            </p>
          )}
        </form>
      </div>
    </section>
  );
}

function Field({
  n,
  label,
  name,
  type = "text",
  placeholder,
  required,
  inputMode,
  pattern,
  autoComplete,
}: {
  n: string;
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  required?: boolean;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  pattern?: string;
  autoComplete?: string;
}) {
  return (
    <div className="border-b border-background/25 py-6">
      <label htmlFor={name} className="font-mono-label text-xs text-background/50">
        {n} / {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        required={required}
        placeholder={placeholder}
        inputMode={inputMode}
        pattern={pattern}
        autoComplete={autoComplete}
        className="mt-3 w-full bg-transparent text-background placeholder:text-background/40 focus:outline-none"
      />
    </div>
  );
}