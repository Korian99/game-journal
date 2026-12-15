/** A search for the game. Trademark signs in store names make it find nothing. */
export function howLongToBeatUrl(title: string): string | null {
  const query = title.replace(/[™®©]/g, " ").replace(/\s+/g, " ").trim();
  return query
    ? "https://howlongtobeat.com/?q=" + encodeURIComponent(query)
    : null;
}
