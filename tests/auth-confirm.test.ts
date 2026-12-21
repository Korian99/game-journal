import { beforeEach, expect, it, vi } from "vitest";
const verifyOtp = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  serverClient: async () => ({ auth: { verifyOtp } }),
}));
import { GET, POST } from "../src/app/auth/confirm/route";

beforeEach(() => {
  vi.clearAllMocks();
  verifyOtp.mockResolvedValue({ error: null });
});
const post = (fields: Record<string, string>) =>
  POST(
    new Request("https://app.test/auth/confirm", {
      method: "POST",
      body: new URLSearchParams(fields),
    }),
  );

it("opening a link only shows the Continuar page and never uses the token", async () => {
  const response = await GET(
    new Request("https://app.test/auth/confirm?token_hash=abc&type=invite"),
  );
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(
    "https://app.test/auth/continuar?token_hash=abc&type=invite",
  );
  expect(verifyOtp).not.toHaveBeenCalled();
});

it("rejects links without a token or with an unknown type", async () => {
  for (const query of ["?type=invite", "?token_hash=abc&type=signup"]) {
    const response = await GET(
      new Request("https://app.test/auth/confirm" + query),
    );
    expect(response.headers.get("location")).toBe(
      "https://app.test/login?error=link",
    );
  }
  expect(verifyOtp).not.toHaveBeenCalled();
});

it("the Continuar click verifies the token and goes to the password page", async () => {
  const response = await post({ token_hash: "abc", type: "recovery" });
  expect(verifyOtp).toHaveBeenCalledWith({
    token_hash: "abc",
    type: "recovery",
  });
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe(
    "https://app.test/password?tipo=recuperar",
  );
});

it("an accepted invite goes to the plain password page", async () => {
  const response = await post({ token_hash: "abc", type: "invite" });
  expect(response.headers.get("location")).toBe("https://app.test/password");
});

it("an expired or used link sends the person to login with a message", async () => {
  verifyOtp.mockResolvedValue({ error: { code: "otp_expired" } });
  let response = await post({ token_hash: "abc", type: "invite" });
  expect(response.headers.get("location")).toBe(
    "https://app.test/login?error=link",
  );
  response = await post({ token_hash: "", type: "invite" });
  expect(response.headers.get("location")).toBe(
    "https://app.test/login?error=link",
  );
  expect(verifyOtp).toHaveBeenCalledTimes(1);
});
