import { LoginForm } from "@/features/auth/login-form";
import { LoginShell } from "@/features/auth/login-shell";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <LoginShell>
      <LoginForm linkError={error === "link"} />
    </LoginShell>
  );
}
