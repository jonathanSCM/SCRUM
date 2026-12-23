import { NextResponse } from "next/server";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { markSeen, readTaskNotices, viewersOf } from "@/lib/taskViews";

// Anota que la persona abrió el ticket (SCP-84), marca como leídos sus avisos de ese ticket y devuelve quiénes lo han visto. Los tokens IA no llegan aquí
// (no está en su lista permitida, ver aiAccess.ts): que un asistente lea un ticket no cuenta como que alguien lo vio.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ issue: id });
  if ("error" in auth) return auth.error;
  try {
    await markSeen(id, auth.user.id);
    const noticesRead = await readTaskNotices(id, auth.user.id);
    return NextResponse.json({ viewers: await viewersOf(id, auth.user.workspaceId!), noticesRead });
  } catch (e) {
    return errorResponse(e);
  }
}
