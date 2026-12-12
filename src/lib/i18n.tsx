import { useRouter, useRouterState } from "@tanstack/react-router";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { localeFromHref, localizedPath } from "@/lib/locale-path";

export type Locale = "en" | "ta";

type Dict = Record<string, string>;

export const TRANSLATIONS: Record<Locale, Dict> = {
  en: {
    // Nav + brand
    "nav.work": "Work",
    "nav.about": "About",
    "nav.services": "Services",
    "tabs.work": "Work",
    "tabs.about": "About",
    "tabs.services": "Services",
    "tabs.features": "Features",
    "tabs.enquire": "Enquire",
    "nav.press": "Press",
    "nav.enquire": "Enquire",
    "header.brand.prefix": "Moments",
    "header.brand.suffix": "by Ganesh Partheeban",

    // Home · hero
    "home.hero.label": "Vol. I · Candid Documentary",
    "home.hero.line1": "Moments,",
    "home.hero.line2": "honestly",
    "home.hero.line3": "documented.",
    "home.hero.body":
      "Candid photography across weddings, concerts, and live events. No posing, no heavy edits · just the day as it happened.",
    "home.hero.cta.book": "Book your event",
    "home.hero.cta.instagram": "Enquire on Instagram",
    "home.hero.booking.window": "Bookings open now",

    // Home · selected work
    "home.work.label": "Selected frames",
    "home.work.title":
      "Quiet glances, loud laughter, and everything in between.",
    "home.work.viewServices": "View services →",
    "home.stories.label": "Stories",
    "home.stories.title.before": "Weddings, rituals,",
    "home.stories.title.accent": "performances",
    "home.stories.body":
      "Each card is one event, documented across the day. Tap to step inside.",
    "home.singles.label": "Other frames",
    "home.singles.title":
      "Standalone frames from elsewhere.",

    // Home · philosophy
    "home.philosophy.label": "Philosophy",
    "home.philosophy.title.before": "What makes the work",
    "home.philosophy.title.accent": "different",
    "philosophy.01.title": "Real over perfect",
    "philosophy.01.body": "Authentic emotion always outranks staged perfection.",
    "philosophy.02.title": "Fast delivery",
    "philosophy.02.body":
      "Photos land quickly, so you can share memories while they still feel fresh.",
    "philosophy.03.title": "Social-media ready",
    "philosophy.03.body":
      "Pre-cropped, colour-corrected exports for Instagram and WhatsApp ship with every gallery.",
    "philosophy.04.title": "Minimal editing",
    "philosophy.04.body":
      "Natural skin tones, true-to-life light. No heavy retouching.",
    "philosophy.05.title": "Solo coverage",
    "philosophy.05.body": "I personally photograph your event. One voice, one style.",
    "philosophy.06.title": "Event-based pricing",
    "philosophy.06.body":
      "One clear price per event, with 3 hours of coverage included. Extra hours are agreed upfront.",

    // Home · press strip
    "home.press.label": "Featured in",
    "home.press.title.before": "Photographs that",
    "home.press.title.accent": "travelled",
    "home.press.body":
      "Selected editorial features that have used my photographs · from national press to international reports.",
    "home.press.seeAll": "See all {{count}} features",

    // Home · final CTA
    "home.cta.label": "Let's talk",
    "home.cta.title.line1": "Less posing.",
    "home.cta.title.line2.before": "More",
    "home.cta.title.line2.accent": "living",
    "home.cta.body":
      "Send a note. Bookings confirmed by date availability.",
    "home.cta.button": "Enquire now",

    // About
    "about.label": "About",
    "about.headline.l1": "I believe the",
    "about.headline.l2": "best photographs",
    "about.headline.l3.before": "happen",
    "about.headline.l3.accent": "naturally",
    "about.body.p1":
      "I'm Ganesh Partheeban, a candid photographer based in India. I cover weddings, family functions, concerts, launches, and behind-the-scenes work · documenting laughter between friends, quiet glances, and the atmosphere that makes each event its own.",
    "about.body.p2":
      "I work solo, blending into the crowd instead of interrupting it. Before every shoot I learn the family, the close friends, and the key rituals, so the camera anticipates rather than reacts.",
    "about.portrait.caption": "Ganesh Partheeban · Tamil Nadu, India",
    "about.howIWork.label": "How I work",
    "about.howIWork.01.t": "Observe honestly",
    "about.howIWork.01.b":
      "Stay quiet. Watch first. Wait for the moment instead of building it.",
    "about.howIWork.02.t": "Interact comfortably",
    "about.howIWork.02.b":
      "Earn ease so people forget the camera is there. The frame relaxes with them.",
    "about.howIWork.03.t": "Capture as it unfolds",
    "about.howIWork.03.b":
      "Document the event the way it actually happens. Minimal interference, no styling.",
    "about.testimonials.label": "Words from clients",
    "about.testimonials.shareYours": "Share yours",
    "about.testimonialForm.name": "Your name",
    "about.testimonialForm.venue": "Event / place (optional)",
    "about.testimonialForm.message": "A few words",
    "about.testimonialForm.placeholder":
      "What was it like? What did you keep coming back to?",
    "about.testimonialForm.submit": "Share testimonial",
    "about.testimonialForm.sending": "Sending…",
    "about.testimonialForm.thanks": "Thank you. Your words mean a lot.",
    "about.specialization.label": "Specialization",
    "about.specialization.01": "Natural expressions",
    "about.specialization.02": "Real emotions",
    "about.specialization.03": "Quiet presence",
    "about.specialization.04": "Timeless visual storytelling",
    "about.cta": "Start a conversation",

    // Services
    "services.label": "Services",
    "services.headline.l1": "One photographer.",
    "services.headline.l2.before": "meaningful moment.",
    "services.headline.l2.accent": "Every",
    "services.comingSoon": "Coming soon",
    "services.enquire": "Enquire",
    "services.notifyMe": "Notify me",
    "services.pricing.from": "From",
    "services.pricing.unit": "per event",
    "services.pricing.note":
      "Event-based pricing, with 3 hours of coverage included. Extra hours, travel and stay quoted separately. Bookings confirmed by date availability.",
    "services.delivery.label": "Delivery",
    "services.delivery.title": "Fast and shareable.",
    "services.delivery.body":
      "Galleries land quickly so you can share them while the day still feels fresh.",
    "services.delivery.note.label": "Please note",
    "services.delivery.note.body":
      "All deliverables are digital. I do not provide printed albums, hard copies, or physical photo books.",
    "services.working.label": "Working style",
    "services.working.title": "I work quietly inside the event.",
    "services.working.01": "Observing interactions",
    "services.working.02": "Anticipating emotions",
    "services.working.03": "Capturing genuine reactions",
    "services.working.04": "Documenting meaningful moments naturally",
    "services.coverage.label": "Coverage area",
    "services.coverage.title": "Available across India.",
    "services.coverage.body":
      "Bookings accepted across the country. Most begin with a quick chat over WhatsApp or email.",
    "services.coverage.cta": "Check date availability",

    // Contact
    "contact.label": "Contact",
    "contact.headline.l1": "Get in touch",
    "contact.headline.l2.accent": "send a note",
    "contact.body":
      "Candid coverage across India. Replies within 12 hours.",
    "contact.card.fastestReply": "Fastest reply",
    "contact.card.fullBriefs": "For full briefs",
    "contact.testimonials.label": "Words from clients",
    "contact.faq.label": "FAQ",
    "contact.faq.title": "Frequently asked.",
    "contact.bookingEnquiry.label": "[ Booking enquiry ]",
    "contact.bookingEnquiry.headline.before": "Book a",
    "contact.bookingEnquiry.headline.accent": "date.",
    "contact.bookingEnquiry.body":
      "Fill in the form, or message me directly if that's quicker.",
    "contact.bookingEnquiry.basedIn": "Based in",
    "contact.bookingEnquiry.basedIn.value": "Chennai · Available across India",
    "contact.bookingEnquiry.footnote.l1": "Bookings confirmed by date availability.",
    "contact.bookingEnquiry.footnote.l2": "Travel & stay charges quoted separately.",
    "contact.form.name": "Your name",
    "contact.form.phone": "WhatsApp number",
    "contact.form.email": "Email (optional)",
    "contact.form.date": "Event date",
    "contact.form.date.unsure": "My date isn't fixed yet",
    "contact.form.date.missing": "Pick the date, or tick “My date isn't fixed yet”.",
    "contact.form.date.invalid":
      "Pick a date from tomorrow onwards. Same-day bookings aren't possible.",
    "contact.form.date.far":
      "Pick a date within the next three years, or tick “My date isn't fixed yet”.",
    "contact.form.date.nextDay":
      "That's tomorrow: a next-day booking is possible at twice the usual price, with a 50% advance, if the event starts at least {hours} hours from now. For the quickest answer, call or WhatsApp me on {phone}.",
    "contact.form.date.short":
      "That's in {days} days, so I'll reply within 12 hours, and the quote will need confirming by {by}.",
    "contact.form.city": "City",
    "contact.form.eventType": "Event type",
    "contact.form.budget": "Budget (₹ INR)",
    "contact.form.budget.1": "₹15,000 to ₹25,000",
    "contact.form.budget.2": "₹25,000 to ₹50,000",
    "contact.form.budget.3": "₹50,000 to ₹1,00,000",
    "contact.form.budget.4": "Above ₹1,00,000",
    "contact.form.budget.unsure": "Not sure yet",
    "contact.form.foundVia": "How did you find me?",
    "contact.form.foundVia.placeholder": "Choose one",
    "contact.form.foundVia.instagram": "Instagram",
    "contact.form.foundVia.google": "Google search",
    "contact.form.foundVia.maps": "Google Maps / Business Profile",
    "contact.form.foundVia.friend": "WhatsApp or a friend",
    "contact.form.foundVia.marketplace": "Wedding marketplace (WedMeGood etc.)",
    "contact.form.foundVia.press": "Press / Unsplash",
    "contact.form.foundVia.other": "Other",
    "contact.copyEmail": "Copy email",
    "contact.copied": "Copied",
    "contact.form.notes": "Tell me about it",
    "contact.form.notes.placeholder":
      "Who's getting married, what's the vibe, which functions, anything special I should know…",
    "contact.form.submit": "Send enquiry",
    "contact.form.sending": "Sending…",
    "contact.form.sent": "Thanks, I'll be in touch ✓",
    "contact.form.limit": "Limit reached",
    "contact.form.retry": "Try again ↻",
    "contact.form.sentNote":
      "Enquiry received. Check your inbox: I've sent a short form for your shoot details, and I'll reply personally within 12 hours.",
    "contact.form.sentNoteNoEmail": "Enquiry received. I'll reply personally within 12 hours.",
    "contact.form.sentNote.short":
      "Enquiry received. Your date is close, so I'll reply within 12 hours. Check your inbox for a short form for your shoot details.",
    "contact.form.sentNote.nextDay":
      "Enquiry received. As your event is tomorrow, please also call or WhatsApp me now on {phone}, and we can confirm today.",
    "contact.form.limitNote":
      "You've already sent five enquiries from this device. Please email ganeshpartheeban@gmail.com directly for any follow-up.",
    "contact.form.errorNote": "Couldn't send. Please email ganeshpartheeban@gmail.com directly.",

    // Press
    "press.label": "Press",
    "press.headline.before": "Photographs that",
    "press.headline.accent": "travelled",
    "press.headline.after": "the world.",
    "press.body":
      "A running list of editorial features that have used my photographs. From national newsrooms to international research reports · these are the places my frames have ended up.",
    "press.featuresLabel": "features",
    "press.andCounting": "and counting.",
    "press.readArticle": "Read article",
    "press.outro.label": "Have your photograph featured",
    "press.outro.title.before": "Editorial commissions",
    "press.outro.title.accent": "welcome",
    "press.outro.body":
      "If you're an editor or art director looking for India-based candid, documentary or event photography, get in touch.",

    // 404
    "404.label": "404 · Frame missing",
    "404.headline.l1": "This frame",
    "404.headline.l2.before": "got",
    "404.headline.l2.accent": "away",
    "404.body":
      "The page you're looking for has either moved or never existed. Even good photographers miss a frame sometimes.",
    "404.cta.primary": "Back to the work",
    "404.cta.secondary": "Or get in touch",

    // Modal
    "modal.label": "A note",
    "modal.headline.before": "Looking for a candid",
    "modal.headline.accent": "photographer",
    "modal.body": "Drop a note and I'll get back within 12 hours.",
    "modal.cta.enquire": "Enquire",
    "modal.cta.work": "Browse work",
    "modal.footnote": "",

    // Cookie
    "cookie.body":
      "This site uses minimal essential cookies for performance. No ads, no third-party tracking.",
    "cookie.dismiss": "OK, got it",

    // Footer
    "footer.coverage": "Coverage",
    "footer.coverage.area": "Available across India",
    "footer.coverage.note":
      "Travel and stay are billed separately from event coverage.",
    "footer.booking.badge": "Bookings open now",
    "footer.made": "Made with care · Tamil Nadu",
    "footer.index": "Index No. 01",
    "footer.tagline": "Photographs that feel like the moment itself.",
    "footer.contact": "Contact",
    "footer.google": "Google Business Profile",
    "floating.review": "Review on Google",
    "footer.googleReview": "Leave a Google review",
    "about.testimonials.googleReview": "Or leave a review on Google",
    "footer.copyright.suffix": "Ganesh Partheeban. Candid Photographer.",
    "footer.byline.l1": "Natural moments",
    "footer.byline.l2": "Real emotions",
    "footer.byline.l3": "Fast delivery",

    // Misc
    "language.toggle": "தமிழ்",
    "language.label": "Language",
    "common.close": "Close",
    "common.previous": "Previous",
    "common.next": "Next",

    // SEO pages, locale chrome and per-route meta
    "nav.igstories": "Stories",
    "tabs.stories": "Stories",
    "footer.idx.stories": "Fresh from the field",
    "meta.stories.title": "Stories · Behind the scenes with Ganesh Partheeban",
    "meta.stories.desc": "A live wall of Instagram stories from weddings, shoots and events, collected here as they are posted by Ganesh Partheeban.",
    "stories.label": "Stories",
    "stories.headline.before": "Days, as they",
    "stories.headline.accent": "happen",
    "stories.headline.after": ".",
    "stories.body": "Frames from weddings, shoots and the road in between. New stories land here on their own.",
    "stories.count": "stories",
    "stories.empty": "Nothing here yet. The first stories will appear soon.",
    "stories.open": "Open story",
    "stories.alt": "Story from {date}",
    "stories.shot": "Shot {date}",
    "stories.map": "Map",
    "stories.thisWeek": "This week",
    "nav.stories": "Stories",
    "seo.whereIShoot": "Where I shoot",
    "seo.otherPlaces": "Other places I shoot",
    "seo.questions": "Questions",
    "seo.goodToKnow": "Good to know.",
    "seo.cta.body": "Send the date, venue and a few lines. Bookings are confirmed by date availability.",
    "svc.comingSoon": "Coming soon",
    "svc.pricing": "Pricing",
    "svc.from": "From",
    "svc.perEvent": "per event",
    "svc.comingSoon.note": "Leave your email on the services page to be told when it launches.",
    "svc.pricing.note":
      "Event-based ({base}, with 3 hours of coverage included). Extra hours, travel and stay quoted separately. Digital delivery only.",
    "svc.enquireAbout": "Enquire about this",
    "svc.whatYouGet": "What you get",
    "svc.idealFor": "Ideal for",
    "svc.occasions": "Occasions & ceremonies",
    "svc.related": "Related stories",
    "svc.other": "Other services",
    "svc.cta.before": "Tell me about",
    "svc.cta.accent": "your day",
    "svc.cta.after": ".",
    "city.lead": "Candid photographer",
    "city.place.india": "across India",
    "city.place.in": "in {name}",
    "city.sub": "Weddings, events and family functions, photographed candidly. Based in Chennai, from ₹15,000 per event.",
    "city.venues": "Well-known venues & settings",
    "city.venues.note": "Listed for orientation. I photograph at any venue you choose.",
    "city.photograph": "What I photograph {place}",
    "city.stories.india": "Stories from across India",
    "city.stories.in": "Stories shot in {name}",
    "city.cta.india": "Planning something anywhere in India?",
    "city.cta.in": "Planning something in {name}?",
    "work.location": "Location",
    "work.documented": "Documented",
    "work.clickHint": "Click any frame to view it full-screen.",
    "work.cta.wedding": "Want a story like this for",
    "work.cta.other": "Want this kind of coverage for",
    "work.cta.accent": "your day",
    "work.cta.after": "?",
    "work.cta.body": "Send a note about your event. Bookings are confirmed by date availability.",
    "work.back": "← Back to all work",
    "work.tag.photographerIn": "Photographer in {name}",
    "work.moreIn": "More in {name}",
    "work.moreSvc": "More {name}",
    "work.moreStories": "More stories",
    "kind.wedding": "A wedding, in frames",
    "kind.concert": "A concert, in frames",
    "kind.ritual": "A ritual, in frames",
    "kind.events": "Concerts & events, in frames",
    "home.featured.label": "As featured in",
    "home.featured.all": "All features →",
    "footer.indexNo": "Index No.",
    "footer.idx.work": "The Work",
    "footer.idx.about": "The Photographer",
    "footer.idx.services": "Coverage & Offerings",
    "footer.idx.contact": "Reach Out",
    "footer.idx.press": "In Words",
    "footer.idx.terms": "How I Work",
    "footer.terms": "Terms & how I work",
    "plain.terms": "Terms",
    "footer.idx.story": "Story · {name}",
    "footer.idx.service": "Service · {name}",
    "footer.idx.city": "Where I shoot · {name}",
    "footer.idx.default": "Notes from the field",
    "language.ta": "தமிழ்",
    "language.en": "English",
    "language.switch": "Switch language",
    "meta.home.title": "Candid Wedding & Event Photographer in Chennai, India · Moments by Ganesh Partheeban",
    "meta.home.desc": "Candid wedding, reception, engagement, concert and event photography across India by Ganesh Partheeban. Based in Chennai, documenting moments as they happen · natural, honest, fast delivery.",
    "meta.about.title": "About Ganesh Partheeban · Candid Photographer in Chennai",
    "meta.about.desc": "Meet Ganesh Partheeban, an independent candid wedding and event photographer based in Chennai, Tamil Nadu. Documentary coverage across India · weddings, family functions, concerts, shows, behind-the-scenes.",
    "meta.services.title": "Photography Services · Weddings, Events, Concerts · Ganesh Partheeban",
    "meta.services.desc": "Candid photography services across India · weddings, receptions, engagement and pre-wedding, family and cultural events, concerts, shows and behind-the-scenes. Event-based pricing. Bookings from Chennai, Bengaluru and across India.",
    "meta.contact.title": "Contact · Book Candid Wedding & Event Photography · Ganesh Partheeban",
    "meta.contact.desc": "Book Ganesh Partheeban for candid wedding, reception, engagement, concert or event photography. Based in Chennai, available across India. Send an enquiry · replies within 12 hours.",
    "meta.press.title": "Press · Photographs by Ganesh Partheeban featured in editorial publications",
    "meta.press.desc": "Selected editorial features that have used Ganesh Partheeban's photographs · from The Hindu and NDTV Profit to UN ESCAP, Cornell University, and Condé Nast Traveller.",
    "meta.terms.title": "Terms & how I work · Ganesh Partheeban",
    "meta.terms.desc": "The rules for every shoot with Ganesh Partheeban, short: 30% advance holds the date, every unedited photograph within 24 hours, the edited set within 7 days, links live for 4 weeks, add-ons change the price.",
    "meta.brief.title": "Shoot brief · Tell Ganesh Partheeban what you need",
    "meta.brief.desc": "A three-minute brief for your event: date, venue, hours, focus and add-ons. Ganesh Partheeban reads it and emails your quote within 12 hours.",
    "meta.work.title": "{title} · {kind} · Ganesh Partheeban",
    "meta.work.desc": "A short photographic story from {title} · documented candidly by Ganesh Partheeban in {location}, {date}.",
    "meta.service.title": "{name} in Chennai & across India · Ganesh Partheeban",
    "meta.service.desc": "{short} Candid, documentary coverage by Ganesh Partheeban, based in Chennai and available across India. {price}",
    "meta.price.from": "From ₹15,000 per event.",
    "meta.price.soon": "Coming soon.",
    "meta.city.title": "Candid Photographer {place} · Weddings, Events & Family Functions",
    "meta.city.desc": "Candid wedding, event and family-function photography {place} by Ganesh Partheeban, based in Chennai. Event-based pricing from ₹15,000, digital delivery.",
    "meta.og.description": "Candid photography across India. Weddings, events, concerts, shows and behind-the-scenes. Natural moments, real emotions, fast delivery.",
  },
  ta: {
    "nav.igstories": "ஸ்டோரிகள்",
    "tabs.stories": "ஸ்டோரிகள்",
    "footer.idx.stories": "களத்திலிருந்து",
    "meta.stories.title": "ஸ்டோரிகள் · கணேஷ் பார்த்திபனின் திரைக்குப் பின்",
    "meta.stories.desc": "திருமணங்கள், படப்பிடிப்புகள், நிகழ்வுகளின் இன்ஸ்டாகிராம் ஸ்டோரிகள், பதிவிடப்படும்போதே இங்கே சேர்கின்றன.",
    "stories.label": "ஸ்டோரிகள்",
    "stories.headline.before": "நாட்கள், நடக்கும்",
    "stories.headline.accent": "விதமாகவே",
    "stories.headline.after": ".",
    "stories.body": "திருமணங்கள், படப்பிடிப்புகள், பயணங்களின் காட்சிகள். புதிய ஸ்டோரிகள் தானாகவே இங்கே சேரும்.",
    "stories.count": "ஸ்டோரிகள்",
    "stories.empty": "இன்னும் எதுவும் இல்லை. முதல் ஸ்டோரிகள் விரைவில் வரும்.",
    "stories.open": "ஸ்டோரியைத் திற",
    "stories.alt": "{date} அன்றைய ஸ்டோரி",
    "stories.shot": "{date} அன்று எடுத்தது",
    "stories.map": "வரைபடம்",
    "stories.thisWeek": "இந்த வாரம்",
    "nav.work": "வேலைகள்",
    "nav.about": "என்னைப் பற்றி",
    "nav.services": "சேவைகள்",
    "tabs.work": "வேலைகள்",
    "tabs.about": "பற்றி",
    "tabs.services": "சேவைகள்",
    "tabs.features": "சிறப்புக்கள்",
    "tabs.enquire": "தொடர்பு",
    "nav.press": "பதிப்புகள்",
    "nav.enquire": "கேட்க",
    "header.brand.prefix": "Moments",
    "header.brand.suffix": "by Ganesh Partheeban",

    "home.hero.label": "தொகுப்பு I · இயற்கையான ஆவணப்படுத்தல்",
    "home.hero.line1": "தருணங்கள்,",
    "home.hero.line2": "உண்மையாக",
    "home.hero.line3": "பதிவு செய்யப்பட்டவை.",
    "home.hero.body":
      "இயற்கையான தருணங்கள். உண்மையான உணர்வுகள். விரைவான டெலிவரி. திருமணங்கள், நிகழ்வுகள், இசை நிகழ்ச்சிகள், காட்சிகள் மற்றும் அதற்கு இடையேயான அனைத்தையும் இயற்கையாகப் படம்பிடிக்கும் ஒரு கேண்டிட் புகைப்படக்காரர். கட்டாய போஸ்கள் இல்லை, அதிக எடிட்டிங் இல்லை, செயற்கையான ஸ்டைலிங் இல்லை.",
    "home.hero.cta.book": "உங்கள் நிகழ்வை முன்பதிவு செய்யுங்கள்",
    "home.hero.cta.instagram": "Instagram-இல் தொடர்பு கொள்ளுங்கள்",
    "home.hero.booking.window": "இப்போது முன்பதிவு திறந்துள்ளது",

    "home.work.label": "தேர்ந்தெடுக்கப்பட்ட படங்கள்",
    "home.work.title":
      "அமைதியான பார்வைகள், உரத்த சிரிப்புகள், அதற்கிடையேயான அனைத்தும்.",
    "home.work.viewServices": "சேவைகளைப் பார்க்கவும் →",
    "home.stories.label": "கதைகள்",
    "home.stories.title.before": "திருமணங்கள், சடங்குகள்,",
    "home.stories.title.accent": "நிகழ்ச்சிகள்",
    "home.stories.body":
      "ஒவ்வொரு கார்டும் ஒரு நாள் முழுவதும் ஆவணப்படுத்தப்பட்ட கதை · உள்ளே நுழைய ஒன்றைத் தட்டுங்கள்.",
    "home.singles.label": "மற்ற காட்சிகள்",
    "home.singles.title": "மற்றும் வேறிடங்களிலிருந்து சில தனிக் காட்சிகள்.",

    "home.philosophy.label": "தத்துவம்",
    "home.philosophy.title.before": "என் வேலையை",
    "home.philosophy.title.accent": "தனித்துவமாக்குவது",
    "philosophy.01.title": "உண்மை, பரிபூரணத்தைவிட",
    "philosophy.01.body":
      "உண்மையான உணர்வு எப்போதும் செயற்கை பரிபூரணத்தை மிஞ்சும்.",
    "philosophy.02.title": "விரைவான டெலிவரி",
    "philosophy.02.body":
      "புதிதாக உணரும் வேளையிலேயே நினைவுகளை பகிர்வதற்காக படங்கள் விரைவாகக் கிடைக்கும்.",
    "philosophy.03.title": "சமூக ஊடகங்களுக்கு தயார்",
    "philosophy.03.body":
      "ஒவ்வொரு கேலரியிலும் Instagram, ஸ்டோரிஸ் மற்றும் WhatsApp-க்கான முன்-வெட்டப்பட்ட, வண்ணம் சரிசெய்யப்பட்ட ஏற்றுமதிகள் இடம்பெறும்.",
    "philosophy.04.title": "குறைந்தபட்ச எடிட்டிங்",
    "philosophy.04.body":
      "இயற்கையான தோல் நிறங்கள், யதார்த்தமான வெளிச்சம், உண்மைக்கு நிகரான தருணங்கள்.",
    "philosophy.05.title": "தனிமை கவரேஜ்",
    "philosophy.05.body":
      "உங்கள் நிகழ்வை நானே நேரடியாகப் படம்பிடிக்கிறேன். ஒரே குரல், ஒரே நடை.",
    "philosophy.06.title": "நிகழ்வு அடிப்படையிலான விலை",
    "philosophy.06.body":
      "ஒவ்வொரு நிகழ்வுக்கும் ஒரு தெளிவான விலை, அதில் 3 மணி நேரம் அடங்கும். கூடுதல் நேரம் முன்கூட்டியே ஒப்புக்கொள்ளப்படும்.",

    "home.press.label": "சிறப்பிடம் பெற்றவை",
    "home.press.title.before": "உலகம் முழுவதும்",
    "home.press.title.accent": "பயணித்த",
    "home.press.body":
      "எனது புகைப்படங்களை வெளியிட்ட தேர்ந்தெடுக்கப்பட்ட பதிப்புகள் · தேசிய பத்திரிகைகள் முதல் சர்வதேச அறிக்கைகள் வரை.",
    "home.press.seeAll": "அனைத்து {{count}} சிறப்பிடங்களைப் பார்க்கவும்",

    "home.cta.label": "பேசலாம்",
    "home.cta.title.line1": "குறைவான போஸ்கள்.",
    "home.cta.title.line2.before": "அதிக",
    "home.cta.title.line2.accent": "உயிர்ப்பு",
    "home.cta.body":
      "தருணத்தைப் போலவே உணரும் புகைப்படங்கள் வேண்டுமென்றால், ஒரு செய்தி அனுப்புங்கள். தேதி கிடைக்கும் தன்மையின் அடிப்படையில் முன்பதிவுகள் உறுதி செய்யப்படுகின்றன.",
    "home.cta.button": "இப்போதே கேட்கவும்",

    "about.label": "என்னைப் பற்றி",
    "about.headline.l1": "சிறந்த",
    "about.headline.l2": "புகைப்படங்கள்",
    "about.headline.l3.before": "என நம்புகிறேன்.",
    "about.headline.l3.accent": "இயற்கையாக நிகழ்கின்றன",
    "about.body.p1":
      "வணக்கம், நான் கணேஷ் பார்த்திபன், இந்தியாவை தளமாகக் கொண்ட ஒரு கேண்டிட் புகைப்படக்காரர். திருமணங்கள், குடும்ப விழாக்கள், இசை நிகழ்ச்சிகள், நேரடி நிகழ்ச்சிகள், கார்ப்பரேட் தொடக்க விழாக்கள், மற்றும் பின்னணி வேலைகள் என பல வகையான நிகழ்வுகளை நான் பதிவு செய்கிறேன். நண்பர்களுக்கிடையேயான சிரிப்பு, அமைதியான பார்வைகள், கலைஞர்கள் தங்கள் சொந்த உலகில், மற்றும் ஒவ்வொரு நிகழ்வையும் தனித்துவமாக்கும் சூழல் · இவ்வாறான உண்மையான மனித தருணங்களைப் பிடிக்க முயல்கிறேன்.",
    "about.body.p2":
      "நான் நிகழ்வுகளில் சுயமாக வேலை செய்கிறேன், கூட்டத்தோடு கூட்டமாகி, தருணங்களை இடையூறு செய்யாமல் இயற்கையாக ஆவணப்படுத்துகிறேன். ஒவ்வொரு நிகழ்வுக்கும் முன், தொடர்புடைய முக்கிய நபர்களை · குடும்ப உறுப்பினர்கள், நெருங்கிய நண்பர்கள், முக்கிய சடங்குகள், தனிப்பட்ட உறவுகள் · புரிந்துகொள்ள நேரம் ஒதுக்குகிறேன், அதனால் முக்கியமான தருணங்களை முன்கூட்டியே அறிய முடியும்.",
    "about.portrait.caption": "கணேஷ் பார்த்திபன் · தமிழ்நாடு, இந்தியா",
    "about.howIWork.label": "என் வேலை முறை",
    "about.howIWork.01.t": "உண்மையாக கவனிக்கவும்",
    "about.howIWork.01.b":
      "அமைதியாக இருங்கள். முதலில் கவனியுங்கள். தருணத்தை உருவாக்காமல் காத்திருங்கள்.",
    "about.howIWork.02.t": "இயல்பாக தொடர்பு கொள்ளுங்கள்",
    "about.howIWork.02.b":
      "மக்கள் கேமராவை மறக்கும் அளவுக்கு இயல்பாக இருக்கச் செய்யுங்கள். அதன் பின் காட்சி தானாக ஓய்வுபெறும்.",
    "about.howIWork.03.t": "நிகழும்போதே பிடியுங்கள்",
    "about.howIWork.03.b":
      "நிகழ்வு உண்மையில் நிகழும் விதத்தையே ஆவணப்படுத்துங்கள். குறைந்தபட்ச தலையீடு, ஸ்டைலிங் இல்லை.",
    "about.testimonials.label": "வாடிக்கையாளர் கருத்துகள்",
    "about.testimonials.shareYours": "உங்களுடையதை பகிருங்கள்",
    "about.testimonialForm.name": "உங்கள் பெயர்",
    "about.testimonialForm.venue": "நிகழ்வு / இடம் (விருப்பத்தேர்வு)",
    "about.testimonialForm.message": "சில வார்த்தைகள்",
    "about.testimonialForm.placeholder":
      "எப்படி இருந்தது? எது உங்களை மீண்டும் இழுத்து வந்தது?",
    "about.testimonialForm.submit": "கருத்தைப் பகிர",
    "about.testimonialForm.sending": "அனுப்புகிறது…",
    "about.testimonialForm.thanks": "நன்றி. உங்கள் வார்த்தைகள் மிகவும் முக்கியம்.",
    "about.specialization.label": "சிறப்பு",
    "about.specialization.01": "இயற்கையான வெளிப்பாடுகள்",
    "about.specialization.02": "உண்மையான உணர்வுகள்",
    "about.specialization.03": "குறைந்தபட்ச தலையீடு",
    "about.specialization.04": "காலத்தை மீறிய காட்சி கதைசொல்லல்",
    "about.cta": "உரையாடலைத் தொடங்குங்கள்",

    "services.label": "சேவைகள்",
    "services.headline.l1": "ஒரு புகைப்படக்காரர்.",
    "services.headline.l2.before": "முக்கியமான தருணம்.",
    "services.headline.l2.accent": "ஒவ்வொரு",
    "services.comingSoon": "விரைவில் வரும்",
    "services.enquire": "கேட்க",
    "services.notifyMe": "தெரிவிக்கவும்",
    "services.pricing.from": "தொடக்கம்",
    "services.pricing.unit": "ஒரு நிகழ்வுக்கு",
    "services.pricing.note":
      "நிகழ்வு அடிப்படையில் விலை; அதில் 3 மணி நேரம் அடங்கும். கூடுதல் நேரம், வெளியூர் நிகழ்வுகளுக்கான பயணம் மற்றும் தங்கும் கட்டணம் வெளிப்படையாக தனியாகக் கூறப்படும். தேதி கிடைக்கும் தன்மையின் அடிப்படையில் முன்பதிவுகள் உறுதி.",
    "services.delivery.label": "டெலிவரி",
    "services.delivery.title": "விரைவு, பகிர தயார்.",
    "services.delivery.body":
      "இன்றைய உலகில், தருணங்கள் உடனடியாக அன்பானவர்களுடன் பகிரப்பட வேண்டும். நிகழ்வுக்கு பிறகு விரைவில் நினைவுகளை மீண்டும் வாழவும் பகிரவும் தம்பதிகள் மற்றும் குடும்பங்களுக்கு எனது பணி முறை வடிவமைக்கப்பட்டுள்ளது.",
    "services.delivery.note.label": "குறிப்பு",
    "services.delivery.note.body":
      "அனைத்து டெலிவரிகளும் டிஜிட்டலாக உள்ளன. அச்சிடப்பட்ட ஆல்பங்கள், ஹார்ட் காப்பிகள், அல்லது இயற்பியல் புகைப்பட புத்தகங்கள் வழங்கப்படுவதில்லை.",
    "services.working.label": "வேலை முறை",
    "services.working.title": "நிகழ்வுக்குள் அமைதியாக வேலை செய்கிறேன்.",
    "services.working.01": "இடைவினைகளை கவனித்தல்",
    "services.working.02": "உணர்வுகளை முன்கூட்டியே அறிதல்",
    "services.working.03": "உண்மையான எதிர்வினைகளைப் பிடித்தல்",
    "services.working.04": "முக்கியமான தருணங்களை இயற்கையாக ஆவணப்படுத்தல்",
    "services.coverage.label": "சேவை வழங்கப்படும் இடம்",
    "services.coverage.title": "இந்தியா முழுவதும் கிடைக்கும்.",
    "services.coverage.body":
      "நாடு முழுவதிலுமிருந்து முன்பதிவுகளை ஏற்றுக்கொள்கிறேன். பயணம் மற்றும் தங்கும் கட்டணம் நிகழ்வுக் கட்டணத்திலிருந்து தனியாக வழங்கப்படும்.",
    "services.coverage.cta": "தேதி கிடைப்பதை சரிபார்க்க",

    "contact.label": "தொடர்பு",
    "contact.headline.l1": "உங்கள் நிகழ்வைப்",
    "contact.headline.l2.accent": "பற்றி பேசலாம்",
    "contact.body":
      "இயற்கையாகவும், உணர்ச்சிபூர்வமாகவும், தருணத்திற்கு உண்மையாகவும் உணரும் கேண்டிட் புகைப்படம் தேடுகிறீர்கள் எனில் ஒரு செய்தி அனுப்புங்கள். தேதி கிடைக்கும் தன்மையின் அடிப்படையில் முன்பதிவுகள் உறுதி.",
    "contact.card.fastestReply": "விரைவான பதில்",
    "contact.card.fullBriefs": "முழுமையான விவரங்களுக்கு",
    "contact.testimonials.label": "வாடிக்கையாளர் கருத்துகள்",
    "contact.faq.label": "கேள்விகள்",
    "contact.faq.title": "அடிக்கடி கேட்கப்படுபவை.",
    "contact.bookingEnquiry.label": "[ முன்பதிவு கேள்வி ]",
    "contact.bookingEnquiry.headline.before": "உங்கள் நிகழ்வைப்",
    "contact.bookingEnquiry.headline.accent": "பற்றி பேசலாம்.",
    "contact.bookingEnquiry.body":
      "இயற்கையாகவும், உணர்ச்சிபூர்வமாகவும், தருணத்திற்கு உண்மையாகவும் உணரும் கேண்டிட் புகைப்படம் தேடுகிறீர்கள் எனில் · கீழே தொடர்பு கொள்ளவும் அல்லது நேரடியாக செய்தி அனுப்பவும்.",
    "contact.bookingEnquiry.basedIn": "இடம்",
    "contact.bookingEnquiry.basedIn.value":
      "சென்னை · இந்தியா முழுவதும் கிடைக்கும்",
    "contact.bookingEnquiry.footnote.l1":
      "தேதி கிடைக்கும் தன்மையின் அடிப்படையில் முன்பதிவுகள் உறுதி.",
    "contact.bookingEnquiry.footnote.l2":
      "பயணம் & தங்கும் கட்டணம் தனியாகக் கூறப்படும்.",
    "contact.form.name": "உங்கள் பெயர்",
    "contact.form.phone": "வாட்ஸ்அப் எண்",
    "contact.form.email": "மின்னஞ்சல் (விருப்பத்தேர்வு)",
    "contact.form.date": "நிகழ்வு தேதி",
    "contact.form.date.unsure": "என் தேதி இன்னும் முடிவாகவில்லை",
    "contact.form.date.missing":
      "தேதியைத் தேர்ந்தெடுக்கவும், அல்லது “என் தேதி இன்னும் முடிவாகவில்லை” என்பதைத் தேர்வு செய்யவும்.",
    "contact.form.date.invalid":
      "நாளை அல்லது அதற்குப் பிறகான ஒரு தேதியைத் தேர்ந்தெடுக்கவும். அதே நாள் முன்பதிவு இயலாது.",
    "contact.form.date.far":
      "அடுத்த மூன்று ஆண்டுகளுக்குள் ஒரு தேதியைத் தேர்ந்தெடுக்கவும், அல்லது “என் தேதி இன்னும் முடிவாகவில்லை” என்பதைத் தேர்வு செய்யவும்.",
    "contact.form.date.nextDay":
      "அது நாளை. நிகழ்வு இப்போதிலிருந்து குறைந்தது {hours} மணி நேரம் கழித்துத் தொடங்கினால், வழக்கமான கட்டணத்தின் இரு மடங்கில், 50% முன்பணத்துடன், அடுத்த நாள் முன்பதிவு செய்யலாம். விரைவான பதிலுக்கு {phone} என்ற எண்ணில் அழைக்கவும் அல்லது வாட்ஸ்அப் செய்யவும்.",
    "contact.form.date.short":
      "அது இன்னும் {days} நாட்களில். 12 மணி நேரத்திற்குள் பதிலளிக்கிறேன்; கட்டண விவரத்தை {by}-க்குள் உறுதிசெய்ய வேண்டும்.",
    "contact.form.city": "நகரம்",
    "contact.form.eventType": "நிகழ்வு வகை",
    "contact.form.budget": "பட்ஜெட் (₹ INR)",
    "contact.form.budget.1": "₹15,000 முதல் ₹25,000 வரை",
    "contact.form.budget.2": "₹25,000 முதல் ₹50,000 வரை",
    "contact.form.budget.3": "₹50,000 முதல் ₹1,00,000 வரை",
    "contact.form.budget.4": "₹1,00,000க்கு மேல்",
    "contact.form.budget.unsure": "இன்னும் முடிவாகவில்லை",
    "contact.form.foundVia": "என்னை எப்படி கண்டுபிடித்தீர்கள்?",
    "contact.form.foundVia.placeholder": "ஒன்றைத் தேர்ந்தெடுங்கள்",
    "contact.form.foundVia.instagram": "இன்ஸ்டாகிராம்",
    "contact.form.foundVia.google": "கூகுள் தேடல்",
    "contact.form.foundVia.maps": "கூகுள் மேப்ஸ் / பிசினஸ் ப்ரொஃபைல்",
    "contact.form.foundVia.friend": "வாட்ஸ்அப் அல்லது நண்பர் மூலம்",
    "contact.form.foundVia.marketplace": "திருமண மார்க்கெட்பிளேஸ் (WedMeGood போன்றவை)",
    "contact.form.foundVia.press": "பத்திரிகை / Unsplash",
    "contact.form.foundVia.other": "மற்றவை",
    "contact.copyEmail": "மின்னஞ்சலை நகலெடு",
    "contact.copied": "நகலெடுக்கப்பட்டது",
    "contact.form.notes": "உங்கள் நிகழ்வைப் பற்றி",
    "contact.form.notes.placeholder":
      "யார் திருமணம் செய்கிறார்கள், எப்படிப்பட்ட வைப், எந்த சடங்குகள், நான் தெரிந்து கொள்ள வேண்டிய சிறப்பு விவரம்…",
    "contact.form.submit": "கேள்வியை அனுப்பு",
    "contact.form.sending": "அனுப்புகிறது…",
    "contact.form.sent": "நன்றி, விரைவில் தொடர்பு கொள்கிறேன் ✓",
    "contact.form.limit": "வரம்பை எட்டிவிட்டது",
    "contact.form.retry": "மீண்டும் முயற்சிக்கவும் ↻",
    "contact.form.sentNote":
      "கேள்வி பெறப்பட்டது. உங்கள் மின்னஞ்சலைப் பாருங்கள்: உங்கள் நிகழ்வு விவரங்களுக்கான சிறிய படிவம் ஒன்றை அனுப்பியுள்ளேன். 12 மணி நேரத்திற்குள் நானே பதிலளிக்கிறேன்.",
    "contact.form.sentNoteNoEmail": "கேள்வி பெறப்பட்டது. 12 மணி நேரத்திற்குள் நானே பதிலளிக்கிறேன்.",
    "contact.form.sentNote.short":
      "கேள்வி பெறப்பட்டது. உங்கள் தேதி நெருங்கியிருப்பதால், 12 மணி நேரத்திற்குள் பதிலளிக்கிறேன். உங்கள் நிகழ்வு விவரங்களுக்கான சிறிய படிவத்தை உங்கள் மின்னஞ்சலில் பாருங்கள்.",
    "contact.form.sentNote.nextDay":
      "கேள்வி பெறப்பட்டது. உங்கள் நிகழ்வு நாளை என்பதால், இப்போதே {phone} என்ற எண்ணில் அழைக்கவும் அல்லது வாட்ஸ்அப் செய்யவும்; இன்றே உறுதிசெய்யலாம்.",
    "contact.form.limitNote":
      "இந்த சாதனத்திலிருந்து ஐந்து கேள்விகளை ஏற்கனவே அனுப்பிவிட்டீர்கள். தொடர்புக்கு ganeshpartheeban@gmail.com என்ற முகவரிக்கு நேரடியாக மின்னஞ்சல் அனுப்பவும்.",
    "contact.form.errorNote":
      "அனுப்ப முடியவில்லை. ganeshpartheeban@gmail.com என்ற முகவரிக்கு நேரடியாக மின்னஞ்சல் அனுப்பவும்.",

    "press.label": "பதிப்புகள்",
    "press.headline.before": "உலகம் முழுவதும்",
    "press.headline.accent": "பயணித்த",
    "press.headline.after": "புகைப்படங்கள்.",
    "press.body":
      "எனது புகைப்படங்களை வெளியிட்ட பதிப்புகளின் தொடர்ச்சியான பட்டியல். தேசிய செய்தி அலுவலகங்கள் முதல் சர்வதேச ஆராய்ச்சி அறிக்கைகள் வரை · என் காட்சிகள் தோன்றிய இடங்கள் இவை.",
    "press.featuresLabel": "சிறப்பிடங்கள்",
    "press.andCounting": "எண்ணிக்கை அதிகரித்து வருகிறது.",
    "press.readArticle": "கட்டுரையைப் படிக்க",
    "press.outro.label": "உங்கள் புகைப்படத்தை இடம்பெறச் செய்யுங்கள்",
    "press.outro.title.before": "தலையங்க வேலைகளும்",
    "press.outro.title.accent": "வரவேற்கப்படுகின்றன",
    "press.outro.body":
      "இந்தியாவை தளமாகக் கொண்ட கேண்டிட், ஆவண, அல்லது நிகழ்வு புகைப்படம் தேடும் ஆசிரியர் அல்லது கலை இயக்குநராக இருந்தால், தொடர்பு கொள்ளுங்கள்.",

    "404.label": "404 · காட்சி காணவில்லை",
    "404.headline.l1": "இந்த காட்சி",
    "404.headline.l2.before": "தப்பிச்",
    "404.headline.l2.accent": "சென்றது",
    "404.body":
      "நீங்கள் தேடும் பக்கம் நகர்த்தப்பட்டிருக்கலாம் அல்லது இருந்திருக்காது. நல்ல புகைப்படக்காரர்களும் சில காட்சிகளை இழக்கிறார்கள்.",
    "404.cta.primary": "வேலைகளுக்குத் திரும்ப",
    "404.cta.secondary": "அல்லது தொடர்பு கொள்ள",

    "modal.label": "ஒரு குறிப்பு",
    "modal.headline.before": "உங்கள் சிறந்த",
    "modal.headline.accent": "தருணங்களை",
    "modal.body":
      "தொடர்பு கொண்டு உங்கள் நிகழ்வைப் பற்றி பேசலாம். அல்லது வேலையை முதலில் ஒரு பார்வை பார்க்க விரும்பினால், அதையும் செய்யலாம்.",
    "modal.cta.enquire": "கேட்க",
    "modal.cta.work": "முதலில் வேலையைப் பார்க்க",
    "modal.footnote":
      "தேதி கிடைப்பின் அடிப்படையில் முன்பதிவுகள் உறுதி · 12 மணி நேரத்திற்குள் பதில்",

    "cookie.body":
      "இந்த தளம் செயல்திறனுக்காக மட்டுமே குறைந்தபட்ச அத்தியாவசிய cookies-களைப் பயன்படுத்துகிறது. விளம்பரம் இல்லை, மூன்றாம் தரப்பு கண்காணிப்பு இல்லை.",
    "cookie.dismiss": "சரி, புரிந்தது",

    "footer.coverage": "சேவை வழங்கப்படும் இடம்",
    "footer.coverage.area": "இந்தியா முழுவதும் கிடைக்கும்",
    "footer.coverage.note":
      "பயணம் மற்றும் தங்கும் செலவுகள் நிகழ்வுக் கட்டணத்திலிருந்து தனியாக வழங்கப்படும்.",
    "footer.booking.badge": "இப்போது முன்பதிவு திறந்துள்ளது",
    "footer.made": "அன்புடன் உருவாக்கப்பட்டது · தமிழ்நாடு",
    "footer.index": "தொகுப்பு எண் 01",
    "footer.tagline": "தருணத்தைப் போலவே உணரும் புகைப்படங்கள்.",
    "footer.contact": "தொடர்பு",
    "footer.google": "கூகுள் வணிகப் பக்கம்",
    "floating.review": "கூகுளில் விமர்சனம்",
    "footer.googleReview": "கூகுளில் விமர்சனம் எழுதுங்கள்",
    "about.testimonials.googleReview": "அல்லது கூகுளில் ஒரு விமர்சனம் எழுதுங்கள்",
    "footer.copyright.suffix": "Ganesh Partheeban. கேண்டிட் புகைப்படக்காரர்.",
    "footer.byline.l1": "இயற்கையான தருணங்கள்",
    "footer.byline.l2": "உண்மையான உணர்வுகள்",
    "footer.byline.l3": "விரைவான டெலிவரி",

    "language.toggle": "English",
    "language.label": "மொழி",
    "common.close": "மூடு",
    "common.previous": "முந்தைய",
    "common.next": "அடுத்த",

    // SEO pages, locale chrome and per-route meta
    "nav.stories": "கதைகள்",
    "seo.whereIShoot": "நான் புகைப்படம் எடுக்கும் இடங்கள்",
    "seo.otherPlaces": "நான் செல்லும் பிற இடங்கள்",
    "seo.questions": "கேள்விகள்",
    "seo.goodToKnow": "தெரிந்துகொள்ள வேண்டியவை.",
    "seo.cta.body": "தேதி, இடம் மற்றும் சில வரிகளை அனுப்புங்கள். தேதி கிடைப்பின் அடிப்படையில் முன்பதிவுகள் உறுதி செய்யப்படும்.",
    "svc.comingSoon": "விரைவில்",
    "svc.pricing": "கட்டணம்",
    "svc.from": "தொடக்கம்",
    "svc.perEvent": "ஒரு நிகழ்வுக்கு",
    "svc.comingSoon.note": "இது தொடங்கும்போது அறிய, சேவைகள் பக்கத்தில் உங்கள் மின்னஞ்சலைப் பகிருங்கள்.",
    "svc.pricing.note":
      "கட்டணம் நிகழ்வு அடிப்படையிலானது (₹15,000 முதல், அதில் 3 மணி நேரம் அடங்கும்). கூடுதல் நேரம், பயணம் மற்றும் தங்குமிடச் செலவுகள் தனியாக வழங்கப்படும். டிஜிட்டல் டெலிவரி மட்டும்.",
    "svc.enquireAbout": "இதைப் பற்றி விசாரிக்க",
    "svc.whatYouGet": "உங்களுக்குக் கிடைப்பவை",
    "svc.idealFor": "இவர்களுக்கு ஏற்றது",
    "svc.occasions": "நிகழ்வுகள் மற்றும் சடங்குகள்",
    "svc.related": "தொடர்புடைய கதைகள்",
    "svc.other": "பிற சேவைகள்",
    "svc.cta.before": "உங்கள்",
    "svc.cta.accent": "நாளைப் பற்றி",
    "svc.cta.after": " சொல்லுங்கள்.",
    "city.lead": "கேண்டிட் புகைப்படக்காரர்",
    "city.place.india": "இந்தியா முழுவதும்",
    "city.place.in": "{name} பகுதியில்",
    "city.sub": "திருமணங்கள், நிகழ்வுகள் மற்றும் குடும்ப விழாக்கள் இயல்பாகப் பதிவு செய்யப்படும். சென்னையை தளமாகக் கொண்டு, ஒரு நிகழ்வுக்கு ₹15,000 முதல்.",
    "city.venues": "பிரபலமான இடங்கள் மற்றும் சூழல்கள்",
    "city.venues.note": "ஒரு பார்வைக்காக மட்டும் பட்டியலிடப்பட்டுள்ளது. நீங்கள் தேர்ந்தெடுக்கும் எந்த இடத்திலும் நான் புகைப்படம் எடுப்பேன்.",
    "city.photograph": "{place} நான் எடுக்கும் புகைப்படங்கள்",
    "city.stories.india": "இந்தியா முழுவதிலிருந்தும் கதைகள்",
    "city.stories.in": "{name} பகுதியில் எடுத்த கதைகள்",
    "city.cta.india": "இந்தியாவில் எங்காவது ஒரு நிகழ்வைத் திட்டமிடுகிறீர்களா?",
    "city.cta.in": "{name} பகுதியில் ஒரு நிகழ்வைத் திட்டமிடுகிறீர்களா?",
    "work.location": "இடம்",
    "work.documented": "பதிவு செய்யப்பட்டது",
    "work.clickHint": "எந்தப் படத்தையும் தட்டினால் முழுத்திரையில் பார்க்கலாம்.",
    "work.cta.wedding": "இது போன்ற ஒரு கதையை",
    "work.cta.other": "இந்த மாதிரியான பதிவை",
    "work.cta.accent": "உங்கள் நாளுக்கும்",
    "work.cta.after": " விரும்புகிறீர்களா?",
    "work.cta.body": "உங்கள் நிகழ்வைப் பற்றி ஒரு குறிப்பை அனுப்புங்கள். தேதி கிடைப்பின் அடிப்படையில் முன்பதிவுகள் உறுதி செய்யப்படும்.",
    "work.back": "← அனைத்து வேலைகளுக்கும் திரும்ப",
    "work.tag.photographerIn": "{name} பகுதியில் புகைப்படக்காரர்",
    "work.moreIn": "{name} பகுதியில் மேலும்",
    "work.moreSvc": "மேலும்: {name}",
    "work.moreStories": "மேலும் கதைகள்",
    "kind.wedding": "ஒரு திருமணம், படங்களில்",
    "kind.concert": "ஒரு இசை நிகழ்ச்சி, படங்களில்",
    "kind.ritual": "ஒரு சடங்கு, படங்களில்",
    "kind.events": "இசை நிகழ்ச்சிகள் மற்றும் நிகழ்வுகள், படங்களில்",
    "home.featured.label": "இவற்றில் இடம்பெற்றது",
    "home.featured.all": "அனைத்து செய்திகளும் →",
    "footer.indexNo": "தொகுப்பு எண்",
    "footer.idx.work": "படைப்புகள்",
    "footer.idx.about": "புகைப்படக்காரர்",
    "footer.idx.services": "சேவைகள் மற்றும் வசதிகள்",
    "footer.idx.contact": "தொடர்புக்கு",
    "footer.idx.press": "செய்திகளில்",
    "footer.idx.terms": "நான் பணிபுரியும் முறை",
    "footer.terms": "விதிமுறைகள் · நான் பணிபுரியும் முறை",
    "plain.terms": "விதிமுறைகள்",
    "footer.idx.story": "கதை · {name}",
    "footer.idx.service": "சேவை · {name}",
    "footer.idx.city": "நான் செல்லும் இடம் · {name}",
    "footer.idx.default": "களத்திலிருந்து குறிப்புகள்",
    "language.ta": "தமிழ்",
    "language.en": "English",
    "language.switch": "மொழியை மாற்ற",
    "meta.home.title": "சென்னையில் கேண்டிட் திருமண மற்றும் நிகழ்வு புகைப்படக்காரர் · Moments by Ganesh Partheeban",
    "meta.home.desc": "கணேஷ் பார்த்திபன் எடுக்கும் கேண்டிட் திருமணம், வரவேற்பு, நிச்சயதார்த்தம், இசை நிகழ்ச்சி மற்றும் நிகழ்வு புகைப்படங்கள், இந்தியா முழுவதும். சென்னையை தளமாகக் கொண்டு, தருணங்களை நடக்கும்போதே இயல்பாகவும் நேர்மையாகவும் விரைவாகவும் பதிவு செய்கிறோம்.",
    "meta.about.title": "கணேஷ் பார்த்திபன் பற்றி · சென்னையின் கேண்டிட் புகைப்படக்காரர்",
    "meta.about.desc": "சென்னையை தளமாகக் கொண்ட தனிப்புகைப்படக்காரர் கணேஷ் பார்த்திபனை அறிந்துகொள்ளுங்கள். இந்தியா முழுவதும் திருமணங்களையும் நிகழ்வுகளையும் இயல்பாகப் பதிவு செய்கிறார்.",
    "meta.services.title": "புகைப்பட சேவைகள் மற்றும் கட்டணம் · கணேஷ் பார்த்திபன்",
    "meta.services.desc": "இந்தியா முழுவதும் கேண்டிட் திருமணம், வரவேற்பு, நிச்சயதார்த்தம், இசை நிகழ்ச்சி மற்றும் நிகழ்வு புகைப்படங்கள். நிகழ்வு அடிப்படையிலான கட்டணம் ₹15,000 முதல், டிஜிட்டல் டெலிவரி.",
    "meta.contact.title": "கேண்டிட் புகைப்படக்காரரை முன்பதிவு செய்ய · கணேஷ் பார்த்திபனைத் தொடர்பு கொள்ளுங்கள்",
    "meta.contact.desc": "இந்தியா முழுவதும் கேண்டிட் திருமண அல்லது நிகழ்வு புகைப்படத்திற்கு முன்பதிவு செய்ய, உங்கள் தேதி, இடம் மற்றும் நிகழ்வு விவரங்களை அனுப்புங்கள்.",
    "meta.press.title": "செய்திகள் மற்றும் சிறப்புக் கட்டுரைகள் · கணேஷ் பார்த்திபன்",
    "meta.press.desc": "கணேஷ் பார்த்திபனின் கேண்டிட் புகைப்படங்களை வெளியிட்ட இதழ்கள் மற்றும் தளங்கள்.",
    "meta.work.title": "{title} · {kind} · கணேஷ் பார்த்திபன்",
    "meta.work.desc": "{title} நிகழ்விலிருந்து ஒரு சிறிய புகைப்படக் கதை · {location}, {date} அன்று கணேஷ் பார்த்திபனால் இயல்பாகப் பதிவு செய்யப்பட்டது.",
    "meta.service.title": "{name} · சென்னை மற்றும் இந்தியா முழுவதும் · கணேஷ் பார்த்திபன்",
    "meta.service.desc": "{short} சென்னையை தளமாகக் கொண்ட கணேஷ் பார்த்திபனின் கேண்டிட் ஆவணப் பதிவு, இந்தியா முழுவதும் கிடைக்கும். {price}",
    "meta.price.from": "ஒரு நிகழ்வுக்கு ₹15,000 முதல்.",
    "meta.price.soon": "விரைவில்.",
    "meta.city.title": "கேண்டிட் புகைப்படக்காரர் {place} · திருமணங்கள், நிகழ்வுகள் மற்றும் குடும்ப விழாக்கள்",
    "meta.city.desc": "{place} கணேஷ் பார்த்திபனின் கேண்டிட் திருமண, நிகழ்வு மற்றும் குடும்ப விழா புகைப்படங்கள். சென்னையை தளமாகக் கொண்டவர். நிகழ்வு அடிப்படையிலான கட்டணம் ₹15,000 முதல், டிஜிட்டல் டெலிவரி.",
    "meta.og.description": "இந்தியா முழுவதும் கேண்டிட் புகைப்படம்: திருமணங்கள், நிகழ்வுகள், இசை நிகழ்ச்சிகள் மற்றும் திரைக்குப் பின்னால். இயல்பான தருணங்கள், உண்மையான உணர்வுகள், விரைவான டெலிவரி.",
  },
};

export const STORAGE_KEY = "rms-locale";

export type TFn = (key: string, vars?: Record<string, string | number>) => string;

/** Non-hook translator, for head() functions and server code. */
export function translate(
  locale: Locale,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const raw = TRANSLATIONS[locale][key] ?? TRANSLATIONS.en[key] ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

type Ctx = {
  locale: Locale;
  /** Switches language by navigating to the other locale's URL. */
  setLocale: (l: Locale) => void;
  t: TFn;
};

const I18nContext = createContext<Ctx>({
  locale: "en",
  setLocale: () => {},
  t: (k, v) => translate("en", k, v),
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  // The URL is the source of truth: /ta/... is Tamil, everything else English.
  const locale = useRouterState({ select: (s) => localeFromHref(s.location.publicHref) });

  const setLocale = useCallback(
    (l: Locale) => {
      try {
        localStorage.setItem(STORAGE_KEY, l);
      } catch {
        // ignore
      }
      const { location } = router.state;
      if (localeFromHref(location.publicHref) === l) return;
      try {
        window.dispatchEvent(new CustomEvent("moments:language", { detail: { locale: l } }));
      } catch {
        // ignore
      }
      const hash = location.hash ? `#${location.hash.replace(/^#/, "")}` : "";
      router.history.push(localizedPath(l, location.pathname) + location.searchStr + hash);
    },
    [router],
  );

  const t = useCallback<TFn>((key, vars) => translate(locale, key, vars), [locale]);

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
