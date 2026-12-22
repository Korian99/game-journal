"use client";
import { useState } from "react";
import { resolveJournalReturnPath } from "@/features/journal/journal-location";
import { browserClient } from "@/lib/supabase/client";
export const expiredLinkMessage =
  "El enlace venció o ya se usó. Pedí uno nuevo con “¿Olvidaste tu contraseña?”.";
export function LoginForm({ linkError = false }: { linkError?: boolean }) {
  const [error, setError] = useState(linkError ? expiredLinkMessage : ""),
    [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const { error } = await browserClient().auth.signInWithPassword({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (error) throw error;
      window.location.assign(
        resolveJournalReturnPath(
          new URLSearchParams(window.location.search).get("next"),
        ),
      );
    } catch {
      setError(
        "No pudimos iniciar sesión. Revisá la conexión, el correo y la contraseña.",
      );
      setBusy(false);
    }
  }
  return (
    <form className="login-form" onSubmit={submit}>
      <h2>Iniciar sesión</h2>
      <label>
        Correo electrónico
        <input
          type="email"
          name="email"
          autoComplete="email"
          required
          placeholder="vos@ejemplo.com"
        />
      </label>
      <div className="password-field">
        <label>
          Contraseña
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            minLength={8}
          />
        </label>
        <a
          className="forgot-link"
          href="/recuperar"
          onClick={(event) => {
            const email = event.currentTarget
              .closest("form")
              ?.querySelector<HTMLInputElement>("input[name=email]")?.value;
            if (email) {
              event.preventDefault();
              window.location.assign(
                "/recuperar?correo=" + encodeURIComponent(email),
              );
            }
          }}
        >
          ¿Olvidaste tu contraseña?
        </a>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button className="primary" disabled={busy}>
        {busy ? "Entrando…" : "Entrar al diario"} <span>↗</span>
      </button>
      <p className="fine-print">
        ¿Primera vez? Entrá con el enlace de invitación que te pasaron.
      </p>
    </form>
  );
}
