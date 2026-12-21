import { PasswordForm } from "@/features/auth/password-form";

export default async function Password({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string }>;
}) {
  const { tipo } = await searchParams;
  return (
    <main className="center-page">
      <PasswordForm reset={tipo === "recuperar"} />
    </main>
  );
}
