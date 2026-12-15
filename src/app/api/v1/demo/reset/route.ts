import { resetSandbox } from "@/server/app";
import { appOrigin, clientKey, errorResponse, json, requireSameOrigin, throttle } from "@/server/http";

export const dynamic = "force-dynamic";

/** Demo only, and only when DEMO_RESET_ENABLED: recreates the synthetic sandbox. */
export async function POST(request: Request) {
  try {
    requireSameOrigin(request, appOrigin());
    throttle(clientKey(request, "reset"), 20);
    await resetSandbox();
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
