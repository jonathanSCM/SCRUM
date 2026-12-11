import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { redirectAllowed, OAUTH_CORS, oauthPreflight } from "@/lib/mcpOAuth";

// Registro dinámico de un cliente OAuth (lo hace el asistente la primera vez).
export async function OPTIONS() {
  return oauthPreflight();
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { client_name?: unknown; redirect_uris?: unknown } | null;
  const name = typeof body?.client_name === "string" ? body.client_name.trim().slice(0, 80) : "";
  const uris = Array.isArray(body?.redirect_uris) ? body!.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (!name) return NextResponse.json({ error: "invalid_client_metadata", error_description: "Falta client_name" }, { status: 400, headers: OAUTH_CORS });
  if (uris.length === 0 || !uris.every(redirectAllowed)) return NextResponse.json({ error: "invalid_redirect_uri" }, { status: 400, headers: OAUTH_CORS });
  const client = await prisma.mcpClient.create({ data: { name, redirectUris: JSON.stringify(uris) } });
  return NextResponse.json({ client_id: client.id, client_name: name, redirect_uris: uris, token_endpoint_auth_method: "none" }, { status: 201, headers: OAUTH_CORS });
}
