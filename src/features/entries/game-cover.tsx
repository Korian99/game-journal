"use client";

import { useState } from "react";
import { effectiveCoverUrl } from "@/lib/covers";
import type { Cover } from "@/lib/covers";

export function GameRowArtwork({
  cover,
  wide = false,
  blankTitle,
}: {
  cover?: Cover;
  wide?: boolean;
  /** Shows a plain tile with the first letter when there is no cover. */
  blankTitle?: string;
}) {
  const url = effectiveCoverUrl(cover);
  const [failedUrl, setFailedUrl] = useState("");
  if (!url || failedUrl === url)
    return blankTitle === undefined ? null : (
      <span
        className="cover-blank"
        data-initial={[...blankTitle.trim()][0]?.toUpperCase()}
        aria-hidden="true"
      />
    );
  return (
    <span
      className={`game-row-art${wide ? " game-row-art-wide" : ""}`}
      aria-hidden="true"
    >
      <img
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
      />
    </span>
  );
}

/** A blurred copy of a cover, used only as background colour. */
export function CoverGlow({
  cover,
  className,
}: {
  cover?: Cover;
  className: string;
}) {
  const url = effectiveCoverUrl(cover);
  if (!url) return null;
  return (
    <span className={"cover-glow " + className} aria-hidden="true">
      <img key={url} src={url} alt="" decoding="async" referrerPolicy="no-referrer" />
    </span>
  );
}

export function GameCover({
  cover,
  title,
  size = "thumb",
}: {
  cover?: Cover;
  title: string;
  size?: "thumb" | "card" | "feature";
}) {
  const url = effectiveCoverUrl(cover);
  const [failedUrl, setFailedUrl] = useState("");
  const failed = !!url && failedUrl === url;
  if (!url || failed) return null;
  return (
    <span className={`game-cover game-cover-${size}`}>
      <img
        src={url}
        alt={`Portada de ${title}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
      />
    </span>
  );
}
