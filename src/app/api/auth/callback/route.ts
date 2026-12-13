import { NextRequest, NextResponse } from "next/server";
import {
  getShopifyConfig,
  saveStoredToken,
  verifyShopifyHmac,
} from "@/lib/shopify";

export async function GET(req: NextRequest) {
  const cfg = getShopifyConfig();
  const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const forwardedProto = req.headers.get("x-forwarded-proto") || (forwardedHost?.includes("localhost") ? "http" : "https");
  const origin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : cfg.appUrl;

  const params = req.nextUrl.searchParams;
  const shop = params.get("shop");
  const code = params.get("code");
  const state = params.get("state");
  const storedState = req.cookies.get("shopify_oauth_state")?.value;

  if (!shop || !code) {
    return NextResponse.redirect(
      new URL("/?auth_error=Missing+shop+or+code+parameter", origin)
    );
  }

  if (storedState && state !== storedState) {
    return NextResponse.redirect(
      new URL("/?auth_error=OAuth+state+mismatch", origin)
    );
  }

  if (!verifyShopifyHmac(params, cfg.clientSecret)) {
    return NextResponse.redirect(
      new URL("/?auth_error=HMAC+verification+failed", origin)
    );
  }

  try {
    const tokenRes = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        code,
        expiring: 1,
      }),
    });

    const data = await tokenRes.json();
    if (!tokenRes.ok || !data?.access_token) {
      return NextResponse.redirect(
        new URL(
          `/?auth_error=${encodeURIComponent(
            data?.error_description || "Token exchange failed"
          )}`,
          origin
        )
      );
    }

    saveStoredToken({
      shop,
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      scope: data.scope,
      source: "oauth",
      obtainedAt: Date.now(),
      expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : undefined,
      refreshTokenExpiresAt: data.refresh_token_expires_in
        ? Date.now() + data.refresh_token_expires_in * 1000
        : undefined,
    });

    const response = NextResponse.redirect(
      new URL("/?connected=true", origin)
    );
    response.cookies.delete("shopify_oauth_state");
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "OAuth callback failed";
    return NextResponse.redirect(
      new URL(`/?auth_error=${encodeURIComponent(message)}`, origin)
    );
  }
}
