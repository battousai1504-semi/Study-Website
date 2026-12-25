import { getGoogleCredentials } from "@/db/runtime";

export const GOOGLE_COOKIE = "studyflow_google";
export const callbackUrl = (request: Request) => `${new URL(request.url).origin}/api/auth/google/callback`;
/** Back to the app with a short status the sign-in screen explains. */
export const backToApp = (request: Request, status: string | null, cookies: string[] = []) => {
  const headers = new Headers({ location: `${new URL(request.url).origin}/${status ? `?auth=${status}` : ""}`, "cache-control": "no-store" });
  for (const cookie of [googleCookie(request, "", 0), ...cookies]) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
};
export const googleCookie = (request: Request, value: string, maxAge = 600) =>
  `${GOOGLE_COOKIE}=${value}; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;

const base64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const randomToken = () => base64Url(crypto.getRandomValues(new Uint8Array(32)));
export const codeChallenge = async (verifier: string) => base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));

export type GoogleProfile = { sub: string; email: string; name: string };

/**
 * Exchange the code directly with Google over TLS. The token comes straight from
 * Google's server, so its claims are checked here without verifying the
 * signature again (OpenID Connect Core 3.1.3.7, point 6).
 */
export async function readGoogleProfile(request: Request, code: string, verifier: string, nonce: string): Promise<GoogleProfile> {
  const credentials = getGoogleCredentials();
  if (!credentials) throw new Error("Google sign-in is not configured");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: callbackUrl(request), client_id: credentials.clientId, client_secret: credentials.clientSecret }),
  });
  if (!response.ok) throw new Error(`Google token exchange failed with status ${response.status}`);
  const { id_token: token } = await response.json() as { id_token?: string };
  const payload = token?.split(".")[1];
  if (!payload) throw new Error("Google returned no identity token");
  const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)))) as Record<string, unknown>;
  const valid = ["https://accounts.google.com", "accounts.google.com"].includes(String(claims.iss)) && claims.aud === credentials.clientId
    && Number(claims.exp) * 1000 > Date.now() && claims.nonce === nonce && typeof claims.sub === "string" && claims.sub
    && typeof claims.email === "string" && claims.email_verified === true;
  if (!valid) throw new Error("Google identity token was rejected");
  const email = String(claims.email).toLowerCase();
  return { sub: String(claims.sub), email, name: String(claims.name ?? "").trim().slice(0, 80) || email.split("@")[0] };
}
