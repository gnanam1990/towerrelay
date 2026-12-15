import { NextResponse } from "next/server";
import { readEnv } from "@/server/env";

export const dynamic = "force-dynamic";

/** Liveness and mode report. Never returns configuration values or key presence. */
export function GET() {
  const env = readEnv();
  return NextResponse.json(
    { ok: true, mode: env.appMode, generation: env.generationMode },
    { headers: { "Cache-Control": "no-store" } },
  );
}
