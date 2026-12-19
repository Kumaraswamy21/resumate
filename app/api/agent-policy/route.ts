import { NextResponse } from "next/server";
import { ANALYSIS_SYSTEM_GUARDRAILS, POLICY_VERSION } from "@/lib/analysis/guardrails";

export function GET(): Response {
  return NextResponse.json({
    policyVersion: POLICY_VERSION,
    systemInstructions: ANALYSIS_SYSTEM_GUARDRAILS,
    manifest: "/openapi.json",
  });
}
