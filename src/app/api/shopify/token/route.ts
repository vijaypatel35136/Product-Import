import { NextRequest, NextResponse } from "next/server";
import {
  clearStoredToken,
  getShopifyConfig,
  requestClientCredentialsToken,
  saveStoredToken,
} from "@/lib/shopify";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const cfg = getShopifyConfig();

    if (body?.manualAccessToken && typeof body.manualAccessToken === "string") {
      const token = body.manualAccessToken.trim();
      if (!token) {
        return NextResponse.json(
          { error: "Access token cannot be empty." },
          { status: 400 }
        );
      }
      saveStoredToken({
        shop: cfg.shopDomain,
        accessToken: token,
        scope: cfg.scopes,
        source: "env",
        obtainedAt: Date.now(),
      });
      return NextResponse.json({
        success: true,
        source: "manual",
        message: "Access token saved locally.",
      });
    }

    const token = await requestClientCredentialsToken();
    return NextResponse.json({
      success: true,
      source: token.source,
      scope: token.scope,
      expiresAt: token.expiresAt,
      message: "Token acquired via client credentials grant.",
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to obtain token.",
      },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  clearStoredToken();
  return NextResponse.json({ success: true, message: "Disconnected stored token." });
}
