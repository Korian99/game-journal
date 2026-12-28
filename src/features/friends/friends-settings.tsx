"use client";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { SettingsModule } from "@/features/settings/settings-module";
import { apiRequest } from "@/lib/api-client";
import type { Friend, FriendSwitches, Person } from "./friends";
import { friendColor, friendsListSchema } from "./friends-view";
import "./friends.css";

const switches: [keyof FriendSwitches, string][] = [
  ["show_reviews", "Reseñas"],
  ["show_sessions", "Sesiones"],
  ["show_details", "Por qué y comentarios"],
];
const ok = z.object({ ok: z.literal(true) }).passthrough();

function NameForm({
  label,
  name,
  onSave,
  disabled,
}: {
  label: string;
  name: string;
  onSave: (name: string) => Promise<void>;
  disabled: boolean;
}) {
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(name), [name]);
  const clean = value.trim();
  return (
    <form
      className="inline-form friend-name-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
          await onSave(clean);
        } finally {
          setSaving(false);
        }
      }}
    >
      <label>
        {label}
        <input value={value} maxLength={40} required onChange={(event) => setValue(event.target.value)} />
      </label>
      <button className="secondary" disabled={disabled || saving || !clean || clean === name}>
        Guardar
      </button>
    </form>
  );
}

export function FriendsSettings({
  online,
  isAdmin,
  myName,
  onNameChanged,
  onError,
  onNotice,
}: {
  online: boolean;
  isAdmin: boolean;
  myName: string;
  onNameChanged: () => void;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [friends, setFriends] = useState<Friend[]>([]);
  const [others, setOthers] = useState<Person[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState("");
  const [renaming, setRenaming] = useState("");

  const load = useCallback(async () => {
    try {
      const list = await apiRequest("/api/friends", "GET", undefined, friendsListSchema);
      setFriends(list.friends);
      setOthers(list.others);
      setLoaded(true);
    } catch (error) {
      onError((error as Error).message);
    }
  }, [onError]);
  useEffect(() => {
    if (online) void load();
  }, [load, online]);

  async function act(key: string, run: () => Promise<unknown>, notice?: string) {
    setBusy(key);
    try {
      await run();
      if (notice) onNotice(notice);
    } catch (error) {
      onError((error as Error).message);
      await load();
    } finally {
      setBusy("");
    }
  }

  async function toggle(friend: Friend, key: keyof FriendSwitches, value: boolean) {
    setFriends((current) => current.map((item) => (item.id === friend.id ? { ...item, [key]: value } : item)));
    await act(friend.id + key, () =>
      apiRequest("/api/friends", "PATCH", { friendId: friend.id, [key]: value }, ok),
    );
  }

  async function rename(memberId: string | undefined, name: string) {
    await act("name" + (memberId ?? ""), async () => {
      await apiRequest("/api/account", "PATCH", { memberId, name }, ok);
      setRenaming("");
      if (memberId) await load();
      else onNameChanged();
    }, "Nombre guardado.");
  }

  function renameControl(person: Person) {
    if (!isAdmin) return null;
    return renaming === person.id ? (
      <NameForm
        label={"Nombre de " + person.name}
        name={person.name}
        disabled={!online}
        onSave={(name) => rename(person.id, name)}
      />
    ) : (
      <button type="button" className="text-button" onClick={() => setRenaming(person.id)}>
        Cambiar nombre
      </button>
    );
  }

  return (
    <SettingsModule id="friends" title="Amigos" className="friends-settings">
      <NameForm label="Tu nombre" name={myName} disabled={!online} onSave={(name) => rename(undefined, name)} />
      <p className="muted">
        Tus amigos ven tus reseñas y sesiones en Amigos. Elegí qué ve cada uno.
      </p>
      {loaded && !friends.length && <p className="muted">No tenés amigos agregados.</p>}
      <ul className="friend-settings-list" aria-label="Tus amigos">
        {friends.map((friend) => (
          <li key={friend.id}>
            <div className="friend-settings-person">
              <span className="friend-avatar" style={{ background: friendColor(friend.id) }} aria-hidden="true">
                {[...friend.name][0]?.toUpperCase()}
              </span>
              <b>{friend.name}</b>
              {renameControl(friend)}
            </div>
            <fieldset className="friend-switches">
              <legend>Qué ve {friend.name}</legend>
              {switches.map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={friend[key]}
                    disabled={!online || busy === friend.id + key || (key === "show_details" && !friend.show_reviews)}
                    onChange={(event) => void toggle(friend, key, event.target.checked)}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <button
              type="button"
              className="text-button danger"
              disabled={!online || busy === friend.id}
              onClick={() =>
                void act(
                  friend.id,
                  async () => {
                    await apiRequest("/api/friends", "DELETE", { friendId: friend.id }, ok);
                    await load();
                  },
                  `${friend.name} ya no es tu amigo.`,
                )
              }
            >
              Quitar amigo
            </button>
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <>
          <h3>Otras personas en Game Journal</h3>
          <ul className="friend-settings-list" aria-label="Otras personas">
            {others.map((person) => (
              <li key={person.id}>
                <div className="friend-settings-person">
                  <b>{person.name}</b>
                  {renameControl(person)}
                </div>
                <button
                  type="button"
                  className="secondary"
                  disabled={!online || busy === person.id}
                  onClick={() =>
                    void act(
                      person.id,
                      async () => {
                        await apiRequest("/api/friends", "POST", { friendId: person.id }, ok);
                        await load();
                      },
                      `${person.name} es tu amigo.`,
                    )
                  }
                >
                  Agregar amigo
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </SettingsModule>
  );
}
