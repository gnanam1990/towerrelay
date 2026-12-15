import { isSessionActive } from "@/server/auth";
import { appDb } from "@/server/app";
import { latestEvent, subscribe } from "@/server/events";
import { errorResponse, requireSession } from "@/server/http";
import { readProjection } from "@/server/projection";
import { incidentId, type IdParams } from "@/server/routes";

export const dynamic = "force-dynamic";

const HEARTBEAT_MS = 15_000;

/**
 * Server-sent invalidations: each message carries only the new revision. Clients refetch their
 * own projection. The heartbeat also ends the stream once the session is revoked.
 */
export async function GET(request: Request, context: IdParams) {
  try {
    const db = await appDb();
    const ctx = await requireSession(db, request);
    const id = await incidentId(context);
    await readProjection(db, ctx, id);
    const encoder = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (eventId: string, revision: number) => controller.enqueue(encoder.encode(`id: ${eventId}\ndata: ${JSON.stringify({ revision })}\n\n`));
        const latest = await latestEvent(db, id);
        const current = (await readProjection(db, ctx, id)).incident.revision;
        send(latest?.eventId ?? "initial", current);
        const unsubscribe = subscribe(id, (event) => send(event.eventId, event.revision));
        const heartbeat = setInterval(async () => {
          if (!(await isSessionActive(db, ctx.sessionHash))) {
            cleanup();
            controller.close();
            return;
          }
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        }, HEARTBEAT_MS);
        cleanup = () => {
          clearInterval(heartbeat);
          unsubscribe();
        };
        request.signal.addEventListener("abort", () => {
          cleanup();
          try {
            controller.close();
          } catch {
            // already closed
          }
        });
      },
      cancel() {
        cleanup();
      },
    });
    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
