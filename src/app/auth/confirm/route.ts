import { NextResponse } from "next/server";
import { serverClient } from "@/lib/supabase/server";

type LinkType = "invite" | "recovery";
const linkType = (value: unknown): LinkType | null =>
  value === "invite" || value === "recovery" ? value : null;

// Opening a link must not use it up: chat apps and mail scanners visit links
// to build previews. GET only shows the "Continuar" page; POST (the click)
// verifies the one-time token.
export async function GET(request: Request) {
  const u = new URL(request.url);
  const token = u.searchParams.get("token_hash");
  const type = linkType(u.searchParams.get("type"));
  if (!token || !type)
    return NextResponse.redirect(new URL("/login?error=link", u.origin));
  const next = new URL("/auth/continuar", u.origin);
  next.searchParams.set("token_hash", token);
  next.searchParams.set("type", type);
  return NextResponse.redirect(next);
}

export async function POST(request: Request) {
  const u = new URL(request.url);
  const form = await request.formData().catch(() => null);
  const token = form?.get("token_hash");
  const type = linkType(form?.get("type"));
  if (typeof token === "string" && token && type) {
    const db = await serverClient();
    const { error } = await db.auth.verifyOtp({ token_hash: token, type });
    if (!error)
      return NextResponse.redirect(
        new URL(
          type === "recovery" ? "/password?tipo=recuperar" : "/password",
          u.origin,
        ),
        303,
      );
  }
  return NextResponse.redirect(new URL("/login?error=link", u.origin), 303);
}
