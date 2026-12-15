import { resetSandbox } from "@/server/app";
import { AppError } from "@/server/errors";
import { appOrigin, errorResponse, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Demo only, and only when DEMO_RESET_ENABLED: recreates the synthetic sandbox. */
export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (origin !== new URL(request.url).origin && origin !== appOrigin()) throw new AppError("csrf", "This request did not come from TowerRelay.");
    await resetSandbox();
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
