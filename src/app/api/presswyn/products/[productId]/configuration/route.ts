import { NextRequest, NextResponse } from "next/server";
import { presswynGetConfiguration } from "@/lib/presswyn";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ productId: string }> }
) {
  try {
    const { productId } = await context.params;
    const data = await presswynGetConfiguration(productId);
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Failed to load product configuration",
      },
      { status: 400 }
    );
  }
}
