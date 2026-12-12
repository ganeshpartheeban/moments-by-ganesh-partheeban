import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Camera } from "@/components/icons";
import { getAttribution, track } from "@/lib/analytics";
import {
  BUDGETS,
  EMPTY_BRIEF,
  EVENTS,
  FIELD_ORDER,
  MAX_MUST_HAVES,
  applyDraft,
  briefPayload,
  clearDraft,
  dropOldDraft,
  enquiryLink,
  extractUrl,
  keepAfterSend,
  loadDraft,
  mergePrefill,
  mustHaveLines,
  profileFor,
  saveDraft,
  todayIso,
  validateBrief,
  withEvent,
  type AddonKey,
  type BriefForm,
  type EventName,
  type FieldKey,
  type Prefill,
} from "@/lib/brief";
import {
  type Asks,
  ADVANCE_PCT,
  MIN_NOTICE_HOURS,
  NEXT_DAY_ADVANCE_PCT,
  OWNER_PHONE,
  OWNER_TEL,
  addDays,
  askedAt,
  askedEarlier,
  bookingWindow,
  cleanAsks,
  hoursLabel,
  niceDay,
  withAsk,
} from "@/lib/booking";
import { markEngaged } from "@/lib/engagement";
import { FORM_ENDPOINT, FORM_TOKEN } from "@/lib/form-config";
import { translate, useI18n, type Locale } from "@/lib/i18n";

/** For someone who was given the plain address: asks for their own link. */
const BRIEF_LINK_WHATSAPP = `https://wa.me/919884426838?text=${encodeURIComponent(
  "Hi Ganesh Partheeban, could you send me the link to my shoot brief?",
)}`;

export const Route = createFileRoute("/brief")({
  head: ({ match }) => {
    const locale = (match.context as { locale: Locale }).locale;
    const tr = (k: string) => translate(locale, k);
    return {
      meta: [
        { title: tr("meta.brief.title") },
        { name: "description", content: tr("meta.brief.desc") },
        { property: "og:title", content: tr("meta.brief.title") },
        { property: "og:description", content: tr("meta.brief.desc") },
        // Opens only from a client's own link, so it is never listed in search.
        { name: "robots", content: "noindex, nofollow" },
      ],
    };
  },
  component: BriefPage,
});

type Status = "idle" | "sending" | "sent" | "error";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2027-01-26" as "26 Jan 2027" (no Date parsing, so no timezone shift). */
function niceDate(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : v;
}

const lbl = "font-mono-label text-xs text-muted-foreground";
const inputCls = (bad: boolean) =>
  "mt-2 w-full border bg-background px-3 py-2.5 text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 " +
  (bad
    ? "border-destructive focus:border-destructive focus:ring-destructive"
    : "border-foreground/25 focus:border-accent focus:ring-accent");
const chip = (on: boolean, bad: boolean) =>
  "cursor-pointer border px-3 py-1.5 font-mono-label text-xs transition-colors has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-accent has-[input:focus-visible]:ring-offset-2 " +
  (on
    ? "border-accent bg-accent text-background"
    : (bad ? "border-destructive/70 " : "border-foreground/30 ") +
      "hover:border-accent hover:text-accent");

function Err({ k, msg }: { k: FieldKey; msg?: string }) {
  return msg ? (
    <p id={`${k}-err`} className="mt-1.5 text-sm text-destructive">
      {msg}
    </p>
  ) : null;
}

/** Single-choice chips. The group's id is the field name, so an error can focus it. */
function Chips({
  k,
  label,
  options,
  value,
  onChange,
  error,
  show = (o: string) => o,
}: {
  k: FieldKey;
  label: string;
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
  error?: string;
  show?: (o: string) => string;
}) {
  return (
    <div className="mt-6">
      <p id={`${k}-label`} className={lbl}>
        {label}
      </p>
      <div
        id={k}
        role="radiogroup"
        aria-labelledby={`${k}-label`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${k}-err` : undefined}
        className="mt-3 flex flex-wrap gap-1.5"
      >
        {options.map((o) => {
          const on = value === o;
          return (
            <label key={o} className={chip(on, !!error)}>
              <input
                type="radio"
                name={k}
                value={o}
                checked={on}
                onChange={() => onChange(o)}
                className="sr-only"
              />
              {show(o)}
            </label>
          );
        })}
      </div>
      <Err k={k} msg={error} />
    </div>
  );
}

/**
 * Under the date: what a close date means for the booking. Always on the page (empty when
 * there's nothing to say), so a screen reader announces the note when the date changes.
 */
function DateNote({ date, from }: { date: string; from: Date | null }) {
  const now = new Date();
  const w = bookingWindow(date, now, from);
  const text =
    w.kind === "next-day"
      ? `Tomorrow: a next-day booking, at twice the usual price with a ${NEXT_DAY_ADVANCE_PCT}% advance, if the start is at least ${MIN_NOTICE_HOURS} hours ${from && askedEarlier(from, now) ? "after you got in touch" : "from now"}.`
      : w.kind === "tomorrow"
        ? `Tomorrow. You got in touch on ${niceDay(w.askedDay)}, so it's the usual price, and the quote will need confirming today.`
        : w.kind === "maybe-next-day"
          ? `Tomorrow. Please also call or WhatsApp me on ${OWNER_PHONE} so we can confirm today. If you first asked me about this date today, it's a next-day booking, at twice the usual price with a ${NEXT_DAY_ADVANCE_PCT}% advance, and the start needs to be at least ${MIN_NOTICE_HOURS} hours after you got in touch.`
          : w.kind === "short"
            ? `That's in ${w.days} days, so the quote will need confirming by ${niceDay(w.confirmBy)}.`
            : "";
  const close = w.kind === "next-day" || w.kind === "tomorrow" || w.kind === "maybe-next-day";
  return (
    <p
      className={
        text ? `mt-1.5 text-xs ${close ? "text-foreground" : "text-muted-foreground"}` : "sr-only"
      }
      aria-live="polite"
    >
      {text}
    </p>
  );
}

/** Put the cursor on a field and bring it into view; for chips, the chosen (or first) option. */
function focusField(k: FieldKey) {
  const el = document.getElementById(k);
  if (!el) return;
  const target = el.matches("input, textarea")
    ? el
    : (el.querySelector<HTMLElement>("input:checked") ?? el.querySelector<HTMLElement>("input"));
  el.scrollIntoView({ block: "center" });
  target?.focus({ preventScroll: true });
}

/** How long to wait for the link check before opening the form anyway. */
const CHECK_TIMEOUT_MS = 12000;

function BriefPage() {
  const { t, locale } = useI18n();
  /** The form opens only from a client's own link (the button in my email). */
  const [gate, setGate] = useState<"checking" | "open" | "blocked">("checking");
  const [f, setF] = useState<BriefForm>(EMPTY_BRIEF);
  /** True once the draft and the link's prefill are applied, so saving can't wipe a draft. */
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [today, setToday] = useState("");
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [tried, setTried] = useState(false);
  const [cleared, setCleared] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [sent, setSent] = useState({
    title: "",
    email: "",
    thread: false,
    /**
     * The event is tomorrow: booked the day before ("next-day", twice the price) or asked for
     * earlier ("tomorrow"); or under a week away ("short", confirm by `by`).
     */
    soon: "" as "" | "next-day" | "tomorrow" | "maybe-next-day" | "short",
    by: "",
  });
  const [mailto, setMailto] = useState("");
  /** The client's link: ties this brief to their enquiry. */
  const [link, setLink] = useState<{ e: string; k: string; s: string } | null>(null);
  const [fromEnquiry, setFromEnquiry] = useState(false);
  /** The enquiry has an email thread, so the quote replies in it. */
  const [threaded, setThreaded] = useState(false);
  /** The form as the link alone filled it in; the draft keeps only what differs from it. */
  const base = useRef<BriefForm>(EMPTY_BRIEF);
  /** A date from the enquiry that couldn't be used ("next January"), shown under the date. */
  const [dateHint, setDateHint] = useState("");
  /**
   * When they first asked for each date, from the link check (or, if it can't answer, what this
   * device kept from the last one that did): the next-day price and the 16 hours count from then.
   * null: not known.
   */
  const [asks, setAsks] = useState<Asks | null>(null);
  const honeypot = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const l = enquiryLink(window.location.search);
    setToday(todayIso());
    if (!l) {
      setGate("blocked");
      return;
    }
    setLink(l);
    const draft = loadDraft(l.e);

    let settled = false;
    let gone = false;
    /** The check found their enquiry and answered for it. */
    const isLive = (d?: Prefill) => !!(d?.ok && d.found !== false && (d.name || d.email));
    /**
     * Show the form: what the link knows now, with the client's own changes from earlier on
     * this device on top. Without a fresh answer, what the link knew last time stands in.
     */
    const open = (d?: Prefill) => {
      if (settled) return;
      settled = true;
      const live = isLive(d);
      let b: BriefForm = EMPTY_BRIEF;
      let hint = "";
      if (live && d) {
        const m = mergePrefill(EMPTY_BRIEF, d, todayIso());
        b = m.form;
        hint = m.dateHint;
      } else if (draft && !draft.old) {
        b = { ...EMPTY_BRIEF, ...draft.base };
      }
      // A draft from before drafts were kept per link is taken over only by the same person.
      let mine = draft;
      if (draft?.old) {
        const was = (draft.form.email ?? "").trim().toLowerCase();
        const now = (live ? (d?.email ?? "") : "").trim().toLowerCase();
        if (was && now && was !== now) mine = null;
        else dropOldDraft();
      }
      const r = applyDraft(mine, b);
      base.current = b;
      setCleared(
        r.lost.length
          ? `The event is now ${r.form.event}, so these earlier answers were cleared: ${r.lost.join(", ")}.`
          : "",
      );
      setDateHint(hint);
      const fresh = live ? cleanAsks(d?.asks) : null;
      const kept = draft?.asks ?? null;
      setAsks(fresh ? { list: fresh, live: true } : kept ? { list: kept, live: false } : null);
      setFromEnquiry(JSON.stringify(b) !== JSON.stringify(EMPTY_BRIEF));
      setThreaded(!!(live && d?.threaded));
      setRestored(r.own);
      setF(r.form);
      setGate("open");
      setReady(true);
    };
    if (!FORM_ENDPOINT) {
      open(); // Local preview without the script.
      return;
    }
    // A slow or failed check opens the form anyway: the script checks the link again on send.
    const timer = window.setTimeout(() => open(), CHECK_TIMEOUT_MS);
    fetch(`${FORM_ENDPOINT}?action=prefill&e=${l.e}&k=${l.k}${l.s ? `&s=${l.s}` : ""}`)
      .then((r) => r.json() as Promise<Prefill>)
      .then((d) => {
        if (gone) return;
        // Only a link the script calls bad keeps the form closed; any other trouble opens it.
        if (d?.bad && !d.ok) {
          if (!settled) {
            settled = true;
            setGate("blocked");
          }
        } else if (!settled) open(d);
        else if (isLive(d)) {
          // The form opened without waiting: their answers stay, but the dates now count right.
          const late = cleanAsks(d.asks);
          if (late) setAsks({ list: late, live: true });
        }
      })
      .catch(() => open())
      .finally(() => window.clearTimeout(timer));
    return () => {
      settled = true;
      gone = true;
      window.clearTimeout(timer);
    };
  }, []);

  // A page left open past midnight in India: "today" moves on when the tab is back in view.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") setToday(todayIso());
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  // Every change is kept on this device, so a refresh or a closed tab loses nothing.
  useEffect(() => {
    if (ready && link) saveDraft(link.e, f, base.current, asks ? asks.list : null);
  }, [f, ready, link, asks]);

  const p = profileFor(f.event);
  const from = askedAt(f.date, asks);
  const errors = validateBrief(f, today || todayIso(), new Date(), from);
  const shown = (k: FieldKey) => (tried || touched[k] ? errors[k] : undefined);
  const errorCount = FIELD_ORDER.filter((k) => errors[k]).length;
  const touch = (k: FieldKey) => setTouched((s) => (s[k] ? s : { ...s, [k]: true }));
  const update = (k: FieldKey, v: BriefForm[FieldKey]) =>
    setF((s) => ({ ...s, [k]: v }) as BriefForm);

  /** Props for a boxed text field bound to the form. */
  const field = (k: FieldKey) => {
    const err = shown(k);
    return {
      id: k,
      name: k,
      value: f[k] as string,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        update(k, e.target.value),
      onBlur: () => touch(k),
      "aria-invalid": err ? true : undefined,
      "aria-describedby": err ? `${k}-err` : undefined,
      className: inputCls(!!err),
    };
  };

  const pickEvent = (v: string) => {
    const ev = v as EventName;
    const next = withEvent(f, ev);
    const before = profileFor(f.event);
    const lost = [
      f.setting && !next.setting ? f.setting : "",
      f.hours && !next.hours ? hoursLabel(f.hours) : "",
      f.guests && !next.guests ? f.guests : "",
      f.focus && !next.focus ? f.focus : "",
      ...before.addons
        .filter((a) => f.addons.includes(a.key) && !next.addons.includes(a.key))
        .map((a) => a.label),
    ].filter(Boolean);
    setCleared(
      lost.length ? `${ev} has different options, so these were cleared: ${lost.join(", ")}.` : "",
    );
    setF(next);
    touch("event");
  };

  const toggleAddon = (k: AddonKey) =>
    update("addons", f.addons.includes(k) ? f.addons.filter((x) => x !== k) : [...f.addons, k]);

  const clearForm = () => {
    if (!window.confirm("Clear every answer on this form?")) return;
    if (link) clearDraft(link.e);
    // A fresh start: on the next visit the link fills in what it knows again.
    base.current = EMPTY_BRIEF;
    setFromEnquiry(false);
    setDateHint("");
    setF(EMPTY_BRIEF);
    setTouched({});
    setTried(false);
    setRestored(false);
    setCleared("");
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (status === "sending") return;
    setTried(true);
    // The page may have been open for hours: check the date against today as it is now.
    const now = new Date();
    const today0 = todayIso();
    if (today0 !== today) setToday(today0);
    const from0 = askedAt(f.date, asks, now);
    const errs = validateBrief(f, today0, now, from0);
    const first = FIELD_ORDER.find((k) => errs[k]);
    if (first) {
      focusField(first);
      return;
    }
    const payload = briefPayload(f);
    const data = new FormData();
    for (const [k, v] of Object.entries(payload)) data.set(k, v);
    data.set("token", FORM_TOKEN);
    data.set("type", "brief");
    data.set("website", honeypot.current?.value ?? "");
    data.set("page", window.location.pathname);
    data.set("locale", locale);
    data.set("userAgent", navigator.userAgent);
    if (link) {
      data.set("enquiry", link.e);
      data.set("key", link.k);
      if (link.s) data.set("salt", link.s);
    }
    for (const [k, v] of Object.entries(getAttribution())) data.set(k, v);

    const eventName = f.event === "Other" ? payload.eventOther || "Other" : f.event;
    const about = [eventName, niceDate(f.date)].filter(Boolean).join(" · ");
    // Fallback if the request fails: the same answers as an email draft.
    const lines = Object.entries(payload)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v}`);
    setMailto(
      `mailto:ganeshpartheeban@gmail.com?subject=${encodeURIComponent(`Shoot brief · ${about} · ${payload.name}`)}&body=${encodeURIComponent(lines.join("\n"))}`,
    );
    // The quote joins my first reply's thread only at the address that thread went to.
    const sameAddress =
      payload.email.trim().toLowerCase() === base.current.email.trim().toLowerCase();
    const w = bookingWindow(f.date, now, from0);
    setSent({
      title: about,
      email: payload.email,
      thread: threaded && sameAddress,
      soon:
        w.kind === "next-day" ||
        w.kind === "tomorrow" ||
        w.kind === "maybe-next-day" ||
        w.kind === "short"
          ? w.kind
          : "",
      by: w.kind === "short" ? w.confirmBy : "",
    });
    setStatus("sending");
    try {
      await fetch(FORM_ENDPOINT, { method: "POST", body: data, mode: "no-cors" });
      track("form_submit", { form: "brief", event_type: f.event, addons: f.addons.join("|") });
      markEngaged();
      // This brief is now an ask for its date in the script too, so a later visit knows it.
      if (asks && from0) setAsks(withAsk(asks, f.date, from0));
      // Keep who they are for a next brief; the event answers go. What the link filled in
      // moves along too, so the cleared answers don't count as theirs on the next visit.
      base.current = keepAfterSend(base.current);
      setF(keepAfterSend(f));
      setTouched({});
      setTried(false);
      setStatus("sent");
      window.scrollTo({ top: 0 });
    } catch {
      // The answers stay on the form and on this device.
      setStatus("error");
    }
  };

  if (gate === "checking") {
    return (
      <section className="mx-auto max-w-[1800px] px-4 py-16 sm:px-6 sm:py-24 md:px-10">
        <p className="inline-flex items-center gap-2 font-mono-label text-muted-foreground">
          <Camera className="h-3.5 w-3.5 text-accent" />
          Shoot brief
        </p>
        <p className="mt-6 font-display text-3xl tracking-tight sm:text-4xl" aria-live="polite">
          Opening your form…
        </p>
      </section>
    );
  }

  if (gate === "blocked") {
    return (
      <section className="mx-auto max-w-[1800px] px-4 py-16 sm:px-6 sm:py-24 md:px-10">
        <p className="inline-flex items-center gap-2 font-mono-label text-muted-foreground">
          <Camera className="h-3.5 w-3.5 text-accent" />
          Shoot brief
        </p>
        <h1 className="mt-6 max-w-3xl font-display text-4xl leading-[1] tracking-tight text-balance sm:text-5xl md:text-6xl">
          This form opens from the link in <em className="not-italic text-accent">your email</em>.
        </h1>
        <p className="mt-8 max-w-xl text-muted-foreground md:text-lg">
          Each shoot brief belongs to one enquiry. If you've sent me an enquiry, open the{" "}
          <span className="text-foreground">Fill in your shoot details</span> button in my latest
          email. If you haven't yet, send one and the link reaches your inbox straight away.
        </p>
        <p className="mt-4 max-w-xl text-muted-foreground md:text-lg">
          Were you given this address directly? Message me on WhatsApp and I'll send you your link.
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-8">
          <Link
            to="/contact"
            className="group inline-flex items-center gap-2 border-b border-foreground pb-1 font-display text-lg hover:border-accent hover:text-accent"
          >
            Send an enquiry
            <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
          <a
            href={BRIEF_LINK_WHATSAPP}
            target="_blank"
            rel="noopener noreferrer"
            className="border-b border-foreground pb-1 font-display text-lg hover:border-accent hover:text-accent"
          >
            Message me on WhatsApp
          </a>
          <Link
            to="/terms"
            className="border-b border-foreground pb-1 font-display text-lg hover:border-accent hover:text-accent"
          >
            Terms &amp; how I work
          </Link>
        </div>
      </section>
    );
  }

  if (status === "sent") {
    return (
      <section className="mx-auto max-w-[1800px] px-4 py-16 sm:px-6 sm:py-24 md:px-10">
        <p className="font-mono-label text-muted-foreground">Brief received · {sent.title}</p>
        <h1 className="mt-6 max-w-3xl font-display text-4xl leading-[1] tracking-tight text-balance sm:text-5xl md:text-7xl">
          Got it. Your quote goes to <em className="not-italic text-accent">{sent.email}</em> within
          12 hours.
        </h1>
        <p className="mt-8 max-w-xl text-muted-foreground md:text-lg">
          It comes with a copy of your answers
          {sent.thread ? ", in the same email thread as my first reply" : ""}. If anything changes,
          just reply to that email.
        </p>
        {sent.soon === "next-day" && (
          <p className="mt-4 max-w-xl text-foreground md:text-lg">
            Your event is tomorrow, so please also call or WhatsApp me now on{" "}
            <a href={`tel:${OWNER_TEL}`} className="border-b border-foreground hover:text-accent">
              {OWNER_PHONE}
            </a>{" "}
            and we can confirm today. Next-day bookings are charged at twice the usual price, with a{" "}
            {NEXT_DAY_ADVANCE_PCT}% advance.
          </p>
        )}
        {(sent.soon === "tomorrow" || sent.soon === "maybe-next-day") && (
          <p className="mt-4 max-w-xl text-foreground md:text-lg">
            Your event is tomorrow, so please also call or WhatsApp me now on{" "}
            <a href={`tel:${OWNER_TEL}`} className="border-b border-foreground hover:text-accent">
              {OWNER_PHONE}
            </a>{" "}
            and we can confirm today.
            {sent.soon === "maybe-next-day" &&
              ` If you first asked me about this date today, it's a next-day booking, at twice the usual price, with a ${NEXT_DAY_ADVANCE_PCT}% advance.`}
          </p>
        )}
        {sent.soon === "short" && sent.by && (
          <p className="mt-4 max-w-xl text-foreground md:text-lg">
            As your event is close, the quote will need confirming by {niceDay(sent.by)}.
          </p>
        )}
        <div className="mt-10 flex flex-wrap items-center gap-8">
          <Link
            to="/terms"
            className="group inline-flex items-center gap-2 border-b border-foreground pb-1 font-display text-lg hover:border-accent hover:text-accent"
          >
            Terms &amp; how I work
            <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </Link>
          <button
            type="button"
            onClick={() => setStatus("idle")}
            className="border-b border-foreground pb-1 font-display text-lg hover:border-accent hover:text-accent"
          >
            Send a brief for another event
          </button>
        </div>
      </section>
    );
  }

  return (
    <div>
      <section className="mx-auto max-w-[1800px] px-4 pt-12 pb-8 sm:px-6 sm:pt-16 md:px-10 md:pt-20">
        <p className="inline-flex items-center gap-2 font-mono-label text-muted-foreground">
          <Camera className="h-3.5 w-3.5 text-accent" />
          Shoot brief
        </p>
        <div className="mt-6 grid gap-8 md:grid-cols-12 md:gap-16">
          <h1 className="font-display text-4xl leading-[1] tracking-tight text-balance sm:text-5xl md:col-span-7 md:text-6xl">
            Tell me what you need. I'll quote <em className="not-italic text-accent">exactly</em>{" "}
            that.
          </h1>
          <p className="text-muted-foreground md:col-span-5 md:text-lg">
            The base package is candid photography, by me, alone. Everything else is an add-on. Once
            I've read your answers, I email your quote with a copy of them, so we both have it in
            writing. Takes about three minutes.
          </p>
        </div>
      </section>

      <form
        onSubmit={onSubmit}
        noValidate
        className="mx-auto max-w-[1800px] px-4 pb-16 sm:px-6 md:px-10"
      >
        <div className="grid gap-12 md:grid-cols-12 md:gap-16">
          <div className="md:col-span-8 lg:col-span-7">
            {ready && (
              <p className="mb-8 text-sm text-muted-foreground" aria-live="polite">
                {fromEnquiry ? "Filled in from your enquiry: check it, then add the rest. " : ""}
                {restored
                  ? "Welcome back. Your answers from last time are filled in."
                  : "Your answers are saved on this device as you type."}{" "}
                <button
                  type="button"
                  onClick={clearForm}
                  className="border-b border-foreground/40 hover:border-accent hover:text-accent"
                >
                  Clear form
                </button>
              </p>
            )}

            {/* 01 Event */}
            <fieldset className="border-t border-border pt-8">
              <legend className="font-mono-label text-muted-foreground">
                <span className="text-accent">01</span> · The event
              </legend>
              <Chips
                k="event"
                label="Which one · the options below change with it"
                options={EVENTS}
                value={f.event}
                onChange={pickEvent}
                error={shown("event")}
              />
              {cleared && (
                <p className="mt-2 text-sm text-muted-foreground" role="status">
                  {cleared}
                </p>
              )}
              {f.event === "Other" && (
                <div className="mt-4">
                  <label htmlFor="eventOther" className={lbl}>
                    What is the event?
                  </label>
                  <input {...field("eventOther")} maxLength={80} />
                  <Err k="eventOther" msg={shown("eventOther")} />
                </div>
              )}
              <div className="mt-6 grid gap-6 sm:grid-cols-2">
                <div>
                  <label htmlFor="date" className={lbl}>
                    Date
                  </label>
                  <input
                    {...field("date")}
                    type="date"
                    min={today ? addDays(today, 1) : undefined}
                  />
                  {shown("date") ? (
                    <Err k="date" msg={shown("date")} />
                  ) : dateHint && !f.date ? (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      Your enquiry said “{dateHint}”. Pick the exact date here.
                    </p>
                  ) : null}
                  <DateNote date={shown("date") ? "" : f.date} from={from} />
                </div>
                <div>
                  <label htmlFor="startTime" className={lbl}>
                    {p.startLabel}
                  </label>
                  <input {...field("startTime")} type="time" />
                  <Err k="startTime" msg={shown("startTime")} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="venue" className={lbl}>
                    Venue name and area
                  </label>
                  <input
                    {...field("venue")}
                    maxLength={200}
                    placeholder="e.g. Sri Kamakshi Hall, Mylapore"
                  />
                  <Err k="venue" msg={shown("venue")} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="mapsUrl" className={lbl}>
                    Google Maps link (optional)
                  </label>
                  <input
                    {...field("mapsUrl")}
                    inputMode="url"
                    autoComplete="off"
                    placeholder="https://maps.app.goo.gl/…"
                    onBlur={() => {
                      touch("mapsUrl");
                      if (f.mapsUrl.trim()) update("mapsUrl", extractUrl(f.mapsUrl));
                    }}
                  />
                  {shown("mapsUrl") ? (
                    <Err k="mapsUrl" msg={shown("mapsUrl")} />
                  ) : (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      In Google Maps, open the venue, tap Share, and paste the link here.
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="city" className={lbl}>
                    City
                  </label>
                  <input {...field("city")} maxLength={80} />
                  <Err k="city" msg={shown("city")} />
                </div>
              </div>
              {f.event && (
                <Chips
                  k="setting"
                  label="Setting"
                  options={p.settings}
                  value={f.setting}
                  onChange={(v) => (update("setting", v), touch("setting"))}
                  error={shown("setting")}
                />
              )}
            </fieldset>

            {/* 02 You */}
            <fieldset className="mt-12 border-t border-border pt-8">
              <legend className="font-mono-label text-muted-foreground">
                <span className="text-accent">02</span> · You
              </legend>
              <div className="mt-4 grid gap-6 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="name" className={lbl}>
                    Name
                  </label>
                  <input {...field("name")} autoComplete="name" maxLength={100} />
                  <Err k="name" msg={shown("name")} />
                </div>
                <div>
                  <label htmlFor="email" className={lbl}>
                    Email (your copy goes here)
                  </label>
                  <input
                    {...field("email")}
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    maxLength={120}
                  />
                  <Err k="email" msg={shown("email")} />
                </div>
                <div>
                  <label htmlFor="phone" className={lbl}>
                    WhatsApp number
                  </label>
                  <input
                    {...field("phone")}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={20}
                    placeholder="98400 12345"
                  />
                  <Err k="phone" msg={shown("phone")} />
                </div>
              </div>
            </fieldset>

            {/* 03 Coverage */}
            <fieldset className="mt-12 border-t border-border pt-8">
              <legend className="font-mono-label text-muted-foreground">
                <span className="text-accent">03</span> · Coverage
              </legend>
              {!f.event ? (
                <p className="mt-4 text-muted-foreground">
                  Pick the event above first. The hours, the guests and the add-ons depend on it.
                </p>
              ) : (
                <>
                  <p className="mt-4 text-foreground">
                    <span className="font-display text-xl">Base, always:</span>{" "}
                    <span className="text-muted-foreground">{p.base}</span>
                  </p>
                  <Chips
                    k="hours"
                    label="Hours of coverage · the base includes 3, extra hours are charged"
                    options={p.hours}
                    value={f.hours}
                    onChange={(v) => (update("hours", v), touch("hours"))}
                    error={shown("hours")}
                    show={hoursLabel}
                  />
                  <Chips
                    k="guests"
                    label={p.guestsLabel}
                    options={p.guests}
                    value={f.guests}
                    onChange={(v) => (update("guests", v), touch("guests"))}
                    error={shown("guests")}
                  />
                  <Chips
                    k="focus"
                    label={p.focusLabel}
                    options={p.focus}
                    value={f.focus}
                    onChange={(v) => (update("focus", v), touch("focus"))}
                    error={shown("focus")}
                  />
                  <p className={"mt-6 " + lbl}>Add-ons · optional · each one changes the price</p>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {p.addons.map((a) => {
                      const on = f.addons.includes(a.key);
                      return (
                        <li key={a.key}>
                          <label
                            className={
                              "flex h-full cursor-pointer gap-3 border p-3 transition-colors " +
                              (on
                                ? "border-accent bg-accent/5"
                                : "border-foreground/20 hover:border-accent")
                            }
                          >
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => toggleAddon(a.key)}
                              className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-accent)]"
                            />
                            <span>
                              <span className="block font-display text-lg leading-tight">
                                {a.label}
                              </span>
                              <span className="block text-sm text-muted-foreground">{a.note}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  {f.addons.includes("other") && (
                    <div className="mt-4">
                      <label htmlFor="addonOther" className={lbl}>
                        Describe the add-on
                      </label>
                      <input {...field("addonOther")} maxLength={200} />
                      <Err k="addonOther" msg={shown("addonOther")} />
                    </div>
                  )}
                  <Chips
                    k="budget"
                    label="Budget in mind (optional)"
                    options={BUDGETS}
                    value={f.budget}
                    onChange={(v) => update("budget", v)}
                  />
                </>
              )}
            </fieldset>

            {/* 04 Limits */}
            <fieldset className="mt-12 border-t border-border pt-8">
              <legend className="font-mono-label text-muted-foreground">
                <span className="text-accent">04</span> · Limits and must-haves
              </legend>
              <div className="mt-4">
                <label htmlFor="noPhoto" className={lbl}>
                  Anything or anyone not to photograph (optional)
                </label>
                <textarea {...field("noPhoto")} rows={2} maxLength={1000} />
              </div>
              <label className="mt-6 flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={f.privateEvent}
                  onChange={(e) => update("privateEvent", e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[var(--color-accent)]"
                />
                <span>
                  <span className="block">Keep this event out of your portfolio.</span>
                  <span className="block text-sm text-muted-foreground">
                    Nothing from it on the website or Instagram.
                  </span>
                </span>
              </label>
              <div className="mt-6">
                <label htmlFor="mustHaves" className={lbl}>
                  Must-have people or moments (optional) · one per line ·{" "}
                  <span
                    className={
                      mustHaveLines(f.mustHaves).length > MAX_MUST_HAVES ? "text-destructive" : ""
                    }
                  >
                    {mustHaveLines(f.mustHaves).length}/{MAX_MUST_HAVES}
                  </span>
                </label>
                <textarea
                  {...field("mustHaves")}
                  rows={4}
                  maxLength={2000}
                  placeholder={p.mustHint}
                />
                <Err k="mustHaves" msg={shown("mustHaves")} />
              </div>
            </fieldset>

            {/* 05 On the day */}
            <fieldset className="mt-12 border-t border-border pt-8">
              <legend className="font-mono-label text-muted-foreground">
                <span className="text-accent">05</span> · On the day
              </legend>
              <p className="mt-4 text-sm text-muted-foreground">
                Someone other than you who knows the schedule and can take a call.
              </p>
              <div className="mt-2 grid gap-6 sm:grid-cols-2">
                <div>
                  <label htmlFor="contactName" className={lbl}>
                    Point of contact
                  </label>
                  <input {...field("contactName")} maxLength={100} />
                  <Err k="contactName" msg={shown("contactName")} />
                </div>
                <div>
                  <label htmlFor="contactPhone" className={lbl}>
                    Their number
                  </label>
                  <input
                    {...field("contactPhone")}
                    type="tel"
                    inputMode="tel"
                    maxLength={20}
                    placeholder="98400 12345"
                  />
                  <Err k="contactPhone" msg={shown("contactPhone")} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="notes" className={lbl}>
                    Anything else (optional)
                  </label>
                  <textarea {...field("notes")} rows={2} maxLength={2000} />
                </div>
              </div>
            </fieldset>

            {/* Record */}
            <div className="mt-12 border-t border-border pt-8">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  id="agree"
                  type="checkbox"
                  checked={f.agree}
                  onChange={(e) => (update("agree", e.target.checked), touch("agree"))}
                  aria-invalid={shown("agree") ? true : undefined}
                  aria-describedby={shown("agree") ? "agree-err" : undefined}
                  className="mt-1 h-4 w-4 accent-[var(--color-accent)]"
                />
                <span>
                  I've read{" "}
                  <Link
                    to="/terms"
                    className="border-b border-foreground hover:border-accent hover:text-accent"
                  >
                    Terms &amp; how I work
                  </Link>
                  . This brief and the quote that follows are what we'll work from.
                </span>
              </label>
              <Err k="agree" msg={shown("agree")} />
              {/* Honeypot: bots fill it, people never see it. */}
              <input
                ref={honeypot}
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden
                className="hidden"
              />
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="submit"
                  disabled={status === "sending"}
                  className="rounded-full bg-accent px-6 py-3 font-mono-label text-sm text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {status === "sending" ? "Sending…" : "Send the brief"}
                </button>
                {tried && errorCount > 0 && (
                  <span role="alert" className="text-sm text-destructive">
                    {errorCount === 1
                      ? "One answer needs a look"
                      : `${errorCount} answers need a look`}
                    , marked in red above.
                  </span>
                )}
                {status === "error" && (
                  <span className="text-sm text-muted-foreground">
                    Didn't go through. Your answers are still here.{" "}
                    <a
                      href={mailto}
                      className="border-b border-foreground hover:border-accent hover:text-accent"
                    >
                      Send it as an email instead
                    </a>
                    .
                  </span>
                )}
              </div>
            </div>
          </div>

          <aside className="md:col-span-4 lg:col-span-4 lg:col-start-9">
            <div className="border border-border p-6 md:sticky md:top-24">
              <p className="font-mono-label text-muted-foreground">What happens next</p>
              <ol className="mt-4 space-y-3 text-sm">
                <li className="flex gap-3">
                  <span className="font-mono-label text-accent">1</span>I read your brief.
                </li>
                <li className="flex gap-3">
                  <span className="font-mono-label text-accent">2</span>Within 12 hours, I email
                  your quote (hours, price, add-ons, travel) with a copy of your answers.
                </li>
                <li className="flex gap-3">
                  <span className="font-mono-label text-accent">3</span>A {ADVANCE_PCT}% advance
                  holds the date ({NEXT_DAY_ADVANCE_PCT}% for a next-day booking).
                </li>
              </ol>
              <Link
                to="/terms"
                className="group mt-6 inline-flex items-center gap-2 border-b border-foreground pb-0.5 text-sm hover:border-accent hover:text-accent"
              >
                {t("footer.terms")}
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            </div>
          </aside>
        </div>
      </form>
    </div>
  );
}
