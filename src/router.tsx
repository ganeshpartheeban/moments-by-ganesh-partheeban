import { QueryClient } from "@tanstack/react-query";
import { createRouter, parseSearchWith, stringifySearchWith } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { rewriteForLocale, type SiteLocale } from "./lib/locale-path";
import { init as initAnalytics, trackPageView } from "./lib/analytics";

// Link codes in addresses (the brief link's e, k and s, the stories admin key) are hex
// strings of 8 or more characters. The default search handling JSON-parses every value, so
// a code such as "83844774e4874867" or "1234e567" reads as a number, and the server
// redirects to a mangled address ("e=Infinity") that no longer opens the form. Keep such
// values exactly as sent. (All-digit codes already round-trip as numbers.)
const RAW_CODE = /^[0-9a-fA-F]{8,128}$/;
const parseSearch = parseSearchWith((v) => (RAW_CODE.test(v) ? v : JSON.parse(v)));
const stringifySearch = stringifySearchWith(JSON.stringify, (v) => {
  if (RAW_CODE.test(v)) throw new Error("keep as written");
  return JSON.parse(v);
});

export const getRouter = () => {
  const queryClient = new QueryClient();

  // Per-router (so per-request on the server) record of the URL locale.
  let urlLocale: SiteLocale = "en";

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    parseSearch,
    stringifySearch,
    rewrite: rewriteForLocale(
      () => urlLocale,
      (l) => {
        urlLocale = l;
      },
    ),
  });

  if (typeof window !== "undefined") {
    initAnalytics();
    // Fires after the initial load and after every client navigation.
    router.subscribe("onResolved", () => trackPageView());
    trackPageView(); // initial load (deduped against onResolved)
  }

  return router;
};
