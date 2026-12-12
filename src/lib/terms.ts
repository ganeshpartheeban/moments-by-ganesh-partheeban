/**
 * Content of the public "Terms & how I work" page (/terms). One plain sentence
 * per point, no prices: quotes carry the numbers, this page carries the rest.
 */

/** ISO date shown as "Last updated". */
export const TERMS_UPDATED = "2026-12-12";

export type TermsSummaryItem = { k: string; t: string };
export type TermsSection = { id: string; n: string; title: string; items: string[] };

/** The four facts most enquiries ask about. */
export const TERMS_SUMMARY: TermsSummaryItem[] = [
  { k: "30%", t: "advance confirms the date" },
  { k: "24 h", t: "every unedited photo" },
  { k: "7 days", t: "the edited set" },
  { k: "4 weeks", t: "links stay live" },
];

export const TERMS_SECTIONS: TermsSection[] = [
  {
    id: "coverage",
    n: "01",
    title: "Coverage",
    items: [
      "The base package is candid photography by me, personally, for up to 3 hours.",
      "Each hour beyond those 3 is an extra hour, charged separately; your quote shows how many.",
      "Coverage runs for the quoted hours from the agreed start time.",
      "Posed group and family photographs, directed portraits, a second photographer and travel outside Chennai are add-ons, quoted separately.",
      "Video, albums and prints aren't part of a photography package unless we've included them in your quote.",
      "A short list of must-have people or moments is always welcome.",
    ],
  },
  {
    id: "booking",
    n: "02",
    title: "Booking",
    items: [
      "Your date is confirmed once the advance is received: 30% of the total, or 50% for a next-day booking.",
      "The remaining balance is due on the event day.",
      "Same-day bookings aren't possible: every shoot needs a little planning.",
      "For an event tomorrow, call or WhatsApp me. A next-day booking is possible when the coverage starts at least 16 hours after you get in touch, at twice the usual price, with a 50% advance.",
      "Payment by UPI or bank transfer; the details come with your quote.",
      "Your brief, my quote and this page together form our agreement.",
    ],
  },
  {
    id: "changes",
    n: "03",
    title: "Changes",
    items: [
      "Need to move the date? Your advance carries over to the new date, subject to my availability.",
      "If you cancel, the advance isn't refunded, as the date was held for you. Nothing further is due.",
      "If illness or an emergency stops me from being there, everything you've paid is refunded within 7 days, and I'll help you find another photographer.",
      "If something beyond our control, like weather or a curfew, stops the event, the date moves and the advance carries over.",
    ],
  },
  {
    id: "on-the-day",
    n: "04",
    title: "On the day",
    items: [
      "Please share one point of contact who knows the schedule and can be reached on the day.",
      "Venue permissions, at temples, halls or clubs, are best arranged in advance.",
      "Let me know beforehand if there's anything or anyone you'd prefer not photographed.",
      "If the event runs past the booked hours, I'll stay when I can; extra hours are charged separately.",
      "Travel within Chennai is included. For events outside the city, travel and, when needed, stay are added at cost.",
    ],
  },
  {
    id: "delivery",
    n: "05",
    title: "Delivery",
    items: [
      "Within 24 hours: every unedited photograph (JPEG), via a Google Photos link.",
      "Within 7 days: the edited set, via a second link.",
      "Edits refine light and colour; faces and bodies are left as they are.",
      "If an edit doesn't feel right, tell me within 14 days and I'll revisit it.",
      "All unedited JPEGs are shared; RAW files are not.",
      "Links stay live for 4 weeks. Please download and back up your photographs within that time.",
      "I keep a private backup for six months, in case you ever need the photographs again.",
    ],
  },
  {
    id: "rights",
    n: "06",
    title: "Rights",
    items: [
      "Your photographs are yours to print, share and post, forever, with no watermark.",
      "The copyright remains with me, as is standard for photographers.",
      "I may share a few photographs in my portfolio and on Instagram. If you'd prefer I didn't, just let me know.",
      "Personal use is always fine. If a vendor or brand wants to use the photographs for their marketing, please ask me first.",
      "A credit to @ganeshpartheeban when you post is appreciated, never expected.",
    ],
  },
  {
    id: "if-things-go-wrong",
    n: "07",
    title: "If things go wrong",
    items: [
      "I carry backup equipment and back up every photograph the same night.",
      "Candid moments happen once. If timing changes or something gets in the way, a moment may be missed; that's the nature of candid coverage.",
      "If something goes wrong on my side, my responsibility is limited to refunding what you've paid for the event.",
      "If anything feels off, write to me first and we'll sort it out. Any dispute is handled under Indian law, in Chennai.",
    ],
  },
  {
    id: "quotes",
    n: "08",
    title: "Quotes",
    items: [
      "Every quote is prepared for your event: dates, hours, inclusions and price.",
      "A quote is valid for 7 days, or until the day before your event if that comes sooner.",
      "The price depends on the hours, the number of events, travel and any add-ons.",
      "Send an enquiry and you'll get a short form for your shoot details. Once you've filled it in, I reply with a quote within 12 hours.",
    ],
  },
  {
    id: "prices-and-tax",
    n: "09",
    title: "Prices and tax",
    items: [
      "Prices are final, with nothing added for tax. When your quote lists travel and stay outside Chennai at actual cost, those are paid as they come.",
      "I'm not registered under GST yet, so no GST is charged or included, and I can't issue GST tax invoices. If you need one, for a company booking say, please tell me before you book.",
      "You get a receipt for every payment, including the advance.",
    ],
  },
];
