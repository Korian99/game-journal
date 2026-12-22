"use client";
import { InlineIdentity } from "./inline/inline-identity";
import { InlineField } from "./inline/inline-field";
import type { JournalView } from "@/features/journal/journal-location";
import type { JournalEntry } from "@/lib/journal/journal-types";
import {
  compareReleases,
  releaseHasArrived,
  releaseLabel,
  releaseOrder,
} from "@/lib/releases";
import { hypeLevels } from "@/lib/hype-levels";
import { statuses, type Offer, type Status } from "@/lib/types";
import { dateOrder, formatDate } from "@/lib/dates";
import { periodOrder, compareJournalPeriods, reviewOrder, journalReviewOrder } from "@/lib/journal/view-config";
import type { SortingState } from "@tanstack/react-table";
import { type ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { LoaderCircle } from "lucide-react";
import { JournalReview } from "@/features/library/history/journal-review";
import { HypeBadge } from "@/features/entries/hype-badge";
import { LibraryPlaythrough } from "@/features/library/library-game-details";
import { OwnershipBadge, getOwnershipInfo } from "@/features/entries/ownership-badge";
import { PriorityMark } from "@/features/entries/priority-mark";
import { WishlistPrice } from "@/features/wishlist/wishlist-price";

export const libraryTextFields = [
  { key: "reason", label: "Por qué" },
  { key: "impression", label: "Impresiones" },
  { key: "review_details", label: "Comentarios adicionales" },
] as const;
export const journalTextFields = libraryTextFields.filter(
  ({ key }) => key === "review_details",
);

export function useJournalColumns({
  view,
  offers,
  sort,
  releaseNow,
  refreshing,
  onEdit,
}: {
  view: JournalView;
  offers: Offer[];
  sort: SortingState;
  releaseNow: Date;
  refreshing: boolean;
  onEdit: (entry: JournalEntry) => void;
}) {
  return useMemo<ColumnDef<JournalEntry>[]>(() => {
    const commonColumns = {
      title: {
        accessorKey: "title",
        header: "Juego",
        cell: ({ row }) => (
          <button className="game-cell" onClick={() => onEdit(row.original)}>
            <span className="game-mark">
              {row.original.title.slice(0, 2).toUpperCase()}
            </span>
            <span>
              <strong>{row.original.title}</strong>
              <small>
                {row.original.device ||
                  row.original.platforms ||
                  "Plataforma sin definir"}
              </small>
            </span>
          </button>
        ),
      },
      release: {
        id: "year",
        accessorFn: releaseOrder,
        header: "Lanzamiento",
        sortingFn: (a, b) =>
          compareReleases(
            a.original,
            b.original,
            sort.find((item) => item.id === "year")?.desc,
          ),
        sortUndefined: false,
        sortDescFirst: false,
        cell: ({ row }) => (
          <>
            <span className="cover-card-label">Lanzamiento</span>
            <InlineField entry={row.original} view={view} field="release">
              {releaseLabel(row.original)}
            </InlineField>
          </>
        ),
      },
      status: {
        accessorKey: "status",
        header: "Estado",
        cell: ({ getValue }) => (
          <span className={"status " + getValue()}>
            {statuses[getValue() as Status]}
          </span>
        ),
      },
      period: {
        id: "period",
        accessorFn: (record) => periodOrder(record.period),
        header: "Período",
        sortUndefined: false,
        sortingFn: (a, b) =>
          compareJournalPeriods(
            a.original,
            b.original,
            sort.find((item) => item.id === "period")?.desc,
          ),
        cell: ({ row }) => (
          <>
            <span className="cover-card-label">Período</span>
            <InlineField entry={row.original} view={view} field="period">
              {row.original.period || "—"}
            </InlineField>
          </>
        ),
      },
      hours: {
        accessorKey: "hours",
        header: "Horas",
        cell: ({ getValue }) => (getValue() == null ? "—" : getValue() + " h"),
      },
      rating: {
        id: "rating",
        accessorFn: reviewOrder,
        header: "Reseña",
        sortingFn: "basic",
        sortUndefined: "last",
        sortDescFirst: true,
        cell: ({ row }) => (
          <span className="score">
            {row.original.rating != null
              ? row.original.rating + "/100"
              : row.original.memorability != null
                ? row.original.memorability + "/10"
                : "—"}
          </span>
        ),
      },
    } satisfies Record<string, ColumnDef<JournalEntry>>;
    if (view === "library")
      return [
        {
          ...commonColumns.title,
          cell: ({ row }) => (
            <InlineIdentity
              entry={row.original}
              view={view}
              offers={offers}
              onEdit={onEdit}
            />
          ),
        },
        {
          ...commonColumns.status,
          sortingFn: (a, b) =>
            statuses[a.original.status].localeCompare(
              statuses[b.original.status],
              "es",
            ),
        },
        {
          id: "started",
          accessorFn: (record) => dateOrder(record.started),
          header: "Partida",
          sortingFn: "basic",
          sortUndefined: "last",
          cell: ({ row }) => (
            <LibraryPlaythrough
              record={row.original}
              inline
              showFinished
              showProgress={row.original.status === "playing"}
            />
          ),
        },
        {
          id: "finished",
          accessorFn: (record) => dateOrder(record.finished),
          header: "Terminé",
          sortingFn: "basic",
          sortUndefined: "last",
          cell: ({ row }) => formatDate(row.original.finished) || "—",
        },
        {
          ...commonColumns.hours,
          id: "hours",
          accessorFn: (record) => record.hours ?? undefined,
          sortingFn: "basic",
          sortUndefined: "last",
        },
        {
          ...commonColumns.rating,
          accessorFn: (record) => record.rating ?? undefined,
        },
        ...libraryTextFields.map(({ key, label }): ColumnDef<JournalEntry> => ({
          id: key === "review_details" ? "notes" : key,
          accessorKey: key,
          header: label,
          cell: ({ getValue, row }) => (
            <>
              <span className="cover-card-label">{label}</span>
              <InlineField entry={row.original} view={view} field={key}>
                <span className="entry-text-cell">
                  {getValue<string>() || "—"}
                </span>
              </InlineField>
            </>
          ),
        })),
      ];
    if (view === "journal")
      return [
        {
          ...commonColumns.title,
          cell: ({ row }) => (
            <InlineIdentity
              entry={row.original}
              view={view}
              offers={offers}
              onEdit={onEdit}
            />
          ),
        },
        commonColumns.release,
        commonColumns.period,
        {
          id: "rating",
          accessorFn: journalReviewOrder,
          header: "Valoración",
          sortingFn: "basic",
          sortUndefined: "last",
          sortDescFirst: true,
          cell: ({ row }) => <JournalReview record={row.original} inline />,
        },
        ...journalTextFields.map(({ key, label }): ColumnDef<JournalEntry> => ({
          id: "notes",
          accessorKey: key,
          header: label,
          cell: ({ getValue }) => (
            <span className="entry-text-cell">{getValue<string>() || "—"}</span>
          ),
        })),
      ];
    const storeName: ColumnDef<JournalEntry> = {
      ...commonColumns.title,
      header: "Nombre",
      cell: ({ row }) => (
        <InlineIdentity
          entry={row.original}
          view={view}
          offers={offers}
          onEdit={onEdit}
        />
      ),
    };
    if (view === "upcoming")
      return [
        {
          ...commonColumns.release,
          header: "Fecha de salida",
          cell: ({ row }) => (
            <span
              className="upcoming-release-date"
              aria-busy={refreshing}
              role={refreshing ? "status" : undefined}
              aria-label={refreshing ? "Actualizando fechas de lanzamiento" : undefined}
            >
              {refreshing ? (
                <LoaderCircle
                  size={14}
                  className="save-spinner"
                  aria-hidden="true"
                />
              ) : (
                <>
                  <InlineField entry={row.original} view={view} field="release">
                    {releaseLabel(row.original)}
                  </InlineField>
                  {releaseHasArrived(row.original, releaseNow) && (
                    <span className="released-badge">Ya salió</span>
                  )}
                </>
              )}
            </span>
          ),
        },
        storeName,
        {
          id: "hype",
          accessorFn: (record) => {
            const rank = hypeLevels.indexOf(
              record.hype.trim(),
            );
            return rank < 0 ? undefined : rank;
          },
          header: "Hype",
          sortingFn: "basic",
          sortUndefined: "last",
          sortDescFirst: true,
          cell: ({ row }) => (
            <InlineField entry={row.original} view={view} field="hype">
              <HypeBadge value={row.original.hype} />
            </InlineField>
          ),
        },
      ];
    if (view !== "wishlist") return Object.values(commonColumns);
    return [
      {
        id: "priority",
        accessorFn: (r) => r.priority ?? undefined,
        header: "Prioridad",
        sortUndefined: "last",
        sortDescFirst: false,
        sortingFn: (a, b) =>
          String(a.original.priority ?? "").localeCompare(
            String(b.original.priority ?? ""),
            "es",
            { numeric: true, sensitivity: "base" },
          ),
        cell: ({ row }) => (
          <InlineField entry={row.original} view={view} field="priority">
            <PriorityMark value={row.original.priority} />
          </InlineField>
        ),
      },
      storeName,
      {
        id: "price",
        header: "Precio",
        enableSorting: false,
        cell: ({ row }) => (
          <WishlistPrice
            offers={offers.filter((o) => o.game_id === row.original.gameId)}
            refreshing={refreshing}
          />
        ),
      },
      {
        accessorKey: "ownership",
        header: "Acceso",
        sortingFn: (a, b) =>
          getOwnershipInfo(a.original.ownership).label.localeCompare(
            getOwnershipInfo(b.original.ownership).label,
            "es",
          ),
        cell: ({ getValue, row }) => (
          <InlineField entry={row.original} view={view} field="ownership">
            <OwnershipBadge value={getValue<string>() || ""} />
          </InlineField>
        ),
      },
      {
        accessorKey: "estimated",
        header: "Hs. Estimadas",
        cell: ({ getValue, row }) => (
          <InlineField entry={row.original} view={view} field="estimated">
            {getValue<string>() || "—"}
          </InlineField>
        ),
      },
    ];
  }, [view, offers, sort, releaseNow, refreshing, onEdit]);
}
