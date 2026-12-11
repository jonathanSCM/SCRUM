import { getBaseUrl } from "@/lib/baseUrl";
import { NextResponse } from "next/server";
import { protectedResourceMetadata, OAUTH_CORS, oauthPreflight } from "@/lib/mcpOAuth";

export async function OPTIONS() {
  return oauthPreflight();
}

export async function GET(req: Request) {
  return NextResponse.json(protectedResourceMetadata(getBaseUrl()), { headers: { ...OAUTH_CORS, "Cache-Control": "public, max-age=3600" } });
}
