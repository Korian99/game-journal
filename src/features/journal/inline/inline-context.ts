"use client";
import { createContext } from "react";
import type { InlineEditing } from "../use-inline-editing";
import type { JournalEntry } from "@/lib/journal/journal-types";
export const InlineEditContext = createContext<InlineEditing | null>(null);
/** The journal to compare a score with while it is typed in a list, if the list does that. */
export const ScoreComparisonContext = createContext<JournalEntry[] | null>(null);
