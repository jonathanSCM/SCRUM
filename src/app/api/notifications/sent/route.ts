import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { sentNotices } from "@/lib/noticeSends";

// Avisos que salieron por algo que hizo la propia persona, con quién los vio y quién falta.
export async function GET() {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  try {
    return NextResponse.json({ items: await sentNotices(auth.user.id, 60) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
