// Simulated OAuth2 client credentials grant, in the shape of real ADP
// OAuth2 (client_id + client_secret traded for a bearer token). This is a
// practice client for the integration only, not real ADP OAuth2: the token
// it issues is the same HMAC-signed 1-hour bearer token the username and
// password login issues, and every API route accepts it the same way.
// The username/password login (payroll / adp123) is unchanged.
import crypto from "node:crypto";
import { signToken } from "./auth";

// Practice client. Documented in the README; rotate or remove before any
// real use. The secret is compared in constant time.
export const PRACTICE_OAUTH_CLIENT = {
  client_id: "adp-practice-client",
  client_secret: "adp-practice-secret",
};

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function validateOAuthClient(clientId: string, clientSecret: string): boolean {
  return (
    safeEqual(clientId, PRACTICE_OAUTH_CLIENT.client_id) &&
    safeEqual(clientSecret, PRACTICE_OAUTH_CLIENT.client_secret)
  );
}

export function issueOAuthToken(clientId: string) {
  const { token, expiresIn } = signToken(`oauth:${clientId}`);
  return { access_token: token, token_type: "Bearer", expires_in: expiresIn };
}
