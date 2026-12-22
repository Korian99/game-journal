"use client";
import { useCallback, useEffect } from "react";
import { apiRequest } from "@/lib/api-client";
import type { JournalNotification } from "@/lib/contracts";
import type { JournalEntry } from "@/lib/journal/journal-types";
import type { Offer } from "@/lib/types";
import { notificationPageSchema } from "./history";
import { notificationDestination } from "./navigation";
import type { NotificationReadInput } from "./read-state";
import type { useJournalLocation } from "@/features/journal/use-journal-location";

export function useNotificationNavigation({
  location,
  records,
  offers,
  recordsReady,
  online,
  readNotifications,
  setNotice,
  setError,
}: {
  location: Pick<
    ReturnType<typeof useJournalLocation>,
    | "notificationId"
    | "revealEntry"
    | "deferNotification"
    | "clearNotificationTarget"
    | "closeNotifications"
  >;
  records: JournalEntry[];
  offers: Offer[];
  recordsReady: boolean;
  online: boolean;
  readNotifications: (
    input: NotificationReadInput,
    unreadDelta: number,
  ) => Promise<void>;
  setNotice: (message: string) => void;
  setError: (message: string) => void;
}) {
  const {
    notificationId,
    revealEntry,
    deferNotification,
    clearNotificationTarget,
    closeNotifications,
  } = location;
  /** Shows the notification's game, or returns false when the screen has to stay. */
  const openNotification = useCallback(
    (notification: JournalNotification) => {
      if (!recordsReady) {
        deferNotification(notification.id);
        return true;
      }
      const destination = notificationDestination(
        notification,
        records,
        offers,
      );
      if (!revealEntry(destination.view, destination.entryId)) {
        // The reason is on the screen, behind the list of notifications.
        closeNotifications();
        return false;
      }
      if (!destination.entryId && notification.kind !== "test")
        setNotice("Este juego ya no está en las entradas activas.");
      if (!notification.read_at && online)
        void readNotifications({ ids: [notification.id] }, 1).catch(
          () => undefined,
        );
      return true;
    },
    [
      records,
      offers,
      recordsReady,
      revealEntry,
      deferNotification,
      closeNotifications,
      online,
      readNotifications,
      setNotice,
    ],
  );
  useEffect(() => {
    if (!notificationId || !recordsReady || !online) return;
    let active = true;
    void apiRequest(
      "/api/notifications?" + new URLSearchParams({ id: notificationId }),
      "GET",
      undefined,
      notificationPageSchema,
    )
      .then((page) => {
        if (!active) return;
        const notification = page.items.find(
          (item) => item.id === notificationId,
        );
        if (notification) openNotification(notification);
        else {
          clearNotificationTarget();
          setNotice("La notificación ya no está disponible.");
        }
      })
      .catch((failure: unknown) => {
        if (active)
          setError(
            failure instanceof Error
              ? failure.message
              : "No se pudo abrir la notificación.",
          );
      });
    return () => {
      active = false;
    };
  }, [
    notificationId,
    recordsReady,
    online,
    openNotification,
    clearNotificationTarget,
    setNotice,
    setError,
  ]);
  return openNotification;
}
