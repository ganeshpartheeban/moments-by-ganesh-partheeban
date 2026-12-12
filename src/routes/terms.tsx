import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, Sparkle } from "@/components/icons";
import { buildBreadcrumbLD, ldScriptBody } from "@/lib/seo";
import { TERMS_SECTIONS, TERMS_SUMMARY, TERMS_UPDATED } from "@/lib/terms";
import { translate, type Locale } from "@/lib/i18n";

export const Route = createFileRoute("/terms")({
  head: ({ match }) => {
    const locale = (match.context as { locale: Locale }).locale;
    const tr = (k: string) => translate(locale, k);
    return {
      meta: [
        { title: tr("meta.terms.title") },
        { name: "description", content: tr("meta.terms.desc") },
        { property: "og:title", content: tr("meta.terms.title") },
        { property: "og:description", content: tr("meta.terms.desc") },
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: ldScriptBody(
            buildBreadcrumbLD([
              { name: "Work", url: "/" },
              { name: "Terms", url: "/terms" },
            ]),
          ),
        } as Record<string, string>,
      ],
    };
  },
  component: TermsPage,
});

const updatedFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

function TermsPage() {
  const updated = updatedFmt.format(new Date(`${TERMS_UPDATED}T00:00:00+05:30`));
  return (
    <div>
      <section className="mx-auto max-w-[1800px] px-4 pt-12 pb-10 sm:px-6 sm:pt-16 sm:pb-12 md:px-10 md:pt-20 md:pb-14">
        <p className="inline-flex items-center gap-2 font-mono-label text-muted-foreground">
          <Sparkle className="h-3.5 w-3.5 text-accent" />
          Terms &amp; how I work
        </p>
        <div className="mt-6 grid gap-8 md:grid-cols-12 md:gap-16">
          <h1 className="font-display text-4xl leading-[1] tracking-tight text-balance sm:text-5xl md:col-span-7 md:text-7xl">
            How I work, in <em className="not-italic text-accent">short</em>.
          </h1>
          <div className="md:col-span-5">
            <p className="text-muted-foreground md:text-lg">
              A few simple things that apply to every shoot. Your quote carries the dates, hours and price; this page covers the rest.
            </p>
            <Link
              to="/brief"
              className="group mt-6 inline-flex items-center gap-2 border-b border-foreground pb-1 font-display text-lg transition-colors hover:border-accent hover:text-accent"
            >
              Fill in the shoot brief
              <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>
            <p className="mt-6 font-mono-label text-xs text-muted-foreground">Last updated {updated}</p>
          </div>
        </div>

        <dl className="mt-10 grid gap-px overflow-hidden border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {TERMS_SUMMARY.map((s) => (
            <div key={s.k} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 bg-background p-5 sm:p-6">
              <dt className="font-display text-3xl tracking-tight text-accent sm:text-4xl">{s.k}</dt>
              <dd className="font-display text-lg leading-tight sm:text-xl">{s.t}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="border-t border-border">
        <div className="mx-auto grid max-w-[1800px] gap-px bg-border md:grid-cols-2">
          {TERMS_SECTIONS.map((s) => (
            <section key={s.id} id={s.id} aria-labelledby={`terms-${s.id}`} className="scroll-mt-24 bg-background px-4 py-10 sm:px-6 sm:py-12 md:px-10">
              <p className="font-mono-label text-muted-foreground">
                <span className="text-accent">{s.n}</span>
              </p>
              <h2 id={`terms-${s.id}`} className="mt-2 font-display text-3xl leading-[1.05] tracking-tight sm:text-4xl">
                {s.title}
              </h2>
              <ul className="mt-6 space-y-3">
                {s.items.map((it) => (
                  <li key={it} className="flex gap-3 text-foreground">
                    <span aria-hidden className="mt-[0.7em] h-1.5 w-1.5 shrink-0 bg-accent" />
                    <span>{it}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>

      <section className="border-t border-border bg-secondary/40">
        <div className="mx-auto max-w-[1800px] px-4 py-10 sm:px-6 sm:py-14 md:px-10 md:py-16">
          <div className="grid items-end gap-8 md:grid-cols-12">
            <h2 className="font-display text-4xl leading-[1] tracking-tight text-balance sm:text-5xl md:col-span-8 md:text-6xl">
              Have a question or a special request? <em className="not-italic text-accent">Ask</em> before booking.
            </h2>
            <div className="md:col-span-4">
              <Link
                to="/brief"
                className="group inline-flex items-center gap-2 border-b border-foreground pb-1 font-display text-lg transition-colors hover:border-accent hover:text-accent"
              >
                Start the brief
                <ArrowUpRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
