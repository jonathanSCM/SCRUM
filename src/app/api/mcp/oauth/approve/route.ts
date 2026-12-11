import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { hashCode, newCode } from "@/lib/mcpOAuth";
import { validateAuthorizeRequest } from "@/lib/mcpAuthorize";

// El dueño aprueba (o rechaza) el conector. Al aprobar, se emite un código de un solo uso.
export async function POST(req: Request) {
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  const form = await req.formData();
  const get = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : null);
  const redirectUri = get("redirect_uri");
  const state = get("state");
  const back = (params: Record<string, string>) => {
    const u = new URL(redirectUri!);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    if (state) u.searchParams.set("state", state);
    return NextResponse.redirect(u, 303);
  };
  const check = await validateAuthorizeRequest({ client_id: get("client_id"), redirect_uri: redirectUri, code_challenge: get("code_challenge"), code_challenge_method: get("code_challenge_method") });
  if ("error" in check) return NextResponse.json({ error: "invalid_request", error_description: check.error }, { status: 400 });
  if (get("decision") !== "allow") return back({ error: "access_denied" });
  const code = newCode();
  await prisma.mcpAuthCode.create({
    data: { codeHash: hashCode(code), clientId: check.client.id, userId: auth.user.id, workspaceId: auth.user.workspaceId!, redirectUri: redirectUri!, codeChallenge: get("code_challenge")!, expiresAt: new Date(Date.now() + 5 * 60_000) },
  });
  return back({ code });
}
