// OAuth del conector MCP (código puro): PKCE, direcciones de vuelta permitidas y el cuerpo de los metadatos.
import { createHash, randomBytes } from "crypto";

const b64url = (buf: Buffer) => buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// PKCE (S256): base64url(sha256(verifier)) debe ser igual al desafío guardado.
export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  return b64url(createHash("sha256").update(verifier).digest()) === challenge;
}

export function newCode(): string {
  return b64url(randomBytes(32));
}
export function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

// Solo https, o http hacia localhost (para pruebas en la computadora). Nada de direcciones raras.
export function redirectAllowed(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

export function authorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/conectar-mcp`,
    token_endpoint: `${origin}/api/mcp/oauth/token`,
    registration_endpoint: `${origin}/api/mcp/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  };
}

export function protectedResourceMetadata(origin: string) {
  return { resource: `${origin}/api/mcp`, authorization_servers: [origin], bearer_methods_supported: ["header"] };
}

// CORS para las rutas OAuth: el asistente las llama desde el navegador (registro, metadatos y token).
export const OAUTH_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "600",
};

export function oauthPreflight() {
  return new Response(null, { status: 204, headers: OAUTH_CORS });
}
