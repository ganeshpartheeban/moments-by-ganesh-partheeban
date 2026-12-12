import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Camera } from "@/components/icons";
import { getAttribution, track } from "@/lib/analytics";
import {
  EMPTY_BRIEF,
  EVENTS,
  FIELD_ORDER,
  MAX_MUST_HAVES,
  briefPayload,
  clearDraft,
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
import { markEngaged } from "@/lib/engagement";
import { FORM_ENDPOINT, FORM_TOKEN } from "@/lib/form-config";
import { translate, useI18n, type Locale } from "@/lib/i18n";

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

/** Fields the reply-email link can fill in: /brief?name=…&email=…&event=Mehendi&date=2027-01-26 */
const PREFILL: FieldKey[] = ["name", "email", "phone", "date", "venue", "city"];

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
}: {
  k: FieldKey;
  label: string;
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
  error?: string;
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
              {o}
            </label>
          );
        })}
      </div>
      <Err k={k} msg={error} />
    </div>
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

function BriefPage() {
  const { t, locale } = useI18n();
  const [f, setF] = useState<BriefForm>(EMPTY_BRIEF);
  /** True once the draft and the link's prefill are applied, so saving can't wipe a draft. */
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [today, setToday] = useState("");
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [tried, setTried] = useState(false);
  const [cleared, setCleared] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [sent, setSent] = useState({ title: "", email: "" });
  const [mailto, setMailto] = useState("");
  /** The instant reply's link: ties this brief to the enquiry's email thread. */
  const [link, setLink] = useState<{ e: string; k: string } | null>(null);
  const [fromEnquiry, setFromEnquiry] = useState(false);
  const honeypot = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const draft = loadDraft();
    let next: BriefForm = { ...EMPTY_BRIEF, ...draft };
    const hadDraft = JSON.stringify(next) !== JSON.stringify(EMPTY_BRIEF);
    const q = new URLSearchParams(window.location.search);
    for (const k of PREFILL) {
      const v = q.get(k)?.trim();
      if (v) next = { ...next, [k]: v.slice(0, 200) };
    }
    const ev = q.get("event")?.trim().toLowerCase();
    const fromLink = EVENTS.find((e) => e.toLowerCase() === ev);
    if (fromLink) next = withEvent(next, fromLink);
    else if (next.event) next = withEvent(next, next.event);
    setF(next);
    setRestored(hadDraft);
    setToday(todayIso());
    setReady(true);
    const l = enquiryLink(window.location.search);
    if (l && FORM_ENDPOINT) {
      setLink(l);
      fetch(`${FORM_ENDPOINT}?action=prefill&e=${l.e}&k=${l.k}`)
        .then((r) => r.json() as Promise<Prefill>)
        .then((d) => {
          if (!d?.ok || !(d.name || d.email)) return;
          setF((cur) => mergePrefill(cur, d, todayIso()));
          setFromEnquiry(true);
        })
        .catch(() => {
          // The form works the same without the prefill.
        });
    }
  }, []);

  // Every change is kept on this device, so a refresh or a closed tab loses nothing.
  useEffect(() => {
    if (ready) saveDraft(f);
  }, [f, ready]);

  const p = profileFor(f.event);
  const errors = validateBrief(f, today || todayIso());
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
      f.hours && !next.hours ? `${f.hours} hours` : "",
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
    clearDraft();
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
    const first = FIELD_ORDER.find((k) => errors[k]);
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
    setSent({ title: about, email: payload.email });
    setStatus("sending");
    try {
      await fetch(FORM_ENDPOINT, { method: "POST", body: data, mode: "no-cors" });
      track("form_submit", { form: "brief", event_type: f.event, addons: f.addons.join("|") });
      markEngaged();
      // Keep who they are for a next brief; the event answers go.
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
          {link ? ", in the same email thread as my first reply" : ""}. If anything changes, just
          reply to that email.
        </p>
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
          <h1 className="font-display text-4xl leading-[1] tracking-tight text-balance sm:text-5xl md:col-span-7 md:text-7xl">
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
                  <input {...field("date")} type="date" min={today || undefined} />
                  <Err k="date" msg={shown("date")} />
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
                    label="Hours of coverage"
                    options={p.hours}
                    value={f.hours}
                    onChange={(v) => (update("hours", v), touch("hours"))}
                    error={shown("hours")}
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
                  <span className="font-mono-label text-accent">3</span>A 30% advance holds the
                  date.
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
