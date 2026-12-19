import { NextResponse } from "next/server";

export function analysisJson(data: unknown, status = 200): Response {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}
