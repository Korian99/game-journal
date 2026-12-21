"use client";
import { useState } from "react";
import { browserClient } from "@/lib/supabase/client";

export function ForgotPasswordForm({ email = "" }: { email?: string }) {
  const [sentTo, setSentTo] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const address = String(new FormData(event.currentTarget).get("email"))
      .trim()
      .toLowerCase();
    // Supabase answers the same whether or not the account exists, so the
    // page never reveals who has an account.
    const { error } = await browserClient()
      .auth.resetPasswordForEmail(address)
      .catch((e: Error) => ({ error: e }));
    setBusy(false);
    if (!error) return setSentTo(address);
    setError(
      "status" in error && error.status === 429
        ? "Pediste varios enlaces seguidos. Esperá unos minutos y probá de nuevo."
        : "No pudimos enviar el correo. Revisá la conexión y probá de nuevo.",
    );
  }
  const back = (
    <p className="fine-print">
      <a className="back-link" href="/login">
        ← Volver a iniciar sesión
      </a>
    </p>
  );
  if (sentTo)
    return (
      <div className="login-form">
        <h2>Revisá tu correo</h2>
        <p className="fine-print form-intro" role="status">
          Si <strong>{sentTo}</strong> tiene una cuenta, te llega un enlace en
          unos minutos. Si no aparece, mirá en spam. El enlace sirve una sola
          vez y vence en 1 hora.
        </p>
        {back}
      </div>
    );
  return (
    <form className="login-form" onSubmit={submit}>
      <h2>Recuperar contraseña</h2>
      <p className="fine-print form-intro">
        Escribí tu correo y te enviamos un enlace para elegir una contraseña
        nueva.
      </p>
      <label>
        Correo electrónico
        <input
          type="email"
          name="email"
          autoComplete="email"
          required
          defaultValue={email}
          placeholder="vos@ejemplo.com"
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button className="primary" disabled={busy}>
        {busy ? "Enviando…" : "Enviar enlace"} <span>↗</span>
      </button>
      {back}
    </form>
  );
}
