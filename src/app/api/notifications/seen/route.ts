import { NextResponse } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { parseBody, readJson } from "@/lib/validation";
import { markNoticesSeen } from "@/lib/noticeSends";

// Anota que a la persona le salieron estos avisos en pantalla. No los marca como leídos: siguen contando en la campana.
export async function POST(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  const parsed = parseBody(z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(200) }), await readJson(req));
  if ("error" in parsed) return parsed.error;
  try {
    return NextResponse.json({ ok: true, marked: await markNoticesSeen(auth.user.id, parsed.data.ids) });
  } catch (e) {
    return errorResponse(e);
  }
}
