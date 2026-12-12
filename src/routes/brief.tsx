import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowUpRight, Camera } from "@/components/icons";
import { getAttribution, track } from "@/lib/analytics";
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

const EVENTS = ["Mehendi", "Haldi", "Sangeet", "Engagement", "Wedding", "Reception", "Family function", "Concert / show", "Portraits", "Other"] as const;
const SETTINGS = ["Home", "Hall", "Outdoor", "Temple", "Other"] as const;
const HOURS = ["2", "3", "4", "6", "8", "Full day"] as const;
const GUESTS = ["Under 50", "50 to 150", "150 to 300", "300+"] as const;
const FOCUS = ["Bride and the ceremony", "Everyone and everything"] as const;
/** Everything beyond candid coverage by Ganesh Partheeban alone. Each one changes the price. */
const ADDONS: { v: string; d: string }[] = [
  { v: "Group & family portraits", d: "Posed. Needs a different lens and time set aside." },
  { v: "Directed couple portraits", d: "A short, guided session on the day." },
  { v: "Second photographer", d: "A second person with me." },
  { v: "Extra hours", d: "Beyond the package hours." },
  { v: "Outstation travel", d: "Outside Chennai: travel and stay at cost." },
  { v: "Something else", d: "Describe it below." },
];
const MAX_MUST_HAVES = 10;

type Status = "idle" | "sending" | "sent" | "error";
type Pref = { name: string; email: string; phone: string; date: string; venue: string; city: string };
const EMPTY: Pref = { name: "", email: "", phone: "", date: "", venue: "", city: "Chennai" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2027-01-26" as "26 Jan 2027" (no Date parsing, so no timezone shift). */
function niceDate(v: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : v;
}

const lbl = "font-mono-label text-xs text-muted-foreground";
const input =
  "mt-2 w-full border border-foreground/25 bg-background px-3 py-2.5 text-foreground placeholder:text-muted-foreground/50 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent";
const chip = (on: boolean) =>
  "cursor-pointer border px-3 py-1.5 font-mono-label text-xs transition-colors " +
  (on ? "border-accent bg-accent text-background" : "border-foreground/30 hover:border-accent hover:text-accent");

function Chips<T extends string>({ name, options, value, onChange, multi }: { name: string; options: readonly T[]; value: T[]; onChange: (v: T[]) => void; multi?: boolean }) {
  return (
    <div className="mt-3 flex flex-wrap gap-1.5" role={multi ? "group" : "radiogroup"}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <label key={o} className={chip(on)}>
            <input
              type={multi ? "checkbox" : "radio"}
              name={name}
              value={o}
              checked={on}
              onChange={() => onChange(multi ? (on ? value.filter((x) => x !== o) : [...value, o]) : [o])}
              className="sr-only"
            />
            {o}
          </label>
        );
      })}
    </div>
  );
}

function BriefPage() {
  const { t, locale } = useI18n();
  const [pref, setPref] = useState<Pref>(EMPTY);
  const [event, setEvent] = useState<string[]>([]);
  const [setting, setSetting] = useState<string[]>([]);
  const [hours, setHours] = useState<string[]>([]);
  const [guests, setGuests] = useState<string[]>([]);
  const [focus, setFocus] = useState<string[]>([]);
  const [addons, setAddons] = useState<string[]>([]);
  const [mustHaves, setMustHaves] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  /** What the brief is about, e.g. "Mehendi · 26 Jan 2027", shown once it is sent. */
  const [title, setTitle] = useState("");
  const [mailto, setMailto] = useState("");

  // Prefill from the link in a reply email: /brief?name=…&email=…&event=Mehendi&date=2027-01-26
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const pick = (k: keyof Pref) => q.get(k) ?? "";
    setPref((p) => ({ ...p, ...Object.fromEntries((Object.keys(EMPTY) as (keyof Pref)[]).filter((k) => q.get(k)).map((k) => [k, pick(k)])) }));
    const ev = q.get("event");
    if (ev && (EVENTS as readonly string[]).includes(ev)) setEvent([ev]);
  }, []);

  const set = (k: keyof Pref) => (e: React.ChangeEvent<HTMLInputElement>) => setPref({ ...pref, [k]: e.target.value });
  const mustHaveLines = mustHaves.split("\n").filter((l) => l.trim()).length;

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (status === "sending") return;
    if (!event.length) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const eventName = event[0] === "Other" ? String(data.get("eventOther") || "").trim() || "Other" : event[0];
    const about = [eventName, niceDate(pref.date)].filter(Boolean).join(" · ");
    data.set("token", FORM_TOKEN);
    data.set("type", "brief");
    data.set("eventType", event[0]);
    data.set("setting", setting[0] ?? "");
    data.set("hours", hours[0] ?? "");
    data.set("guests", guests[0] ?? "");
    data.set("focus", focus[0] ?? "");
    data.set("addons", addons.join(", "));
    data.set("mustHaves", mustHaves.split("\n").filter((l) => l.trim()).slice(0, MAX_MUST_HAVES).join("\n"));
    data.set("privateEvent", data.get("privateEvent") ? "Yes" : "No");
    data.set("agree", "Yes");
    data.set("page", window.location.pathname);
    data.set("locale", locale);
    data.set("userAgent", navigator.userAgent);
    for (const [k, v] of Object.entries(getAttribution())) data.set(k, v);

    // Fallback if the request fails: the same answers as an email draft.
    const lines = [...data.entries()]
      .filter(([k]) => !["token", "website", "userAgent"].includes(k) && !k.startsWith("utm_"))
      .map(([k, v]) => `${k}: ${String(v)}`);
    setMailto(`mailto:ganeshpartheeban@gmail.com?subject=${encodeURIComponent(`Shoot brief · ${about} · ${pref.name}`)}&body=${encodeURIComponent(lines.join("\n"))}`);
    setTitle(about);
    setStatus("sending");
    try {
      await fetch(FORM_ENDPOINT, { method: "POST", body: data, mode: "no-cors" });
      track("form_submit", { form: "brief", event_type: event[0], addons: addons.join("|") });
      markEngaged();
      setStatus("sent");
    } catch {
      setStatus("error");
    }
  };

  if (status === "sent") {
    return (
      <section className="mx-auto max-w-[1800px] px-4 py-16 sm:px-6 sm:py-24 md:px-10">
        <p className="font-mono-label text-muted-foreground">Brief received · {title}</p>
        <h1 className="mt-6 max-w-3xl font-display text-4xl leading-[1] tracking-tight text-balance sm:text-5xl md:text-7xl">
          Got it. I'll read it and send your copy to <em className="not-italic text-accent">{pref.email}</em>.
        </h1>
        <p className="mt-8 max-w-xl text-muted-foreground md:text-lg">
          Your copy and the quote follow within a day. If anything changes, just reply to that email.
        </p>
        <Link to="/terms" className="group mt-10 inline-flex items-center gap-2 border-b border-foreground pb-1 font-display text-lg hover:border-accent hover:text-accent">
          Terms &amp; how I work
          <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </Link>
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
            Tell me what you need. I'll quote <em className="not-italic text-accent">exactly</em> that.
          </h1>
          <p className="text-muted-foreground md:col-span-5 md:text-lg">
            The base package is candid photography, by me, alone. Everything else is an add-on. Once I've read your answers, you get a copy by email, so we both have it in writing. Takes about three minutes.
          </p>
        </div>
      </section>

      <form onSubmit={onSubmit} className="mx-auto max-w-[1800px] px-4 pb-16 sm:px-6 md:px-10" noValidate={false}>
        <div className="grid gap-12 md:grid-cols-12 md:gap-16">
          <div className="md:col-span-8 lg:col-span-7">
            {/* 01 You */}
            <fieldset className="border-t border-border pt-8">
              <legend className="font-mono-label text-muted-foreground">
                <span className="text-accent">01</span> · You
              </legend>
              <div className="mt-4 grid gap-6 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="name" className={lbl}>Name</label>
                  <input id="name" name="name" required autoComplete="name" value={pref.name} onChange={set("name")} className={input} />
                </div>
                <div>
                  <label htmlFor="email" className={lbl}>Email (your copy goes here)</label>
                  <input id="email" name="email" type="email" required autoComplete="email" value={pref.email} onChange={set("email")} className={input} />
                </div>
                <div>
                  <label htmlFor="phone" className={lbl}>WhatsApp number</label>
                  <input id="phone" name="phone" type="tel" required inputMode="tel" autoComplete="tel" value={pref.phone} onChange={set("phone")} className={input} />
                </div>
              </div>
            </fieldset>

            {/* 02 Event */}
            <fieldset className="mt-12 border-t border-border pt-8">
              <legend className="font-mono-label text-muted-foreground">
                <span className="text-accent">02</span> · The event
              </legend>
              <p className={"mt-4 " + lbl}>Which one</p>
              <Chips name="event" options={EVENTS} value={event} onChange={setEvent} />
              {event[0] === "Other" && (
                <input name="eventOther" placeholder="What is it?" className={input} />
              )}
              <div className="mt-6 grid gap-6 sm:grid-cols-2">
                <div>
                  <label htmlFor="date" className={lbl}>Date</label>
                  <input id="date" name="date" type="date" required value={pref.date} onChange={set("date")} className={input} />
                </div>
                <div>
                  <label htmlFor="startTime" className={lbl}>Coverage starts at</label>
                  <input id="startTime" name="startTime" type="time" required className={input} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="venue" className={lbl}>Venue name and area</label>
                  <input id="venue" name="venue" required value={pref.venue} onChange={set("venue")} className={input} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="mapsUrl" className={lbl}>Google Maps link (optional)</label>
                  <input id="mapsUrl" name="mapsUrl" type="url" inputMode="url" placeholder="https://maps.app.goo.gl/…" className={input} />
                  <p className="mt-1.5 text-xs text-muted-foreground">In Google Maps, open the venue, tap Share, and paste the link here.</p>
                </div>
                <div>
                  <label htmlFor="city" className={lbl}>City</label>
                  <input id="city" name="city" required value={pref.city} onChange={set("city")} className={input} />
                </div>
              </div>
              <p className={"mt-6 " + lbl}>Setting</p>
              <Chips name="settingChip" options={SETTINGS} value={setting} onChange={setSetting} />
              <p className={"mt-6 " + lbl}>Hours of coverage</p>
              <Chips name="hoursChip" options={HOURS} value={hours} onChange={setHours} />
              <p className={"mt-6 " + lbl}>Guests</p>
              <Chips name="guestsChip" options={GUESTS} value={guests} onChange={setGuests} />
            </fieldset>

            {/* 03 Coverage */}
            <fieldset className="mt-12 border-t border-border pt-8">
              <legend className="font-mono-label text-muted-foreground">
                <span className="text-accent">03</span> · Coverage
              </legend>
              <p className="mt-4 text-foreground">
                <span className="font-display text-xl">Base, always:</span>{" "}
                <span className="text-muted-foreground">candid coverage by me, alone, for the hours above.</span>
              </p>
              <p className={"mt-6 " + lbl}>Focus</p>
              <Chips name="focusChip" options={FOCUS} value={focus} onChange={setFocus} />
              <p className={"mt-6 " + lbl}>Add-ons · each one changes the price</p>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {ADDONS.map((a) => {
                  const on = addons.includes(a.v);
                  return (
                    <li key={a.v}>
                      <label className={"flex cursor-pointer gap-3 border p-3 transition-colors " + (on ? "border-accent bg-accent/5" : "border-foreground/20 hover:border-accent")}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => setAddons(on ? addons.filter((x) => x !== a.v) : [...addons, a.v])}
                          className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-accent)]"
                        />
                        <span>
                          <span className="block font-display text-lg leading-tight">{a.v}</span>
                          <span className="block text-sm text-muted-foreground">{a.d}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {addons.includes("Something else") && (
                <input name="addonOther" placeholder="Describe it" className={input} />
              )}
            </fieldset>

            {/* 04 Limits */}
            <fieldset className="mt-12 border-t border-border pt-8">
              <legend className="font-mono-label text-muted-foreground">
                <span className="text-accent">04</span> · Limits and must-haves
              </legend>
              <div className="mt-4">
                <label htmlFor="noPhoto" className={lbl}>Anything or anyone not to photograph</label>
                <textarea id="noPhoto" name="noPhoto" rows={2} className={input} />
              </div>
              <label className="mt-6 flex cursor-pointer items-start gap-3">
                <input type="checkbox" name="privateEvent" value="Yes" className="mt-1 h-4 w-4 accent-[var(--color-accent)]" />
                <span>
                  <span className="block">Keep this event out of your portfolio.</span>
                  <span className="block text-sm text-muted-foreground">Nothing from it on the website or Instagram.</span>
                </span>
              </label>
              <div className="mt-6">
                <label htmlFor="mustHaves" className={lbl}>
                  Must-have people or moments · one per line · {mustHaveLines}/{MAX_MUST_HAVES}
                </label>
                <textarea
                  id="mustHaves"
                  name="mustHavesRaw"
                  rows={4}
                  value={mustHaves}
                  onChange={(e) => setMustHaves(e.target.value)}
                  placeholder={"Grandmother with the bride\nThe mehendi cone close-up"}
                  className={input}
                />
              </div>
            </fieldset>

            {/* 05 On the day */}
            <fieldset className="mt-12 border-t border-border pt-8">
              <legend className="font-mono-label text-muted-foreground">
                <span className="text-accent">05</span> · On the day
              </legend>
              <p className="mt-4 text-sm text-muted-foreground">Someone who is not the couple, knows the schedule and can be called.</p>
              <div className="mt-2 grid gap-6 sm:grid-cols-2">
                <div>
                  <label htmlFor="contactName" className={lbl}>Point of contact</label>
                  <input id="contactName" name="contactName" required className={input} />
                </div>
                <div>
                  <label htmlFor="contactPhone" className={lbl}>Their number</label>
                  <input id="contactPhone" name="contactPhone" type="tel" required inputMode="tel" className={input} />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="notes" className={lbl}>Anything else</label>
                  <textarea id="notes" name="notes" rows={2} className={input} />
                </div>
              </div>
            </fieldset>

            {/* Record */}
            <div className="mt-12 border-t border-border pt-8">
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" name="agreeBox" required className="mt-1 h-4 w-4 accent-[var(--color-accent)]" />
                <span>
                  I've read{" "}
                  <Link to="/terms" className="border-b border-foreground hover:border-accent hover:text-accent">
                    Terms &amp; how I work
                  </Link>
                  . This brief and the quote that follows are what we'll work from.
                </span>
              </label>
              {/* Honeypot: bots fill it, people never see it. */}
              <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="submit"
                  disabled={status === "sending" || !event.length}
                  className="rounded-full bg-accent px-6 py-3 font-mono-label text-sm text-background transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {status === "sending" ? "Sending…" : "Send the brief"}
                </button>
                {!event.length && <span className={lbl}>Pick the event type first.</span>}
                {status === "error" && (
                  <span className="text-sm text-muted-foreground">
                    Didn't go through.{" "}
                    <a href={mailto} className="border-b border-foreground hover:border-accent hover:text-accent">
                      Send it as an email instead
                    </a>
                    .
                  </span>
                )}
              </div>
            </div>
          </div>

          <aside className="md:col-span-4 lg:col-span-4 lg:col-start-9">
            <div className="border border-border p-6">
              <p className="font-mono-label text-muted-foreground">What happens next</p>
              <ol className="mt-4 space-y-3 text-sm">
                <li className="flex gap-3"><span className="font-mono-label text-accent">1</span>I read the brief and email you a copy.</li>
                <li className="flex gap-3"><span className="font-mono-label text-accent">2</span>I reply with a quote within a day: hours, price, overtime rate, travel.</li>
                <li className="flex gap-3"><span className="font-mono-label text-accent">3</span>A 30% advance holds the date.</li>
              </ol>
              <Link to="/terms" className="group mt-6 inline-flex items-center gap-2 border-b border-foreground pb-0.5 text-sm hover:border-accent hover:text-accent">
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
