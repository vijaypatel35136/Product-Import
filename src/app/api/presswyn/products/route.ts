import { NextResponse } from "next/server";
import { presswynListProducts } from "@/lib/presswyn";

export async function GET() {
  try {
    const data = await presswynListProducts();
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed to list products",
      },
      { status: 502 }
    );
  }
}
