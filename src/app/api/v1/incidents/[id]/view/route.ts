import { z } from "zod/v4";
import { appDb } from "@/server/app";
import { readEnv, readModelKey } from "@/server/env";
import { AppError } from "@/server/errors";
import { createLiveModel, generateView, ViewCache } from "@/server/generate";
import { appOrigin, errorResponse, json, readJson, requireSession, requireWriteOrigin, throttle } from "@/server/http";
import { readProjection } from "@/server/projection";
import { incidentId, type IdParams } from "@/server/routes";
import { buildViewContext } from "@/server/views";

export const dynamic = "force-dynamic";

const body = z.object({ revision: z.number().int().min(0) }).strict();

/** One process, one cache: reloads and every tab on the same revision share a single model call. */
const views = new ViewCache();

/** Read only. Returns a validated OpenUI program for the member's current decision, or 204 when there is none. */
export async function POST(request: Request, context: IdParams) {
  try {
    requireWriteOrigin(request, appOrigin());
    const db = await appDb();
    const ctx = await requireSession(db, request);
    throttle(`view:${ctx.sessionHash}`, 30);
    const id = await incidentId(context);
    const parsed = body.safeParse(await readJson(request));
    if (!parsed.success) throw new AppError("bad_request", "Send the revision you are viewing.");
    const projection = await readProjection(db, ctx, id);
    if (parsed.data.revision !== projection.incident.revision) {
      throw new AppError("stale_revision", "The case changed. Load the latest revision.", projection.incident.revision);
    }
    const viewContext = buildViewContext(projection);
    if (!viewContext) return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
    const env = readEnv();
    const key = readModelKey();
    const live = env.generationMode === "live" && key ? createLiveModel({ baseUrl: env.modelBaseUrl, model: env.modelName, apiKey: key, timeoutMs: env.modelTimeoutMs }) : undefined;
    const view = await generateView(viewContext, {
      mode: live ? "live" : "replay",
      live,
      cache: views,
      cacheScope: id,
      currentRevision: async () => (await readProjection(db, ctx, id)).incident.revision,
    });
    const { fallback, ...output } = view;
    return json({ view: output, fallback: fallback ?? null });
  } catch (error) {
    return errorResponse(error);
  }
}
