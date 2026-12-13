import crypto from "crypto";
import fs from "fs";
import path from "path";

const TOKEN_STORE_PATH = path.join(process.cwd(), ".shopify-token.json");

export interface StoredShopifyToken {
  shop: string;
  accessToken: string;
  refreshToken?: string;
  scope?: string;
  source: "env" | "oauth" | "client_credentials";
  expiresAt?: number;
  refreshTokenExpiresAt?: number;
  obtainedAt: number;
}

export function getShopifyConfig() {
  return {
    shopDomain: (process.env.SHOPIFY_SHOP_DOMAIN || "uvsna0-0f.myshopify.com")
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, ""),
    clientId: process.env.SHOPIFY_CLIENT_ID || "",
    clientSecret: process.env.SHOPIFY_CLIENT_SECRET || "",
    apiVersion: process.env.SHOPIFY_API_VERSION || "2026-10",
    scopes: process.env.SHOPIFY_SCOPES || "",
    appUrl: (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, ""),
    envAccessToken: process.env.SHOPIFY_ADMIN_ACCESS_TOKEN || "",
  };
}

export function saveStoredToken(token: StoredShopifyToken) {
  try {
    fs.writeFileSync(TOKEN_STORE_PATH, JSON.stringify(token, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to persist Shopify token:", err);
  }
}

export function readStoredToken(): StoredShopifyToken | null {
  try {
    if (!fs.existsSync(TOKEN_STORE_PATH)) return null;
    const raw = fs.readFileSync(TOKEN_STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as StoredShopifyToken;
    if (!parsed?.accessToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function refreshOfflineToken(
  existing: StoredShopifyToken
): Promise<StoredShopifyToken> {
  const cfg = getShopifyConfig();
  if (!existing.refreshToken) {
    throw new Error("Stored token expired and no refresh_token is available. Please re-authorize via OAuth.");
  }
  const url = `https://${existing.shop}/admin/oauth/access_token`;
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: "refresh_token",
    refresh_token: existing.refreshToken,
  });

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `Failed to refresh Shopify offline token (HTTP ${res.status}): ${rawText.slice(0, 240)}`
    );
  }

  const data = JSON.parse(rawText) as {
    access_token: string;
    refresh_token?: string;
    scope?: string;
    expires_in?: number;
    refresh_token_expires_in?: number;
  };

  const updated: StoredShopifyToken = {
    shop: existing.shop,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || existing.refreshToken,
    scope: data.scope || existing.scope,
    source: "oauth",
    obtainedAt: Date.now(),
    expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : undefined,
    refreshTokenExpiresAt: data.refresh_token_expires_in
      ? Date.now() + data.refresh_token_expires_in * 1000
      : existing.refreshTokenExpiresAt,
  };
  saveStoredToken(updated);
  return updated;
}

export function clearStoredToken() {
  try {
    if (fs.existsSync(TOKEN_STORE_PATH)) {
      fs.unlinkSync(TOKEN_STORE_PATH);
    }
  } catch {
    // ignore
  }
}

export async function requestClientCredentialsToken(): Promise<StoredShopifyToken> {
  const cfg = getShopifyConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error("Missing SHOPIFY_CLIENT_ID or SHOPIFY_CLIENT_SECRET in .env.local");
  }
  const url = `https://${cfg.shopDomain}/admin/oauth/access_token`;
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
  });

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  const rawText = await res.text();
  if (!res.ok) {
    if (rawText.includes("app_not_installed")) {
      throw new Error(
        `App is not installed on ${cfg.shopDomain} yet. Install it via Shopify Dev Dashboard or click "Install App (OAuth)" first.`
      );
    }
    if (rawText.includes("shop_not_permitted")) {
      throw new Error(
        `Shopify blocked Client Credentials (shop_not_permitted) because ${cfg.shopDomain} is an external/collaborator store not owned by your app's organization. Use Option A (OAuth with updated App URL & Redirect URL) or Option C (paste a custom app Admin API token shpat_...) instead.`
      );
    }
    throw new Error(
      `Shopify token request failed (HTTP ${res.status}): ${rawText.slice(0, 240)}`
    );
  }

  const data = JSON.parse(rawText) as {
    access_token: string;
    scope?: string;
    expires_in?: number;
  };

  const token: StoredShopifyToken = {
    shop: cfg.shopDomain,
    accessToken: data.access_token,
    scope: data.scope,
    source: "client_credentials",
    obtainedAt: Date.now(),
    expiresAt: data.expires_in ? Date.now() + data.expires_in * 1000 : undefined,
  };
  saveStoredToken(token);
  return token;
}

export async function getActiveShopifyToken(): Promise<StoredShopifyToken> {
  const cfg = getShopifyConfig();
  if (cfg.envAccessToken) {
    return {
      shop: cfg.shopDomain,
      accessToken: cfg.envAccessToken,
      scope: cfg.scopes,
      source: "env",
      obtainedAt: Date.now(),
    };
  }
  const stored = readStoredToken();
  if (stored && stored.shop === cfg.shopDomain) {
    if (stored.expiresAt && Date.now() >= stored.expiresAt - 60_000) {
      if (stored.refreshToken) {
        return refreshOfflineToken(stored);
      }
      return requestClientCredentialsToken();
    }
    return stored;
  }
  return requestClientCredentialsToken();
}

export function verifyShopifyHmac(query: URLSearchParams, secret: string): boolean {
  const hmac = query.get("hmac");
  if (!hmac || !secret) return false;

  const pairs: string[] = [];
  query.forEach((value, key) => {
    if (key === "hmac" || key === "signature") return;
    pairs.push(`${key}=${value}`);
  });
  pairs.sort();
  const message = pairs.join("&");

  const generated = crypto
    .createHmac("sha256", secret)
    .update(message)
    .digest("hex");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(generated, "utf-8"),
      Buffer.from(hmac, "utf-8")
    );
  } catch {
    return false;
  }
}

export async function shopifyGraphQL<T = unknown>(
  query: string,
  variables?: Record<string, unknown>
): Promise<{ data?: T; errors?: Array<{ message: string }> }> {
  const cfg = getShopifyConfig();
  const token = await getActiveShopifyToken();
  const endpoint = `https://${cfg.shopDomain}/admin/api/${cfg.apiVersion}/graphql.json`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": token.accessToken,
    },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      `Shopify Admin GraphQL error (HTTP ${res.status}): ${JSON.stringify(json)?.slice(0, 300)}`
    );
  }
  return json as { data?: T; errors?: Array<{ message: string }> };
}

export async function shopifyRest<T = unknown>(
  endpointPath: string,
  options?: RequestInit
): Promise<T> {
  const cfg = getShopifyConfig();
  const token = await getActiveShopifyToken();
  const url = `https://${cfg.shopDomain}/admin/api/${cfg.apiVersion}${endpointPath}`;

  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": token.accessToken,
      ...(options?.headers || {}),
    },
    cache: "no-store",
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `Shopify REST API error (HTTP ${res.status}): ${text.slice(0, 300)}`
    );
  }
  return (text ? JSON.parse(text) : {}) as T;
}
