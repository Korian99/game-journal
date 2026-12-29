import {
  gameLengths,
  suggestionProfiles,
  type GameLength,
  type PlayedGame,
  type SuggestionProfile,
} from "./profiles";
import "./suggestion-profiles.css";

export function SuggestionProfiles({
  profile,
  onChange,
}: {
  profile: SuggestionProfile;
  onChange: (profile: SuggestionProfile) => void;
}) {
  return (
    <div
      className="suggestion-profiles"
      role="group"
      aria-label="Forma de elegir"
    >
      {Object.entries(suggestionProfiles).map(([key, { label }]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === profile}
          onClick={() => onChange(key as SuggestionProfile)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function LengthLabel({ length }: { length: GameLength | null }) {
  return length ? (
    <span className="suggestion-length">{gameLengths[length]}</span>
  ) : null;
}

export function AlternateReason({
  played,
  due,
  available,
}: {
  played: PlayedGame[];
  due: GameLength;
  available: boolean;
}) {
  const recent = played.slice(0, 3);
  const length = gameLengths[due].toLowerCase();
  return (
    <p className="suggestion-reason">
      {recent.length > 0 && (
        <>
          Lo último que jugaste:{" "}
          {recent.map((game, index) => (
            <span key={game.id}>
              {index > 0 && ", "}
              <strong>{game.title}</strong> (
              {gameLengths[game.length].toLowerCase()})
            </span>
          ))}
          .{" "}
        </>
      )}
      <strong>
        {available
          ? `Ahora toca uno ${length}.`
          : `Ahora tocaría uno ${length}, pero no hay ninguno con estos filtros.`}
      </strong>
    </p>
  );
}
