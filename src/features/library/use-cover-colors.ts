import { useEffect, useState } from "react";
import { sampleCoverColors } from "./game-theme-colors";

/** The main colors of a cover. `ready` is false while they are being read. */
export function useCoverColors(url: string | undefined) {
  const [sample, setSample] = useState<{ url: string; colors: string[] } | null>(null);
  useEffect(() => {
    if (!url) return;
    let current = true;
    const request = new AbortController();
    const timeout = window.setTimeout(() => request.abort(), 2500);
    void sampleCoverColors(url, request.signal)
      .catch(() => [])
      .then((colors) => {
        if (current) setSample({ url, colors });
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      current = false;
      request.abort();
      window.clearTimeout(timeout);
    };
  }, [url]);
  const matches = !!url && sample?.url === url;
  return { colors: matches ? sample.colors : [], ready: !url || matches };
}
