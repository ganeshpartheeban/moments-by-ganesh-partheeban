/**
 * An outlet's brand icon on a small white tile, so square icons and wide wordmarks
 * sit evenly side by side. Files are self-hosted under /press-logos; the outlet's
 * name always appears next to it, so the image itself is decorative.
 */
export function PressLogo({ src, size = "md" }: { src: string; size?: "sm" | "md" }) {
  const tile = size === "sm" ? "h-8 w-12 p-1" : "h-12 w-20 p-1.5";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-white ${tile}`}
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className="max-h-full max-w-full object-contain"
      />
    </span>
  );
}
