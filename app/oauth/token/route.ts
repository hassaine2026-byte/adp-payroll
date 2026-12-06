// POST /oauth/token — simulated OAuth2 client credentials grant.
// Body (JSON or application/x-www-form-urlencoded):
//   { "grant_type": "client_credentials", "client_id": "...", "client_secret": "..." }
// Returns { access_token, token_type: "Bearer", expires_in: 3600 }.
// The token is accepted by every API route exactly like a login token.
// Practice client: client_id "adp-practice-client",
// client_secret "adp-practice-secret" (see lib/oauth.ts and the README).
import { issueOAuthToken, validateOAuthClient } from "@/lib/oauth";

export async function POST(req: Request) {
  const contentType = req.headers.get("content-type") || "";
  let body: Record<string, unknown> = {};
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = await req.formData().catch(() => null);
    if (form) {
      for (const [key, value] of form.entries()) body[key] = value;
    }
  } else {
    const parsed = await req.json().catch(() => ({}));
    if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
  }

  const grantType = typeof body.grant_type === "string" ? body.grant_type : "";
  if (grantType !== "" && grantType !== "client_credentials") {
    return Response.json(
      { error: "unsupported_grant_type", error_description: "Only the client_credentials grant is supported." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  const clientId = typeof body.client_id === "string" ? body.client_id : "";
  const clientSecret = typeof body.client_secret === "string" ? body.client_secret : "";
  if (!clientId || !clientSecret || !validateOAuthClient(clientId, clientSecret)) {
    return Response.json(
      { error: "invalid_client", error_description: "Unknown client_id or wrong client_secret." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  return Response.json(
    { ...issueOAuthToken(clientId), scope: "payroll" },
    { headers: { "Cache-Control": "no-store" } }
  );
}
