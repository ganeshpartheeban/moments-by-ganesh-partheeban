/**
 * Site visit totals for the home TV feed (/tv-feed.json).
 *
 * Once an hour the Worker asks the Google Analytics Data API how many sessions
 * the website's own data stream has had, in total and today (property time),
 * and the result is stored in R2 as meta/visits.json for the feed to serve.
 *
 * Needs the Worker secrets GA_PROPERTY_ID, GA_SA_EMAIL and GA_SA_KEY (the
 * service account's PEM private key). GA_STREAM_ID narrows the count to one
 * data stream, which matters when the property also holds an app. Without the
 * secrets this does nothing. No imports, so it also runs in plain Node tests.
 */
export type VisitsEnv = {
  GA_PROPERTY_ID?: string;
  GA_STREAM_ID?: string;
  GA_SA_EMAIL?: string;
  GA_SA_KEY?: string;
};

export type Visits = { total: number; today: number; asOf: string };

const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

function b64url(data: ArrayBuffer | Uint8Array | string): string {
  const bytes =
    typeof data === "string"
      ? new TextEncoder().encode(data)
      : data instanceof Uint8Array
        ? data
        : new Uint8Array(data);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** PEM text (real newlines or literal "\n") -> DER bytes. */
function pemToDer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/\\n/g, "\n")
    .replace(/-----[^-]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** Service-account sign-in: a short-lived read-only access token. */
async function accessToken(email: string, pem: string, now: Date): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(
    JSON.stringify({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 600 }),
  )}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(pem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  );
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${b64url(sig)}`,
    }),
  });
  if (!res.ok) throw new Error(`Google sign-in failed: HTTP ${res.status}`);
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Google sign-in returned no token");
  return json.access_token;
}

type ReportRow = {
  dimensionValues?: Array<{ value?: string }>;
  metricValues?: Array<{ value?: string }>;
};

/** Sessions in total and today. Returns null when the secrets are not set. */
export async function fetchVisits(env: VisitsEnv, now: Date = new Date()): Promise<Visits | null> {
  if (!env.GA_PROPERTY_ID || !env.GA_SA_EMAIL || !env.GA_SA_KEY) return null;
  const token = await accessToken(env.GA_SA_EMAIL, env.GA_SA_KEY, now);
  const res = await fetch(
    `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(env.GA_PROPERTY_ID)}:runReport`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        dateRanges: [
          { startDate: "2015-08-14", endDate: "today", name: "all" },
          { startDate: "today", endDate: "today", name: "today" },
        ],
        metrics: [{ name: "sessions" }],
        ...(env.GA_STREAM_ID
          ? {
              dimensionFilter: {
                filter: { fieldName: "streamId", stringFilter: { value: env.GA_STREAM_ID } },
              },
            }
          : {}),
      }),
    },
  );
  if (!res.ok) {
    throw new Error(
      `Analytics report failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`,
    );
  }
  const json = (await res.json()) as { rows?: ReportRow[] };
  let total = 0;
  let today = 0;
  for (const row of json.rows ?? []) {
    const range = row.dimensionValues?.[row.dimensionValues.length - 1]?.value;
    const n = Number(row.metricValues?.[0]?.value ?? 0);
    if (!Number.isFinite(n)) continue;
    if (range === "today") today = n;
    else total = n;
  }
  return { total, today, asOf: now.toISOString() };
}
