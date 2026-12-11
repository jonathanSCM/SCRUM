// Validación compartida de la solicitud de autorización (pantalla de consentimiento y aprobación).
import { prisma } from "@/lib/prisma";
import { redirectAllowed } from "@/lib/mcpOAuth";

export async function validateAuthorizeRequest(p: { client_id?: string | null; redirect_uri?: string | null; code_challenge?: string | null; code_challenge_method?: string | null }) {
  if (!p.client_id || !p.redirect_uri || !p.code_challenge) return { error: "Faltan datos de la solicitud." } as const;
  if (p.code_challenge_method !== "S256") return { error: "Método de desafío no permitido (se requiere S256)." } as const;
  const client = await prisma.mcpClient.findUnique({ where: { id: p.client_id } });
  if (!client) return { error: "Este conector no está registrado." } as const;
  const uris = JSON.parse(client.redirectUris) as string[];
  if (!uris.includes(p.redirect_uri) || !redirectAllowed(p.redirect_uri)) return { error: "La dirección de vuelta no coincide con el conector." } as const;
  return { client } as const;
}

export function withParams(base: string, params: Record<string, string | null | undefined>) {
  const u = new URL(base, "http://x");
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  return u.pathname + u.search;
}
