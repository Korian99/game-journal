import { useEffect, useState } from "react";

/** The time, kept up to the minute while `active`. Otherwise it stays as it was. */
export function useCurrentMinute(active: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    const update = () => setNow(new Date());
    update();
    const timer = window.setInterval(update, 60_000);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, [active]);
  return now;
}
