import { redirect } from "next/navigation";

export default async function Continuar({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string }>;
}) {
  const { token_hash, type } = await searchParams;
  if (!token_hash || (type !== "invite" && type !== "recovery"))
    redirect("/login?error=link");
  const invite = type === "invite";
  return (
    <main className="center-page">
      <form className="login-form" method="post" action="/auth/confirm">
        <span className="eyebrow">GAME JOURNAL</span>
        <h1>{invite ? "Te invitaron al diario." : "Recuperá tu cuenta."}</h1>
        <p className="muted">
          {invite
            ? "Tocá Continuar para crear tu contraseña."
            : "Tocá Continuar para elegir una contraseña nueva."}{" "}
          El enlace sirve una sola vez.
        </p>
        <input type="hidden" name="token_hash" value={token_hash} />
        <input type="hidden" name="type" value={type} />
        <button className="primary">Continuar</button>
      </form>
    </main>
  );
}
