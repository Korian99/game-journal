export type Cover = {
  providerUrl?: string;
  overrideUrl?: string;
  provider?: "steam" | "nintendo";
};

export type Status =
  | "playing"
  | "completed"
  | "paused"
  | "abandoned"
  | "remembered"
  | "wishlist"
  | "upcoming";
export type ProductionScale = "indie" | "aa" | "aaa";
export type JournalRecord = {
  scale?: ProductionScale | null;
  cover?: Cover;
  id?: string;
  title: string;
  year: number | null;
  release?: string;
  platforms: string;
  device: string;
  period: string;
  started: string;
  finished: string;
  status: Status;
  ownership: string;
  priority: number | string | null;
  hype: string;
  hours: number | null;
  estimated: string;
  rating: number | null;
  memorability: number | null;
  impression: string;
  focus: string;
  replay: string;
  reason: string;
  review_details: string;
  reminder?: string;
  sourceKey: string;
  pages?: string[];
  sourceSnapshot?: Record<string, unknown>;
  updated_at?: string;
  offers?: Offer[];
};
export type Offer = {
  id: string;
  game_id: string;
  url: string;
  store: string;
  region: string;
  currency: string | null;
  price: number | null;
  regular_price: number | null;
  discount: number;
  status: string;
  checked_at: string | null;
  last_success_at?: string | null;
  error: string | null;
  watched: boolean;
  target_price: number | null;
  /** The lowest price on record, which can be in an older currency. */
  lowest?: { price: number; currency: string; created_at: string } | null;
};
export type Price = {
  name?: string;
  status: string;
  price: number | null;
  regular: number | null;
  currency: string | null;
  discount: number;
  release?: string;
  releaseDate?: string;
};
export const statuses: Record<Status, string> = {
  playing: "Jugando",
  completed: "Terminado",
  paused: "En pausa",
  abandoned: "No terminado",
  remembered: "Recuerdo",
  wishlist: "Lista de deseos",
  upcoming: "Próximo",
};
export const emptyRecord: JournalRecord = {
  title: "",
  year: null,
  platforms: "",
  device: "",
  period: "",
  started: "",
  finished: "",
  status: "wishlist",
  ownership: "No",
  priority: null,
  hype: "",
  hours: null,
  estimated: "",
  rating: null,
  memorability: null,
  impression: "",
  focus: "",
  replay: "",
  reason: "",
  review_details: "",
  reminder: "",
  sourceKey: "",
};

export function toRecordStorage<T extends { review_details: string }>({
  review_details,
  ...entry
}: T) {
  return { ...entry, notes: review_details };
}
