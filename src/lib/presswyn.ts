export interface PresswynProductSummary {
  id?: string;
  supplierProductId?: string;
  sku?: string;
  name?: string;
  description?: string;
  metadata?: {
    product?: {
      categories?: Array<{ category_name: string; category_uuid: string }>;
      product_code?: string;
      product_uuid?: string;
      product_description?: string;
    };
    [key: string]: unknown;
  };
}

export interface PresswynBasePrice {
  id: string;
  product_id: string;
  run_size: string;
  color_spec: string;
  supplier_price: number;
  currency: string;
  effective_at?: string;
  supplier_base_price_id?: string;
  supplier_runsize_id?: string;
  supplier_colorspec_id?: string;
  can_group_ship?: boolean;
}

export interface PresswynOptionPrice {
  id: string;
  option_id: string;
  supplier_price: number;
  currency: string;
  start_quantity?: number;
  end_quantity?: number;
  price_per_quantity?: number;
  is_flat_fee?: boolean;
  is_percentage?: boolean;
  run_size?: string | null;
  color_spec?: string | null;
}

export interface PresswynOption {
  id: string;
  supplierOptionId: string;
  name: string;
  metadata?: {
    capi_name?: string;
    option_uuid?: string;
    capi_description?: string;
    option_description?: string;
    option_constraints?: unknown;
  };
  prices?: PresswynOptionPrice[];
}

export interface PresswynOptionGroup {
  id: string;
  supplierOptionGroupId: string;
  name: string;
  position: number;
  options: PresswynOption[];
}

export interface PresswynProductConfiguration {
  success: boolean;
  product: PresswynProductSummary;
  basePrices: PresswynBasePrice[];
  optionGroups: PresswynOptionGroup[];
  options?: PresswynOption[];
}

export interface PresswynQuoteRequest {
  productId: string;
  quantity: number;
  colorSpec: string;
  optionIds: string[];
}

export interface PresswynQuoteBreakdownItem {
  type: string;
  name: string;
  amount: number;
  details?: Record<string, unknown>;
}

export interface PresswynQuoteResponse {
  success: boolean;
  quote?: {
    productId: string;
    productName: string;
    quantity: number;
    colorSpec: string;
    supplierBasePrice: number;
    optionTotal: number;
    supplierTotal: number;
    markupPercent: number;
    markupAmount: number;
    customerTotal: number;
    breakdown: PresswynQuoteBreakdownItem[];
  };
  error?: string;
  message?: string;
}

export function getPresswynBaseUrl(): string {
  return (
    process.env.PRESSWYN_API_BASE_URL ||
    process.env.NEXT_PUBLIC_PRESSWYN_API_BASE_URL ||
    "https://presswyn-backend.onrender.com"
  ).replace(/\/+$/, "");
}

export async function presswynHealthCheck() {
  const url = `${getPresswynBaseUrl()}/api/health`;
  const start = Date.now();
  const res = await fetch(url, { cache: "no-store" });
  const latencyMs = Date.now() - start;
  const text = await res.text();
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, latencyMs, url, data };
}

export async function presswynListProducts() {
  const url = `${getPresswynBaseUrl()}/api/products`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Presswyn /api/products returned HTTP ${res.status}`);
  }
  const data = await res.json();
  return data;
}

export async function presswynGetConfiguration(
  productId: string
): Promise<PresswynProductConfiguration> {
  const url = `${getPresswynBaseUrl()}/api/products/${encodeURIComponent(
    productId.trim()
  )}/configuration`;
  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      data?.error ||
        data?.message ||
        `Failed to fetch configuration (HTTP ${res.status})`
    );
  }
  return data as PresswynProductConfiguration;
}

export async function presswynGetQuote(
  payload: PresswynQuoteRequest
): Promise<PresswynQuoteResponse> {
  const url = `${getPresswynBaseUrl()}/api/quote`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      data?.error || data?.message || `Failed to fetch quote (HTTP ${res.status})`
    );
  }
  return data as PresswynQuoteResponse;
}
