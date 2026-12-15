import { ExternalLink } from "lucide-react";
import { howLongToBeatUrl } from "@/lib/journal/how-long-to-beat";

/** Opens the game's hours there. Keep it outside the field's label. */
export function HowLongToBeatLink({ title }: { title: string }) {
  const url = howLongToBeatUrl(title);
  if (!url) return null;
  return (
    <a
      className="how-long-to-beat"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
    >
      Ver en HowLongToBeat
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  );
}
