import { NextResponse } from "next/server";
import { presswynHealthCheck } from "@/lib/presswyn";

export async function GET() {
  try {
    const result = await presswynHealthCheck();
    return NextResponse.json(result, { status: result.ok ? 200 : 502 });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Health check failed",
      },
      { status: 502 }
    );
  }
}
