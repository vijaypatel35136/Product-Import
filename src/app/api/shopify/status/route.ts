import { NextRequest, NextResponse } from "next/server";
import {
  getShopifyConfig,
  readStoredToken,
  shopifyGraphQL,
} from "@/lib/shopify";

export async function GET(req: NextRequest) {
  const cfg = getShopifyConfig();
  const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const forwardedProto = req.headers.get("x-forwarded-proto") || (forwardedHost?.includes("localhost") ? "http" : "https");
  const origin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : cfg.appUrl;

  const stored = readStoredToken();
  const hasEnvToken = Boolean(cfg.envAccessToken);

  const baseInfo = {
    shopDomain: cfg.shopDomain,
    apiVersion: cfg.apiVersion,
    clientIdConfigured: Boolean(cfg.clientId),
    clientSecretConfigured: Boolean(cfg.clientSecret),
    scopesCount: cfg.scopes ? cfg.scopes.split(",").filter(Boolean).length : 0,
    scopes: cfg.scopes ? cfg.scopes.split(",").filter(Boolean) : [],
    redirectUri: `${origin}/api/auth/callback`,
    installUrl: `${origin}/api/auth?shop=${encodeURIComponent(cfg.shopDomain)}`,
  };

  if (!hasEnvToken && !stored) {
    return NextResponse.json({
      connected: false,
      source: null,
      ...baseInfo,
      message:
        "Not connected yet. Click 'Try Client Credentials' (if app is already installed in Dev Dashboard) or 'Install App via OAuth', or paste an Admin API token (shpat_...).",
    });
  }

  try {
    const result = await shopifyGraphQL<{
      shop: { name: string; myshopifyDomain: string; currencyCode: string };
    }>(`
      query {
        shop {
          name
          myshopifyDomain
          currencyCode
        }
      }
    `);

    if (result.errors?.length) {
      return NextResponse.json({
        connected: false,
        source: hasEnvToken ? "env" : stored?.source || null,
        ...baseInfo,
        message: result.errors.map((e) => e.message).join("; "),
      });
    }

    return NextResponse.json({
      connected: true,
      source: hasEnvToken ? "env" : stored?.source || null,
      tokenScope: stored?.scope || cfg.scopes,
      shop: result.data?.shop || null,
      ...baseInfo,
    });
  } catch (err) {
    return NextResponse.json({
      connected: false,
      source: hasEnvToken ? "env" : stored?.source || null,
      ...baseInfo,
      message: err instanceof Error ? err.message : "Failed to verify Shopify connection.",
    });
  }
}
