# Enquiry intake: Apps Script

Drop-in replacement for the Google Apps Script behind the site forms. One script, two web app deployments:

- **Public** (Execute as: Me, Who has access: Anyone): the site posts enquiries and briefs here, and the brief page reads its prefill from it. Its `/exec` URL is `VITE_FORM_ENDPOINT`.
- **Owner tools** (Execute as: Me, Who has access: Only myself): the quote page. Its `/exec` URL goes in the `OWNER_TOOL_URL` Script property, so the links in the owner's emails open it.

## Install or update

1. Open the Google Sheet that holds the enquiries and copy its ID from the URL (`/d/<SHEET_ID>/edit`).
2. Extensions > Apps Script. Replace the contents of `Code.gs` with `apps-script/Code.gs` from this repo, then save.
3. Services (left sidebar) > + > Gmail API > Add. This lets the instant reply and the quote share one email thread. Without it, mail still goes out through MailApp, unthreaded.
4. Project Settings > Script properties (these override the `CONFIG` block):
   - `FORM_TOKEN`: must equal `VITE_FORM_TOKEN` used to build the site.
   - `SHEET_ID`: the sheet ID from step 1 (optional when the script is bound to that sheet).
   - `NOTIFY_EMAIL`: `ganeshpartheeban@gmail.com`.
   - `BROCHURE_URL`: `https://ganeshpartheeban.in/brochure.pdf`.
   - `OWNER_TOOL_URL`: the owner-tools `/exec` URL (step 6).
   - Optional: `PAYMENT_DETAILS` (shown under every quote, e.g. a UPI ID), `PRICES` (JSON overriding `PRICE_DEFAULTS`), `PRICE_EXCEPTIONS` (JSON list, e.g. `[{"match":"name","date":"2027-01-26","base":10000}]`, for a client quoted before a price change).
   - `LINK_SECRET` is created by the script the first time it signs a link. Leave it alone; changing it breaks links already sent.
5. Deploy > Manage deployments > the public deployment > edit > Version: New version > Deploy. The `/exec` URL stays the same, so the site needs no change.
6. First time only: Deploy > New deployment > Web app, Execute as: Me, Who has access: Only myself > Deploy. Copy its `/exec` URL into `OWNER_TOOL_URL`. On later updates, give this deployment a New version too.
7. Approve the permissions Google asks for (Sheets, Gmail, your email address, triggers).
8. In the editor choose `setupTriggers` and press Run once. This installs `dailyFollowUpDigest` at 9:00 IST daily.
9. Open the public `/exec` URL in a browser: you should see `{"ok":true,...}`.

## Flow

1. **Enquiry** (contact form): logged to `Enquiries` with a random `Ref`. The client gets an instant reply from the owner's Gmail, subject `Your <event> enquiry · Moments by Ganesh Partheeban`: their first name, that it is automatic, a reply within 12 hours, the owner's number, and a "Fill in your shoot details" button. That reply starts the thread; its id and subject are kept in the row. The owner gets the enquiry with a link to quote right away.
2. **Brief link**: `/brief?e=<ref>&k=<key>`, where the key is signed with `LINK_SECRET` (not the public form token). The brief page fetches `/exec?action=prefill&e=…&k=…` and fills only empty fields: name, email, phone, event, date, city. GA4 never sees the query string (see `src/lib/analytics.ts`).
3. **Brief** (`/brief`): logged to `Briefs` and, when the link's key checks out, tied to the enquiry (`Enquiry ref`, `Thread ID`, `Thread subject`); the enquiry's Status becomes `Brief received`. The client gets no email at this point. The owner gets every answer and a "Review and quote" link.
4. **Quote page** (owner only): opens from either link. Starting lines come from the brief: base ₹15,000 for up to 3 hours, ₹3,000 per extra hour (Full day = 8 hours), second photographer ₹8,000, group or directed portraits ₹3,000, outstation travel at actual cost. Edit, add or remove lines, set the advance (30%) and validity (7 days), add a personal note, preview, send a test to yourself, then send. The total can't go below ₹15,000 unless a `PRICE_EXCEPTIONS` entry matches the client.
5. **Quote email**: a reply in the same thread (`Re: <thread subject>`, In-Reply-To and References set), with the lines, total, advance, balance, validity, payment line, a link to the terms and the client's brief underneath. Without an enquiry thread, the first quote starts one (`Your quote · <event> · <date> · Moments by Ganesh Partheeban`) and revisions reply in it. The row records Quote sent, Quote total, Quote (JSON) and Status `Quoted`; the enquiry's Follow-up date moves to the quote's expiry.

## Security

- The quote page and its server functions (`quotePreview`, `quoteSend`) check that the signed-in user is the account the script runs as. Anyone else, including on the public deployment, gets JSON, never a page.
- The public deployment never serves HTML.
- Token check and the `website` honeypot on every post.
- Abuse limits (script cache): at most 20 owner notifications an hour across all forms, 30 instant replies a day and 2 per address, 3 brief notifications per address a day, 300 prefill lookups an hour. Over the limit, the row is still logged and no email goes out.
- Client text is escaped in every HTML email and on the quote page; the preview runs in a sandboxed frame.

## Sheets

- `Enquiries`: header row migrates by appending missing columns on the right (legacy names Location/IPLocation/UserAgent/Source are mapped). New rows are stored as text, so typed dates and phone numbers stay as typed; Timestamp and Follow-up date stay real dates.
- `Briefs`: one column per answer plus Status, Enquiry ref, Thread ID, Thread subject, Quote sent, Quote total, Quote, Owner notes.
- Daily digest: enquiries that are `New` or past follow-up (not Booked/Closed/Lost), and briefs still `New`, each with its quote link.
