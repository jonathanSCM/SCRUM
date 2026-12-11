import { getBaseUrl } from "@/lib/baseUrl";
import { authorizationServerMetadata, OAUTH_CORS, oauthPreflight } from "@/lib/mcpOAuth";

export async function OPTIONS() {
  return oauthPreflight();
}

export async function GET(req: Request) {
  return Response.json(authorizationServerMetadata(getBaseUrl()), { headers: { ...OAUTH_CORS, "Cache-Control": "public, max-age=3600" } });
}
