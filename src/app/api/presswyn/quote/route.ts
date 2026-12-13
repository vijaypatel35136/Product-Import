import { NextRequest, NextResponse } from "next/server";
import { presswynGetQuote } from "@/lib/presswyn";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body?.productId || !body?.quantity || !body?.colorSpec) {
      return NextResponse.json(
        {
          success: false,
          error: "productId, quantity, and colorSpec are required.",
        },
        { status: 400 }
      );
    }

    const data = await presswynGetQuote({
      productId: String(body.productId),
      quantity: Number(body.quantity),
      colorSpec: String(body.colorSpec),
      optionIds: Array.isArray(body.optionIds) ? body.optionIds.map(String) : [],
    });
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : "Failed to calculate quote",
      },
      { status: 400 }
    );
  }
}
