import { ForgotPasswordForm } from "@/features/auth/forgot-password-form";
import { LoginShell } from "@/features/auth/login-shell";
export default async function Recuperar({
  searchParams,
}: {
  searchParams: Promise<{ correo?: string }>;
}) {
  const { correo } = await searchParams;
  return (
    <LoginShell>
      <ForgotPasswordForm email={correo ?? ""} />
    </LoginShell>
  );
}
