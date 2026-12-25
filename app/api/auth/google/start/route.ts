import { getGoogleCredentials } from "@/db/runtime";
import { backToApp, callbackUrl, codeChallenge, googleCookie, randomToken } from "@/lib/google-auth";

export async function GET(request: Request) {
  const credentials = getGoogleCredentials();
  if (!credentials) return backToApp(request, "google_off");
  const state = randomToken(), nonce = randomToken(), verifier = randomToken();
  const target = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  target.search = new URLSearchParams({
    client_id: credentials.clientId, redirect_uri: callbackUrl(request), response_type: "code", scope: "openid email profile",
    state, nonce, code_challenge: await codeChallenge(verifier), code_challenge_method: "S256", prompt: "select_account",
  }).toString();
  return new Response(null, { status: 302, headers: { location: target.toString(), "cache-control": "no-store", "set-cookie": googleCookie(request, `${state}.${nonce}.${verifier}`) } });
}
