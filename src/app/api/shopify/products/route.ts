import { NextRequest, NextResponse } from "next/server";
import { shopifyGraphQL } from "@/lib/shopify";
import {
  PresswynProductConfiguration,
  presswynGetConfiguration,
} from "@/lib/presswyn";

interface ShopifyProductNode {
  id: string;
  title: string;
  handle: string;
  status: string;
  vendor: string;
  productType: string;
  tags: string[];
  totalInventory: number;
  createdAt: string;
  updatedAt: string;
  onlineStoreUrl: string | null;
  variants: {
    edges: Array<{
      node: {
        id: string;
        title: string;
        sku: string | null;
        price: string;
        inventoryQuantity: number | null;
      };
    }>;
  };
  metafields: {
    edges: Array<{
      node: {
        namespace: string;
        key: string;
        value: string;
      };
    }>;
  };
}

export async function GET() {
  try {
    const query = `
      query ListProducts($first: Int!) {
        products(first: $first, sortKey: UPDATED_AT, reverse: true) {
          edges {
            node {
              id
              title
              handle
              status
              vendor
              productType
              tags
              totalInventory
              createdAt
              updatedAt
              onlineStoreUrl
              variants(first: 20) {
                edges {
                  node {
                    id
                    title
                    sku
                    price
                    inventoryQuantity
                  }
                }
              }
              metafields(first: 10, namespace: "presswyn") {
                edges {
                  node {
                    namespace
                    key
                    value
                  }
                }
              }
            }
          }
        }
      }
    `;

    const result = await shopifyGraphQL<{
      products: { edges: Array<{ node: ShopifyProductNode }> };
    }>(query, { first: 25 });

    if (result.errors?.length) {
      return NextResponse.json(
        { error: result.errors.map((e) => e.message).join("; ") },
        { status: 400 }
      );
    }

    const products = (result.data?.products?.edges || []).map((e) => ({
      ...e.node,
      variants: e.node.variants.edges.map((v) => v.node),
      metafields: e.node.metafields.edges.map((m) => m.node),
    }));

    return NextResponse.json({ success: true, products });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to fetch Shopify products.",
      },
      { status: 400 }
    );
  }
}

interface ImportBody {
  productId: string;
  configuration?: PresswynProductConfiguration;
  title?: string;
  descriptionHtml?: string;
  vendor?: string;
  productType?: string;
  tags?: string[];
  status?: "ACTIVE" | "DRAFT" | "ARCHIVED";
  priceOverride?: number;
  selectedQuote?: {
    quantity: number;
    colorSpec: string;
    optionIds: string[];
    customerTotal: number;
    supplierBasePrice: number;
    markupPercent: number;
  };
  createVariants?: boolean;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ImportBody;
    if (!body?.productId) {
      return NextResponse.json(
        { error: "productId is required." },
        { status: 400 }
      );
    }

    const config =
      body.configuration || (await presswynGetConfiguration(body.productId));
    const p = config.product || {};
    const categoryName =
      p.metadata?.product?.categories?.[0]?.category_name || "Print Products";
    const skuBase = p.sku || p.metadata?.product?.product_code || body.productId.slice(0, 12);

    const title = (body.title || p.name || "Presswyn Product").trim();
    const rawDescription = body.descriptionHtml || p.description || title;

    const optionGroupSummaryHtml = (config.optionGroups || [])
      .map((g) => {
        const opts = (g.options || []).map((o) => o.name).join(", ");
        return `<li><strong>${escapeHtml(g.name)}:</strong> ${escapeHtml(opts)}</li>`;
      })
      .join("");

    const descriptionHtml = rawDescription.includes("<")
      ? rawDescription
      : `<p>${escapeHtml(rawDescription)}</p>${
          optionGroupSummaryHtml
            ? `<h3>Available Configuration Options</h3><ul>${optionGroupSummaryHtml}</ul>`
            : ""
        }<p><em>Live pricing is calculated dynamically via the Presswyn backend API.</em></p>`;

    const vendor = body.vendor || "Presswyn";
    const productType = body.productType || categoryName;
    const tags = Array.from(
      new Set([
        ...(body.tags || []),
        "Presswyn",
        productType,
        skuBase,
        `supplier:${body.productId}`,
      ])
    );
    const status = body.status || "ACTIVE";

    // Prepare base prices sorted by quantity
    const basePrices = [...(config.basePrices || [])].sort(
      (a, b) => Number(a.run_size) - Number(b.run_size)
    );
    const quantities = Array.from(new Set(basePrices.map((b) => String(b.run_size))));
    const colorSpecs = Array.from(new Set(basePrices.map((b) => String(b.color_spec))));

    // Build metafields (truncated safely to stay well within Shopify limits)
    const compactOptionGroups = (config.optionGroups || []).map((g) => ({
      id: g.id,
      supplierOptionGroupId: g.supplierOptionGroupId,
      name: g.name,
      position: g.position,
      options: (g.options || []).map((o) => ({
        id: o.id,
        supplierOptionId: o.supplierOptionId,
        name: o.name,
        description:
          o.metadata?.option_description || o.metadata?.capi_description || "",
      })),
    }));

    const compactBasePrices = basePrices.map((b) => ({
      run_size: b.run_size,
      color_spec: b.color_spec,
      supplier_price: b.supplier_price,
      currency: b.currency,
    }));

    const metafields = [
      {
        namespace: "presswyn",
        key: "supplier_product_id",
        type: "single_line_text_field",
        value: body.productId,
      },
      {
        namespace: "presswyn",
        key: "sku",
        type: "single_line_text_field",
        value: skuBase,
      },
      {
        namespace: "presswyn",
        key: "api_base_url",
        type: "single_line_text_field",
        value:
          process.env.PRESSWYN_API_BASE_URL ||
          "https://presswyn-backend.onrender.com",
      },
      {
        namespace: "presswyn",
        key: "base_prices",
        type: "json",
        value: JSON.stringify(compactBasePrices).slice(0, 60000),
      },
      {
        namespace: "presswyn",
        key: "option_groups",
        type: "json",
        value: JSON.stringify(compactOptionGroups).slice(0, 60000),
      },
      ...(body.selectedQuote
        ? [
            {
              namespace: "presswyn",
              key: "default_quote",
              type: "json",
              value: JSON.stringify(body.selectedQuote),
            },
          ]
        : []),
    ];

    // Step 1: Create the product via Shopify Admin GraphQL productCreate
    const shouldCreateVariants =
      body.createVariants !== false && quantities.length > 0 && colorSpecs.length > 0;

    const productInput: Record<string, unknown> = {
      title,
      descriptionHtml,
      vendor,
      productType,
      tags,
      status,
      metafields,
    };

    if (shouldCreateVariants) {
      productInput.productOptions = [
        { name: "Quantity", values: quantities.map((q) => ({ name: q })) },
        { name: "Color Spec", values: colorSpecs.map((c) => ({ name: c })) },
      ];
    }

    const createMutation = `
      mutation CreateProduct($product: ProductCreateInput!) {
        productCreate(product: $product) {
          product {
            id
            title
            handle
            status
            onlineStoreUrl
            variants(first: 10) {
              edges {
                node {
                  id
                  title
                  price
                  sku
                }
              }
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const createRes = await shopifyGraphQL<{
      productCreate: {
        product: {
          id: string;
          title: string;
          handle: string;
          status: string;
          onlineStoreUrl: string | null;
          variants: {
            edges: Array<{
              node: { id: string; title: string; price: string; sku: string | null };
            }>;
          };
        } | null;
        userErrors: Array<{ field: string[]; message: string }>;
      };
    }>(createMutation, { product: productInput });

    if (createRes.errors?.length) {
      return NextResponse.json(
        { error: createRes.errors.map((e) => e.message).join("; ") },
        { status: 400 }
      );
    }

    const userErrors = createRes.data?.productCreate?.userErrors || [];
    if (userErrors.length) {
      return NextResponse.json(
        { error: userErrors.map((e) => `${e.field.join(".")}: ${e.message}`).join("; ") },
        { status: 400 }
      );
    }

    const createdProduct = createRes.data?.productCreate?.product;
    if (!createdProduct) {
      return NextResponse.json(
        { error: "Shopify did not return a created product." },
        { status: 500 }
      );
    }

    // Step 2: Populate variants with supplier-based prices (using markup from selectedQuote or 40% default) or single default variant price
    let variantsCreatedCount = 0;
    const markupMultiplier = body.selectedQuote?.markupPercent
      ? 1 + body.selectedQuote.markupPercent / 100
      : 1.4;

    if (shouldCreateVariants && basePrices.length > 0) {
      const variantsInput = basePrices.slice(0, 100).map((bp) => {
        const computedPrice = (Number(bp.supplier_price) * markupMultiplier).toFixed(2);
        return {
          optionValues: [
            { optionName: "Quantity", name: String(bp.run_size) },
            { optionName: "Color Spec", name: String(bp.color_spec) },
          ],
          price: computedPrice,
          inventoryItem: {
            sku: `${skuBase}-${bp.run_size}-${bp.color_spec.replace("/", "x")}`,
            tracked: false,
          },
        };
      });

      const bulkMutation = `
        mutation ProductVariantsBulkCreate(
          $productId: ID!
          $variants: [ProductVariantsBulkInput!]!
          $strategy: ProductVariantsBulkCreateStrategy
        ) {
          productVariantsBulkCreate(
            productId: $productId
            variants: $variants
            strategy: $strategy
          ) {
            productVariants {
              id
              title
              price
              sku
            }
            userErrors {
              field
              message
            }
          }
        }
      `;

      const bulkRes = await shopifyGraphQL<{
        productVariantsBulkCreate: {
          productVariants: Array<{ id: string; title: string; price: string; sku: string | null }>;
          userErrors: Array<{ field: string[]; message: string }>;
        };
      }>(bulkMutation, {
        productId: createdProduct.id,
        variants: variantsInput,
        strategy: "REMOVE_STANDALONE_VARIANT",
      });

      variantsCreatedCount =
        bulkRes.data?.productVariantsBulkCreate?.productVariants?.length || 0;
    } else if (createdProduct.variants.edges[0]?.node?.id) {
      const defaultPrice = (
        body.priceOverride ??
        body.selectedQuote?.customerTotal ??
        (basePrices[0]?.supplier_price
          ? Number(basePrices[0].supplier_price) * markupMultiplier
          : 0)
      ).toFixed(2);

      const updateMutation = `
        mutation UpdateDefaultVariant(
          $productId: ID!
          $variants: [ProductVariantsBulkInput!]!
        ) {
          productVariantsBulkUpdate(productId: $productId, variants: $variants) {
            productVariants { id price sku }
            userErrors { field message }
          }
        }
      `;
      await shopifyGraphQL(updateMutation, {
        productId: createdProduct.id,
        variants: [
          {
            id: createdProduct.variants.edges[0].node.id,
            price: defaultPrice,
            inventoryItem: { sku: skuBase, tracked: false },
          },
        ],
      });
      variantsCreatedCount = 1;
    }

    const numericId = createdProduct.id.split("/").pop();
    const adminUrl = `https://${process.env.SHOPIFY_SHOP_DOMAIN || "uvsna0-0f.myshopify.com"}/admin/products/${numericId}`;

    return NextResponse.json({
      success: true,
      product: createdProduct,
      variantsCreated: variantsCreatedCount,
      metafieldsSaved: metafields.length,
      adminUrl,
    });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to import product to Shopify.",
      },
      { status: 400 }
    );
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
