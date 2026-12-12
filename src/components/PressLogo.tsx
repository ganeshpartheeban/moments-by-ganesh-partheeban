/**
 * An outlet's brand icon on a small white tile, so square icons and wide wordmarks
 * sit evenly side by side. Files are self-hosted under /press-logos. Without a logo,
 * the tile shows the outlet's initials instead. The outlet's name always appears next
 * to the tile, so the tile itself is decorative.
 */
export function PressLogo({
  name,
  src,
  size = "md",
}: {
  name: string;
  src?: string;
  size?: "sm" | "md";
}) {
  const tile = size === "sm" ? "h-8 w-12 p-1" : "h-12 w-20 p-1.5";
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-white ${tile}`}
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className="max-h-full max-w-full object-contain"
        />
      ) : (
        <span
          className={`font-display leading-none tracking-tight text-foreground/70 ${size === "sm" ? "text-sm" : "text-lg"}`}
        >
          {initials(name)}
        </span>
      )}
    </span>
  );
}

/** "Pool Table Portfolio" → "PTP", "World Anvil" → "WA"; at most three letters. */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .map((w) => w[0].toUpperCase())
    .join("")
    .slice(0, 3);
}
