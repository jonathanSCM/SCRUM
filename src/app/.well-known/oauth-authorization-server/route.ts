import { NextResponse } from "next/server";
import { authorizationServerMetadata } from "@/lib/mcpOAuth";

export async function GET(req: Request) {
  return NextResponse.json(authorizationServerMetadata(new URL(req.url).origin), { headers: { "Cache-Control": "public, max-age=3600" } });
}
