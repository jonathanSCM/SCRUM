import { describe, expect, it } from "vitest";
import { createHash } from "crypto";
import { authorizationServerMetadata, hashCode, newCode, pkceMatches, redirectAllowed } from "../mcpOAuth";

describe("OAuth del conector MCP", () => {
  it("PKCE S256", () => {
    const verifier = "a".repeat(50);
    const challenge = createHash("sha256").update(verifier).digest("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(pkceMatches(verifier, challenge)).toBe(true);
    expect(pkceMatches("b".repeat(50), challenge)).toBe(false);
    expect(pkceMatches("corto", challenge)).toBe(false);
  });
  it("direcciones de vuelta", () => {
    expect(redirectAllowed("https://chatgpt.com/connector/callback")).toBe(true);
    expect(redirectAllowed("http://localhost:1234/cb")).toBe(true);
    expect(redirectAllowed("http://ejemplo.com/cb")).toBe(false);
    expect(redirectAllowed("https://ejemplo.com/cb#x")).toBe(false);
    expect(redirectAllowed("no es url")).toBe(false);
  });
  it("códigos y metadatos", () => {
    const c = newCode();
    expect(c.length).toBeGreaterThan(40);
    expect(hashCode(c)).not.toBe(c);
    expect(authorizationServerMetadata("https://x.test").code_challenge_methods_supported).toEqual(["S256"]);
  });
});
