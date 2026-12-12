/**
 * When the "Looking for a candid photographer?" modal may appear: at most twice
 * per browser, at most once per visit, never on pages where the visitor is
 * already filling in a form or reading the terms, and never again once they
 * have sent an enquiry, a brief or a testimonial.
 */
const SHOWN_KEY = "rms-engagement-shown";
const VISIT_KEY = "rms-engagement-visit";
const DONE_KEY = "rms-engagement-done";
export const ENGAGEMENT_MAX_SHOWS = 2;
const QUIET_PATHS = ["/contact", "/brief", "/terms"];

/** `path` is the locale-free pathname. */
export function engagementAllowed(path: string): boolean {
  if (QUIET_PATHS.includes(path) || path.startsWith("/stories/admin")) return false;
  try {
    if (localStorage.getItem(DONE_KEY)) return false;
    if (sessionStorage.getItem(VISIT_KEY)) return false;
    return Number(localStorage.getItem(SHOWN_KEY) || 0) < ENGAGEMENT_MAX_SHOWS;
  } catch {
    // Storage blocked: the shows can't be counted, so stay quiet.
    return false;
  }
}

export function recordEngagementShown() {
  try {
    localStorage.setItem(SHOWN_KEY, String(Number(localStorage.getItem(SHOWN_KEY) || 0) + 1));
    sessionStorage.setItem(VISIT_KEY, "1");
  } catch {
    // Nothing to record.
  }
}

/** Call after a successful form submission: the modal never shows again. */
export function markEngaged() {
  try {
    localStorage.setItem(DONE_KEY, "1");
  } catch {
    // Nothing to record.
  }
}
