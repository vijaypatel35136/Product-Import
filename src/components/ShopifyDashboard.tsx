"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  ShoppingBag,
  UploadCloud,
  ExternalLink,
  PlugZap,
  Package,
  Settings2,
  ClipboardCheck,
  Copy,
  Check,
  KeyRound,
  Trash2,
} from "lucide-react";
import type {
  PresswynProductConfiguration,
  PresswynQuoteResponse,
} from "@/lib/presswyn";

interface HealthState {
  ok: boolean;
  status?: number;
  latencyMs?: number;
  data?: unknown;
  error?: string;
}

interface ShopifyStatusState {
  connected: boolean;
  source?: string | null;
  shopDomain: string;
  apiVersion: string;
  scopesCount: number;
  scopes: string[];
  redirectUri: string;
  installUrl: string;
  shop?: { name: string; myshopifyDomain: string; currencyCode: string } | null;
  message?: string;
}

interface ShopifyProductItem {
  id: string;
  title: string;
  handle: string;
  status: string;
  vendor: string;
  productType: string;
  tags: string[];
  totalInventory: number;
  updatedAt: string;
  variants: Array<{
    id: string;
    title: string;
    sku: string | null;
    price: string;
    inventoryQuantity: number | null;
  }>;
  metafields: Array<{
    namespace: string;
    key: string;
    value: string;
  }>;
}

const DEFAULT_PRODUCT_ID =
  process.env.NEXT_PUBLIC_DEFAULT_PRODUCT_ID ||
  "3f975282-43a5-410d-9010-807fec07d4bb";

export default function ShopifyDashboard() {
  const [activeTab, setActiveTab] = useState<"import" | "shopify" | "setup">(
    "import"
  );

  // Health & Shopify status
  const [health, setHealth] = useState<HealthState | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [shopifyStatus, setShopifyStatus] = useState<ShopifyStatusState | null>(
    null
  );
  const [statusLoading, setStatusLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [manualToken, setManualToken] = useState("");
  const [tokenBusy, setTokenBusy] = useState(false);

  // Presswyn product list & config
  const [productIdInput, setProductIdInput] = useState(DEFAULT_PRODUCT_ID);
  const [configLoading, setConfigLoading] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [config, setConfig] = useState<PresswynProductConfiguration | null>(
    null
  );
  const [backendProductsCount, setBackendProductsCount] = useState<number | null>(
    null
  );

  // Configurator selections
  const [selectedQty, setSelectedQty] = useState<number | null>(null);
  const [selectedColor, setSelectedColor] = useState<string>("");
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
  const [artworkUrl, setArtworkUrl] = useState<string>("");

  // Live Quote
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteData, setQuoteData] = useState<PresswynQuoteResponse["quote"] | null>(
    null
  );
  const quoteAbortRef = useRef<AbortController | null>(null);

  // Import form
  const [importTitle, setImportTitle] = useState("");
  const [importVendor, setImportVendor] = useState("Presswyn");
  const [importType, setImportType] = useState("Business Cards");
  const [importTags, setImportTags] = useState("print, custom");
  const [importStatus, setImportStatus] = useState<"DRAFT" | "ACTIVE">("ACTIVE");
  const [createVariants, setCreateVariants] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    type: "success" | "error";
    text: string;
    adminUrl?: string;
    variantsCreated?: number;
    metafieldsSaved?: number;
  } | null>(null);

  // Shopify existing products
  const [shopifyProducts, setShopifyProducts] = useState<ShopifyProductItem[]>(
    []
  );
  const [shopifyProductsLoading, setShopifyProductsLoading] = useState(false);
  const [shopifyProductsError, setShopifyProductsError] = useState<string | null>(
    null
  );

  // Copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const checkHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const res = await fetch("/api/presswyn/health");
      const data = await res.json();
      setHealth(data);
    } catch (err) {
      setHealth({
        ok: false,
        error: err instanceof Error ? err.message : "Health check failed",
      });
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const checkShopifyStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch("/api/shopify/status");
      const data = await res.json();
      setShopifyStatus(data);
    } catch {
      setShopifyStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const fetchBackendProductsCount = useCallback(async () => {
    try {
      const res = await fetch("/api/presswyn/products");
      const data = await res.json();
      if (Array.isArray(data?.products)) {
        setBackendProductsCount(data.products.length);
      }
    } catch {
      setBackendProductsCount(null);
    }
  }, []);

  const loadConfiguration = useCallback(async (id: string) => {
    const cleanId = id.trim();
    if (!cleanId) return;
    setConfigLoading(true);
    setConfigError(null);
    setQuoteData(null);
    setQuoteError(null);
    setImportResult(null);

    try {
      const res = await fetch(
        `/api/presswyn/products/${encodeURIComponent(cleanId)}/configuration`
      );
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to load product configuration");
      }
      const cfg = data as PresswynProductConfiguration;
      setConfig(cfg);

      // Populate import fields
      const categoryName =
        cfg.product?.metadata?.product?.categories?.[0]?.category_name ||
        "Print Products";
      setImportTitle(cfg.product?.name || "");
      setImportType(categoryName);
      setImportVendor("Presswyn");

      // Pick default quantity (prefer 500 if available, otherwise first)
      const quantities = Array.from(
        new Set((cfg.basePrices || []).map((b) => Number(b.run_size)))
      ).sort((a, b) => a - b);
      const defaultQty = quantities.includes(500) ? 500 : quantities[0] ?? null;
      setSelectedQty(defaultQty);

      // Pick default colorSpec (prefer 4/4 if available for that qty)
      const matchingColors = Array.from(
        new Set(
          (cfg.basePrices || [])
            .filter((b) => Number(b.run_size) === defaultQty)
            .map((b) => b.color_spec)
        )
      );
      const defaultColor = matchingColors.includes("4/4")
        ? "4/4"
        : matchingColors[0] || "";
      setSelectedColor(defaultColor);
      setSelectedOptionIds([]);
    } catch (err) {
      setConfig(null);
      setConfigError(
        err instanceof Error ? err.message : "Failed to load configuration"
      );
    } finally {
      setConfigLoading(false);
    }
  }, []);

  const fetchShopifyProducts = useCallback(async () => {
    setShopifyProductsLoading(true);
    setShopifyProductsError(null);
    try {
      const res = await fetch("/api/shopify/products");
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Failed to load Shopify products");
      }
      setShopifyProducts(data.products || []);
    } catch (err) {
      setShopifyProductsError(
        err instanceof Error ? err.message : "Failed to fetch Shopify products"
      );
    } finally {
      setShopifyProductsLoading(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    checkHealth();
    checkShopifyStatus();
    fetchBackendProductsCount();
    loadConfiguration(DEFAULT_PRODUCT_ID);

    // Handle OAuth redirect query params
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("connected") === "true") {
        setAuthMessage({
          type: "success",
          text: "Shopify app connected successfully via OAuth!",
        });
        window.history.replaceState({}, "", "/");
      } else if (params.get("auth_error")) {
        setAuthMessage({
          type: "error",
          text: params.get("auth_error") || "OAuth failed",
        });
        window.history.replaceState({}, "", "/");
      }
    }
  }, [checkHealth, checkShopifyStatus, fetchBackendProductsCount, loadConfiguration]);

  // Derived quantities & colors
  const availableQuantities = useMemo(() => {
    if (!config?.basePrices) return [];
    return Array.from(
      new Set(config.basePrices.map((b) => Number(b.run_size)))
    ).sort((a, b) => a - b);
  }, [config]);

  const availableColors = useMemo(() => {
    if (!config?.basePrices || !selectedQty) return [];
    return Array.from(
      new Set(
        config.basePrices
          .filter((b) => Number(b.run_size) === selectedQty)
          .map((b) => b.color_spec)
      )
    ).sort();
  }, [config, selectedQty]);

  // Debounced live quote request whenever selection changes
  useEffect(() => {
    const productId =
      config?.product?.supplierProductId || productIdInput.trim();
    if (!config || !productId || !selectedQty || !selectedColor) {
      return;
    }

    const timer = setTimeout(async () => {
      quoteAbortRef.current?.abort();
      const controller = new AbortController();
      quoteAbortRef.current = controller;

      setQuoteLoading(true);
      setQuoteError(null);

      try {
        const res = await fetch("/api/presswyn/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId,
            quantity: selectedQty,
            colorSpec: selectedColor,
            optionIds: selectedOptionIds,
          }),
          signal: controller.signal,
        });
        const data = (await res.json()) as PresswynQuoteResponse;
        if (!res.ok || !data?.success || !data?.quote) {
          throw new Error(
            data?.error || data?.message || "Invalid selection for quote"
          );
        }
        setQuoteData(data.quote);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setQuoteData(null);
        setQuoteError(
          err instanceof Error ? err.message : "Failed to calculate quote"
        );
      } finally {
        setQuoteLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [config, productIdInput, selectedQty, selectedColor, selectedOptionIds]);

  // Toggle option (select / deselect)
  const toggleOption = (supplierOptionId: string) => {
    setSelectedOptionIds((prev) =>
      prev.includes(supplierOptionId)
        ? prev.filter((id) => id !== supplierOptionId)
        : [...prev, supplierOptionId]
    );
  };

  // Line item properties preview (from Presswyn-Shopify-API-Guide.docx)
  const lineItemProperties = useMemo(() => {
    if (!config) return null;
    return {
      supplier_product_id:
        config.product?.supplierProductId || productIdInput.trim(),
      quantity: String(selectedQty ?? ""),
      color_spec: selectedColor,
      supplier_option_ids: selectedOptionIds.join(","),
      quote_total: quoteData ? String(quoteData.customerTotal) : "",
      ...(artworkUrl ? { artwork_url: artworkUrl } : {}),
    };
  }, [config, productIdInput, selectedQty, selectedColor, selectedOptionIds, quoteData, artworkUrl]);

  const handleImportToShopify = async () => {
    if (!config) return;
    setImporting(true);
    setImportResult(null);
    try {
      const productId =
        config.product?.supplierProductId || productIdInput.trim();
      const res = await fetch("/api/shopify/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          configuration: config,
          title: importTitle.trim() || config.product?.name,
          vendor: importVendor.trim() || "Presswyn",
          productType: importType.trim() || "Print Products",
          tags: importTags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
          status: importStatus,
          createVariants,
          selectedQuote: quoteData
            ? {
                quantity: quoteData.quantity,
                colorSpec: quoteData.colorSpec,
                optionIds: selectedOptionIds,
                customerTotal: quoteData.customerTotal,
                supplierBasePrice: quoteData.supplierBasePrice,
                markupPercent: quoteData.markupPercent,
              }
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Import failed");
      }
      setImportResult({
        type: "success",
        text: `Imported "${data.product.title}" with ${data.variantsCreated} variant(s) and ${data.metafieldsSaved} Presswyn metafield(s)!`,
        adminUrl: data.adminUrl,
        variantsCreated: data.variantsCreated,
        metafieldsSaved: data.metafieldsSaved,
      });
      // Refresh Shopify products list in background
      fetchShopifyProducts();
    } catch (err) {
      setImportResult({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to import product to Shopify",
      });
    } finally {
      setImporting(false);
    }
  };

  const handleTryClientCredentials = async () => {
    setTokenBusy(true);
    setAuthMessage(null);
    try {
      const res = await fetch("/api/shopify/token", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Client credentials request failed");
      }
      setAuthMessage({ type: "success", text: data.message });
      await checkShopifyStatus();
    } catch (err) {
      setAuthMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to connect",
      });
    } finally {
      setTokenBusy(false);
    }
  };

  const handleSaveManualToken = async () => {
    if (!manualToken.trim()) return;
    setTokenBusy(true);
    setAuthMessage(null);
    try {
      const res = await fetch("/api/shopify/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ manualAccessToken: manualToken.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Could not save token");
      }
      setManualToken("");
      setAuthMessage({
        type: "success",
        text: "Access token saved. Checking Shopify store connection...",
      });
      await checkShopifyStatus();
    } catch (err) {
      setAuthMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save token",
      });
    } finally {
      setTokenBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setTokenBusy(true);
    await fetch("/api/shopify/token", { method: "DELETE" });
    setAuthMessage({ type: "success", text: "Disconnected local token." });
    await checkShopifyStatus();
    setTokenBusy(false);
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  return (
    <div className="min-h-screen bg-[#f6f6f7] text-[#1a1a1a]">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold leading-tight">
                Presswyn Shopify Product App
              </h1>
              <p className="text-xs text-gray-500">
                Store:{" "}
                <span className="font-mono text-gray-700">
                  {shopifyStatus?.shopDomain || "uvsna0-0f.myshopify.com"}
                </span>{" "}
                · API v{shopifyStatus?.apiVersion || "2026-10"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={checkHealth}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition bg-white hover:bg-gray-50 border-gray-200"
              title="Re-check Presswyn backend health"
            >
              {healthLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-gray-500" />
              ) : health?.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-red-500" />
              )}
              Presswyn API{" "}
              {health?.ok ? `OK (${health.latencyMs}ms)` : "Offline"}
            </button>

            <button
              onClick={() => setActiveTab("setup")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                shopifyStatus?.connected
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-amber-50 border-amber-200 text-amber-800"
              }`}
            >
              {statusLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : shopifyStatus?.connected ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <PlugZap className="w-3.5 h-3.5 text-amber-600" />
              )}
              {shopifyStatus?.connected
                ? `Shopify Connected (${shopifyStatus.source})`
                : "Shopify Not Installed"}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex gap-1 border-t border-gray-100">
          {[
            { id: "import" as const, label: "Fetch & Import Product", icon: UploadCloud },
            { id: "shopify" as const, label: "Shopify Admin Products", icon: Package },
            { id: "setup" as const, label: "API Checks & Auth Setup", icon: Settings2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === "shopify" && shopifyStatus?.connected) {
                    fetchShopifyProducts();
                  }
                }}
                className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition ${
                  active
                    ? "border-emerald-600 text-emerald-700"
                    : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {authMessage && (
          <div
            className={`mb-5 p-3.5 rounded-xl border flex items-start gap-2.5 text-sm ${
              authMessage.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {authMessage.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            )}
            <span className="flex-1">{authMessage.text}</span>
            <button
              onClick={() => setAuthMessage(null)}
              className="text-xs underline opacity-75 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* TAB 1: FETCH & IMPORT */}
        {activeTab === "import" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left column: Fetch & Configure */}
            <div className="lg:col-span-7 space-y-6">
              {/* Product ID Loader Card */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h2 className="text-base font-semibold">
                      1. Fetch Product from Presswyn API
                    </h2>
                    <p className="text-xs text-gray-500">
                      Endpoint:{" "}
                      <code className="bg-gray-100 px-1.5 py-0.5 rounded">
                        GET /api/products/&#123;productId&#125;/configuration
                      </code>
                    </p>
                  </div>
                  {backendProductsCount !== null && (
                    <span className="text-xs bg-gray-100 text-gray-600 px-2.5 py-1 rounded-full">
                      Catalog list: {backendProductsCount} items
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={productIdInput}
                    onChange={(e) => setProductIdInput(e.target.value)}
                    placeholder="Enter Presswyn productId UUID..."
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    onClick={() => loadConfiguration(productIdInput)}
                    disabled={configLoading}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gray-900 text-white text-sm font-medium hover:bg-gray-800 disabled:opacity-60 transition"
                  >
                    {configLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    Fetch Product
                  </button>
                </div>

                {configError && (
                  <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{configError}</span>
                  </div>
                )}
              </div>

              {/* Configurator Card */}
              {config && (
                <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-5">
                  <div className="border-b border-gray-100 pb-4">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                        {config.product?.metadata?.product?.categories?.[0]
                          ?.category_name || "Product"}
                      </span>
                      <span className="text-xs font-mono text-gray-500">
                        SKU: {config.product?.sku || "—"}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold">
                      {config.product?.name}
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {config.basePrices?.length || 0} base prices ·{" "}
                      {config.optionGroups?.length || 0} option groups loaded
                      dynamically
                    </p>
                  </div>

                  {/* Quantity Selector */}
                  <div>
                    <label className="block text-sm font-medium text-gray-800 mb-2">
                      Quantity
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {availableQuantities.map((qty) => (
                        <button
                          key={qty}
                          onClick={() => {
                            setSelectedQty(qty);
                            const validColors = (config.basePrices || [])
                              .filter((b) => Number(b.run_size) === qty)
                              .map((b) => b.color_spec);
                            if (
                              validColors.length &&
                              !validColors.includes(selectedColor)
                            ) {
                              setSelectedColor(validColors[0]);
                            }
                          }}
                          className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition ${
                            selectedQty === qty
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                              : "bg-white text-gray-700 border-gray-200 hover:border-gray-400"
                          }`}
                        >
                          {qty.toLocaleString()}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Color Spec Selector */}
                  <div>
                    <label className="block text-sm font-medium text-gray-800 mb-2">
                      Color Specification
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {availableColors.map((color) => (
                        <button
                          key={color}
                          onClick={() => setSelectedColor(color)}
                          className={`px-4 py-2 rounded-lg text-sm font-medium border transition ${
                            selectedColor === color
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                              : "bg-white text-gray-700 border-gray-200 hover:border-gray-400"
                          }`}
                        >
                          {color}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Option Groups */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-sm font-medium text-gray-800">
                        Options (uses{" "}
                        <code className="text-xs bg-gray-100 px-1 rounded">
                          supplierOptionId
                        </code>
                        )
                      </label>
                      {selectedOptionIds.length > 0 && (
                        <button
                          onClick={() => setSelectedOptionIds([])}
                          className="text-xs text-red-600 hover:underline"
                        >
                          Clear selected ({selectedOptionIds.length})
                        </button>
                      )}
                    </div>
                    <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                      {(config.optionGroups || []).map((group) => (
                        <div
                          key={group.id}
                          className="p-3 rounded-xl bg-gray-50 border border-gray-200"
                        >
                          <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">
                            {group.name}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {(group.options || []).map((opt) => {
                              const checked = selectedOptionIds.includes(
                                opt.supplierOptionId
                              );
                              return (
                                <button
                                  key={opt.id}
                                  onClick={() =>
                                    toggleOption(opt.supplierOptionId)
                                  }
                                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition text-left ${
                                    checked
                                      ? "bg-gray-900 text-white border-gray-900"
                                      : "bg-white text-gray-700 border-gray-200 hover:border-gray-400"
                                  }`}
                                >
                                  {opt.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Optional Artwork URL */}
                  <div>
                    <label className="block text-sm font-medium text-gray-800 mb-1.5">
                      Artwork URL{" "}
                      <span className="text-xs text-gray-400 font-normal">
                        (optional line-item property)
                      </span>
                    </label>
                    <input
                      type="url"
                      value={artworkUrl}
                      onChange={(e) => setArtworkUrl(e.target.value)}
                      placeholder="https://example.com/design.pdf"
                      className="w-full px-3.5 py-2 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Right column: Live Quote + Import to Shopify */}
            <div className="lg:col-span-5 space-y-6">
              {/* Live Quote Card */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-base font-semibold">2. Live Quote</h2>
                  <code className="text-[11px] bg-gray-100 px-2 py-0.5 rounded text-gray-600">
                    POST /api/quote
                  </code>
                </div>

                {quoteLoading ? (
                  <div className="py-8 flex flex-col items-center justify-center text-gray-500 gap-2">
                    <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                    <span className="text-sm">Calculating live quote...</span>
                  </div>
                ) : quoteError ? (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>{quoteError}</span>
                  </div>
                ) : quoteData ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-baseline justify-between">
                      <div>
                        <p className="text-xs font-medium text-emerald-800">
                          Customer Total (quote.customerTotal)
                        </p>
                        <p className="text-xs text-emerald-700 mt-0.5">
                          Qty {quoteData.quantity} · Color {quoteData.colorSpec}
                        </p>
                      </div>
                      <p className="text-3xl font-bold text-emerald-900">
                        ${quoteData.customerTotal.toFixed(2)}
                      </p>
                    </div>

                    <div className="text-sm space-y-1.5 border-t border-gray-100 pt-3">
                      <div className="flex justify-between text-gray-600">
                        <span>Supplier Base Price</span>
                        <span>${quoteData.supplierBasePrice.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-gray-600">
                        <span>Option Total</span>
                        <span>${quoteData.optionTotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-gray-600">
                        <span>Supplier Total</span>
                        <span>${quoteData.supplierTotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-gray-600">
                        <span>Markup ({quoteData.markupPercent}%)</span>
                        <span>${quoteData.markupAmount.toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 py-4">
                    Load a product configuration to calculate a live quote.
                  </p>
                )}

                {/* Line-Item Properties Preview */}
                {lineItemProperties && (
                  <div className="mt-4 pt-4 border-t border-gray-100">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-semibold text-gray-600">
                        Cart Line-Item Properties
                      </span>
                      <button
                        onClick={() =>
                          copyText(
                            "props",
                            JSON.stringify(lineItemProperties, null, 2)
                          )
                        }
                        className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800"
                      >
                        {copiedKey === "props" ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        Copy
                      </button>
                    </div>
                    <pre className="text-[11px] bg-gray-900 text-gray-100 p-3 rounded-xl overflow-x-auto">
                      {JSON.stringify(lineItemProperties, null, 2)}
                    </pre>
                  </div>
                )}
              </div>

              {/* Import to Shopify Admin Card */}
              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 space-y-4">
                <div>
                  <h2 className="text-base font-semibold">
                    3. Add Product to Shopify Admin
                  </h2>
                  <p className="text-xs text-gray-500">
                    Creates product with full details, variants, SKU, options &
                    Presswyn metafields.
                  </p>
                </div>

                {!shopifyStatus?.connected && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-medium">
                        Shopify store is not connected yet.
                      </p>
                      <button
                        onClick={() => setActiveTab("setup")}
                        className="underline mt-1 font-medium"
                      >
                        Go to API Checks & Auth Setup →
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      Product Title
                    </label>
                    <input
                      type="text"
                      value={importTitle}
                      onChange={(e) => setImportTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Vendor
                      </label>
                      <input
                        type="text"
                        value={importVendor}
                        onChange={(e) => setImportVendor(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Product Type
                      </label>
                      <input
                        type="text"
                        value={importType}
                        onChange={(e) => setImportType(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Status
                      </label>
                      <select
                        value={importStatus}
                        onChange={(e) =>
                          setImportStatus(e.target.value as "DRAFT" | "ACTIVE")
                        }
                        className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        <option value="DRAFT">Draft</option>
                        <option value="ACTIVE">Active</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Tags (comma separated)
                      </label>
                      <input
                        type="text"
                        value={importTags}
                        onChange={(e) => setImportTags(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={createVariants}
                      onChange={(e) => setCreateVariants(e.target.checked)}
                      className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    Create variants for all Quantity × Color Spec combinations
                  </label>
                </div>

                <button
                  onClick={handleImportToShopify}
                  disabled={importing || !config || !quoteData}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition shadow-sm"
                >
                  {importing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UploadCloud className="w-4 h-4" />
                  )}
                  {importing
                    ? "Importing to Shopify..."
                    : "Add Product to Shopify Admin"}
                </button>

                {importResult && (
                  <div
                    className={`p-3.5 rounded-xl border text-sm ${
                      importResult.type === "success"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-red-50 border-red-200 text-red-800"
                    }`}
                  >
                    <p>{importResult.text}</p>
                    {importResult.adminUrl && (
                      <a
                        href={importResult.adminUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 mt-2 text-xs font-semibold underline"
                      >
                        Open in Shopify Admin
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: SHOPIFY PRODUCTS */}
        {activeTab === "shopify" && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-lg font-semibold">
                  Shopify Admin Products
                </h2>
                <p className="text-xs text-gray-500">
                  Live products fetched from{" "}
                  <span className="font-mono">
                    {shopifyStatus?.shopDomain || "uvsna0-0f.myshopify.com"}
                  </span>{" "}
                  via Admin GraphQL API ({shopifyStatus?.apiVersion || "2026-10"}
                  )
                </p>
              </div>
              <button
                onClick={fetchShopifyProducts}
                disabled={shopifyProductsLoading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gray-900 text-white text-sm font-medium hover:bg-gray-800 disabled:opacity-60"
              >
                {shopifyProductsLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                Refresh Products
              </button>
            </div>

            {shopifyProductsError && (
              <div className="mb-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <p>{shopifyProductsError}</p>
                  <button
                    onClick={() => setActiveTab("setup")}
                    className="underline mt-1 text-xs font-semibold"
                  >
                    Connect Shopify App in Setup Tab →
                  </button>
                </div>
              </div>
            )}

            {shopifyProducts.length === 0 && !shopifyProductsLoading ? (
              <div className="py-12 text-center text-gray-500 text-sm">
                No products loaded yet. Click &quot;Refresh Products&quot; once
                Shopify is connected.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-gray-200 text-xs text-gray-500 uppercase">
                    <tr>
                      <th className="py-3 pr-4">Title</th>
                      <th className="py-3 pr-4">Status</th>
                      <th className="py-3 pr-4">Vendor / Type</th>
                      <th className="py-3 pr-4">Variants</th>
                      <th className="py-3 pr-4">Presswyn ID</th>
                      <th className="py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {shopifyProducts.map((prod) => {
                      const presswynMeta = prod.metafields.find(
                        (m) => m.key === "supplier_product_id"
                      );
                      const numericId = prod.id.split("/").pop();
                      const adminUrl = `https://${
                        shopifyStatus?.shopDomain || "uvsna0-0f.myshopify.com"
                      }/admin/products/${numericId}`;
                      return (
                        <tr key={prod.id} className="hover:bg-gray-50">
                          <td className="py-3 pr-4 font-medium">
                            {prod.title}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                prod.status === "ACTIVE"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-gray-100 text-gray-600"
                              }`}
                            >
                              {prod.status}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-gray-600 text-xs">
                            {prod.vendor} · {prod.productType || "—"}
                          </td>
                          <td className="py-3 pr-4 text-xs text-gray-600">
                            {prod.variants.length} variant(s)
                          </td>
                          <td className="py-3 pr-4 font-mono text-xs text-gray-500">
                            {presswynMeta
                              ? `${presswynMeta.value.slice(0, 12)}...`
                              : "—"}
                          </td>
                          <td className="py-3">
                            <a
                              href={adminUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                            >
                              Admin
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SETUP & API ACCEPTANCE CHECKLIST */}
        {activeTab === "setup" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Shopify Auth Card */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-5">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-semibold flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-emerald-600" />
                    Shopify Connection Setup
                  </h2>
                  <p className="text-xs text-gray-500 mt-1">
                    {shopifyStatus?.shopDomain} · API{" "}
                    {shopifyStatus?.apiVersion} ·{" "}
                    {shopifyStatus?.scopesCount || 16} scopes
                  </p>
                </div>
                {shopifyStatus?.connected && (
                  <button
                    onClick={handleDisconnect}
                    disabled={tokenBusy}
                    className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                )}
              </div>

              <div
                className={`p-4 rounded-xl border text-sm ${
                  shopifyStatus?.connected
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-amber-50 border-amber-200 text-amber-800"
                }`}
              >
                {shopifyStatus?.connected ? (
                  <div>
                    <p className="font-semibold">
                      Connected to {shopifyStatus.shop?.name || shopifyStatus.shopDomain}
                    </p>
                    <p className="text-xs mt-1">
                      Auth source: <code>{shopifyStatus.source}</code> · Currency:{" "}
                      {shopifyStatus.shop?.currencyCode || "—"}
                    </p>
                  </div>
                ) : (
                  <p>{shopifyStatus?.message || "Not connected yet."}</p>
                )}
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                  Option A — Install App via OAuth
                </p>
                <a
                  href={shopifyStatus?.installUrl || "/api/auth"}
                  target="_top"
                  rel="noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition"
                >
                  <ExternalLink className="w-4 h-4" />
                  Install App on uvsna0-0f.myshopify.com
                </a>
                <div className="flex items-center justify-between bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-xs">
                  <span className="text-gray-600 truncate">
                    Redirect URL:{" "}
                    <code className="font-mono text-gray-900">
                      {shopifyStatus?.redirectUri ||
                        "http://localhost:3000/api/auth/callback"}
                    </code>
                  </span>
                  <button
                    onClick={() =>
                      copyText(
                        "redirect",
                        shopifyStatus?.redirectUri ||
                          "http://localhost:3000/api/auth/callback"
                      )
                    }
                    className="ml-2 text-emerald-700 font-medium shrink-0"
                  >
                    {copiedKey === "redirect" ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-gray-100">
                <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                  Option B — Client Credentials Grant (after install)
                </p>
                <button
                  onClick={handleTryClientCredentials}
                  disabled={tokenBusy}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gray-900 text-white text-sm font-medium hover:bg-gray-800 disabled:opacity-60"
                >
                  {tokenBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <PlugZap className="w-4 h-4" />
                  )}
                  Fetch Token via Client Credentials
                </button>
              </div>

              <div className="space-y-2 pt-3 border-t border-gray-100">
                <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                  Option C — Paste Admin API Access Token (shpat_...)
                </p>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={manualToken}
                    onChange={(e) => setManualToken(e.target.value)}
                    placeholder="shpat_..."
                    className="flex-1 px-3 py-2 rounded-lg border border-gray-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    onClick={handleSaveManualToken}
                    disabled={tokenBusy || !manualToken.trim()}
                    className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>

            {/* Acceptance Checklist Card */}
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-4">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-emerald-600" />
                Presswyn API Integration Checklist
              </h2>
              <p className="text-xs text-gray-500">
                Live verification against{" "}
                <code className="bg-gray-100 px-1 py-0.5 rounded">
                  Presswyn-Shopify-API-Guide.docx
                </code>
              </p>

              <ul className="space-y-2.5 text-sm">
                {[
                  {
                    label: "Health URL returns { status: 'ok' }",
                    pass: Boolean(health?.ok),
                    detail: health?.ok
                      ? `200 OK (${health.latencyMs}ms)`
                      : "Pending",
                  },
                  {
                    label: "Product configuration loads dynamically (no hardcoding)",
                    pass: Boolean(config),
                    detail: config
                      ? `${config.basePrices.length} base prices, ${config.optionGroups.length} option groups`
                      : "Not loaded",
                  },
                  {
                    label: "Live quote endpoint returns quote.customerTotal",
                    pass: Boolean(quoteData?.customerTotal),
                    detail: quoteData
                      ? `$${quoteData.customerTotal.toFixed(2)}`
                      : "Waiting",
                  },
                  {
                    label: "Cart line-item properties generated cleanly",
                    pass: Boolean(
                      lineItemProperties?.supplier_product_id &&
                        lineItemProperties?.quote_total
                    ),
                    detail: "All required keys ready",
                  },
                  {
                    label: "Shopify Admin API connected for product import",
                    pass: Boolean(shopifyStatus?.connected),
                    detail: shopifyStatus?.connected
                      ? "Ready to import"
                      : "Install app first",
                  },
                ].map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 p-3 rounded-xl bg-gray-50 border border-gray-200"
                  >
                    {item.pass ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
                    )}
                    <div className="flex-1">
                      <p className="font-medium text-gray-800">{item.label}</p>
                      <p className="text-xs text-gray-500">{item.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="pt-3 border-t border-gray-100">
                <p className="text-xs font-semibold text-gray-600 mb-2">
                  Configured Shopify Scopes ({shopifyStatus?.scopesCount || 16})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(shopifyStatus?.scopes || []).map((scope) => (
                    <span
                      key={scope}
                      className="text-[11px] font-mono bg-gray-100 text-gray-700 px-2 py-0.5 rounded"
                    >
                      {scope}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
