import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getShopifyConfig } from "@/lib/shopify";

export async function GET(req: NextRequest) {
  const cfg = getShopifyConfig();
  const shopParam = req.nextUrl.searchParams.get("shop") || cfg.shopDomain;
  const shop = shopParam.replace(/^https?:\/\//, "").replace(/\/+$/, "");

  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop)) {
    return NextResponse.json(
      { error: "Invalid Shopify domain format." },
      { status: 400 }
    );
  }

  if (!cfg.clientId) {
    return NextResponse.json(
      { error: "SHOPIFY_CLIENT_ID is missing in environment variables." },
      { status: 500 }
    );
  }

  const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const forwardedProto = req.headers.get("x-forwarded-proto") || (forwardedHost?.includes("localhost") ? "http" : "https");
  const origin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : cfg.appUrl;

  const state = crypto.randomBytes(16).toString("hex");
  const redirectUri = `${origin}/api/auth/callback`;

  const installUrl = new URL(`https://${shop}/admin/oauth/authorize`);
  installUrl.searchParams.set("client_id", cfg.clientId);
  installUrl.searchParams.set("scope", cfg.scopes);
  installUrl.searchParams.set("redirect_uri", redirectUri);
  installUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(installUrl.toString());
  response.cookies.set("shopify_oauth_state", state, {
    httpOnly: true,
    sameSite: "none",
    secure: origin.startsWith("https://"),
    path: "/",
    maxAge: 300,
  });
  return response;
}
