import { NextResponse } from "next/server";
import { OAUTH_CORS, oauthPreflight } from "@/lib/mcpOAuth";

export async function OPTIONS() {
  return oauthPreflight();
}
import { prisma } from "@/lib/prisma";
import { generateToken, hashToken } from "@/lib/apiToken";
import { encryptSecret } from "@/lib/secretBox";
import { hashCode, pkceMatches } from "@/lib/mcpOAuth";

const bad = (error: string) => NextResponse.json({ error }, { status: 400, headers: { ...OAUTH_CORS, "Cache-Control": "no-store" } });

// Cambia el código por un token de acceso (Bearer). El token queda como una conexión MCP del dueño.
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const get = (k: string) => (form && typeof form.get(k) === "string" ? (form.get(k) as string) : "");
  if (get("grant_type") !== "authorization_code") return bad("unsupported_grant_type");
  const row = await prisma.mcpAuthCode.findUnique({ where: { codeHash: hashCode(get("code")) } });
  if (!row || row.used || row.expiresAt < new Date()) return bad("invalid_grant");
  if (row.clientId !== get("client_id") || row.redirectUri !== get("redirect_uri")) return bad("invalid_grant");
  if (!pkceMatches(get("code_verifier"), row.codeChallenge)) return bad("invalid_grant");
  // Un solo uso: solo gana quien marque el código primero.
  const claimed = await prisma.mcpAuthCode.updateMany({ where: { codeHash: row.codeHash, used: false }, data: { used: true } });
  if (claimed.count === 0) return bad("invalid_grant");
  const client = await prisma.mcpClient.findUnique({ where: { id: row.clientId }, select: { name: true } });
  const token = generateToken();
  await prisma.apiToken.create({
    data: { userId: row.userId, workspaceId: row.workspaceId, tokenHash: hashToken(token), tokenEnc: encryptSecret(token), prefix: token.slice(0, 10), name: client?.name ?? "Conector MCP", scope: "MCP" },
  });
  return NextResponse.json({ access_token: token, token_type: "Bearer" }, { headers: { ...OAUTH_CORS, "Cache-Control": "no-store" } });
}
