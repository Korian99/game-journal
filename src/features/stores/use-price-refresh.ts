import { useRef, useState } from "react";
import { apiRequest } from "@/lib/api-client";
import type { PerformJournalAction } from "@/lib/journal/journal-types";

/** Asks the stores for their prices now, one request at a time. */
export function usePriceRefresh(performAction: PerformJournalAction, busy: boolean) {
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);
  async function refresh() {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    try {
      await performAction(
        () => apiRequest("/api/refresh", "POST", {}),
        "Precios consultados.",
      );
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }
  return { refreshing, refresh };
}
