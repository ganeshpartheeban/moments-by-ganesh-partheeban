import { createFileRoute } from "@tanstack/react-router";
import { parseVisits, toTvFeed } from "@/lib/stories-core";
import { getStore, readIndex } from "@/server/stories-store";

/**
 * Read-only feed for the home TV board: image stories and the visit numbers.
 * Never throws: a broken bucket serves an empty feed so the board keeps running.
 */
async function buildFeed(): Promise<string> {
  try {
    const store = await getStore();
    const items = await readIndex(store);
    const visits = parseVisits(store ? await store.getText("meta/visits.json") : null);
    return JSON.stringify(toTvFeed(items, visits, new Date()));
  } catch (err) {
    console.error("[tv-feed] build failed", err);
    return JSON.stringify(toTvFeed([], null, new Date()));
  }
}

export const Route = createFileRoute("/tv-feed.json")({
  server: {
    handlers: {
      GET: async () =>
        new Response(await buildFeed(), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=300",
            "Access-Control-Allow-Origin": "*",
          },
        }),
    },
  },
});
