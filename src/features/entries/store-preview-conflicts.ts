import type { StorePreview } from "@/features/stores/store-preview-contract";
import { coverSchema } from "@/lib/covers";
import type { Cover } from "@/lib/types";
import { unknownReleaseDate } from "@/lib/releases";

export type StorePreviewConflictField = "title" | "release" | "cover";

export type StorePreviewConflict = {
  field: StorePreviewConflictField;
  current: string;
  incoming: string;
};

type ConflictDraft = {
  title?: string;
  release?: string;
  year?: number | null;
  cover?: Cover;
};

// Compare titles by their letters and digits only: ™, ®, punctuation,
// accents, spacing and letter case don't make two titles different.
export function comparableTitle(value: string) {
  return value
    .replace(/[\p{S}\p{P}]+/gu, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("es")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

function releaseText(
  release: string | undefined,
  year: number | null | undefined,
) {
  const text = release?.trim() ?? "";
  if (text && text !== unknownReleaseDate) return text;
  return year ? String(year) : "";
}

// Fields the store would replace that already hold a different value.
// Empty fields, platforms and pages are filled or merged without asking.
export function storePreviewConflicts(
  current: ConflictDraft,
  preview: StorePreview,
  { replaceProviderCover = false }: { replaceProviderCover?: boolean } = {},
): StorePreviewConflict[] {
  const conflicts: StorePreviewConflict[] = [];
  const title = current.title?.trim() ?? "";
  if (title && comparableTitle(title) !== comparableTitle(preview.fields.title))
    conflicts.push({
      field: "title",
      current: title,
      incoming: preview.fields.title,
    });

  const currentRelease = releaseText(current.release, current.year);
  const incomingRelease = releaseText(
    preview.fields.release,
    preview.fields.year,
  );
  if (
    currentRelease &&
    incomingRelease &&
    currentRelease.toLocaleLowerCase("es") !==
      incomingRelease.toLocaleLowerCase("es")
  )
    conflicts.push({
      field: "release",
      current: currentRelease,
      incoming: incomingRelease,
    });

  if (replaceProviderCover) {
    const currentCover = coverSchema.safeParse(current.cover);
    const currentUrl = currentCover.success
      ? currentCover.data.providerUrl
      : undefined;
    const incomingUrl = preview.cover?.providerUrl;
    if (currentUrl && incomingUrl && currentUrl !== incomingUrl)
      conflicts.push({
        field: "cover",
        current: currentUrl,
        incoming: incomingUrl,
      });
  }
  return conflicts;
}
