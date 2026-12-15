import { isSessionActive } from "@/server/auth";
import { appDb } from "@/server/app";
import { AppError } from "@/server/errors";
import { latestEvent, subscribe } from "@/server/events";
import { errorResponse, requireSession } from "@/server/http";
import { readProjection } from "@/server/projection";
import { incidentId, type IdParams } from "@/server/routes";

export const dynamic = "force-dynamic";

const HEARTBEAT_MS = 15_000;
const MAX_STREAMS_PER_SESSION = 3;
const STREAMS_KEY = Symbol.for("towerrelay.streams");
type StreamHolder = { [STREAMS_KEY]?: Map<string, number> };

function streams(): Map<string, number> {
  const holder = globalThis as StreamHolder;
  holder[STREAMS_KEY] ??= new Map();
  return holder[STREAMS_KEY];
}

/**
 * Server-sent invalidations: each message carries only the new revision. Clients refetch their
 * own projection. The heartbeat also ends the stream once the session is revoked.
 */
export async function GET(request: Request, context: IdParams) {
  try {
    const db = await appDb();
    const ctx = await requireSession(db, request);
    const id = await incidentId(context);
    const current = (await readProjection(db, ctx, id)).incident.revision;
    const latest = await latestEvent(db, id);
    const open = streams().get(ctx.sessionHash) ?? 0;
    if (open >= MAX_STREAMS_PER_SESSION) throw new AppError("throttled", "Too many open live connections. Close another tab.");
    if (request.signal.aborted) return new Response(null, { status: 204 });

    const encoder = new TextEncoder();
    let closed = false;
    let unsubscribe = () => {};
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    streams().set(ctx.sessionHash, open + 1);

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const close = () => {
          if (closed) return;
          closed = true;
          clearInterval(heartbeat);
          unsubscribe();
          const remaining = (streams().get(ctx.sessionHash) ?? 1) - 1;
          if (remaining > 0) streams().set(ctx.sessionHash, remaining);
          else streams().delete(ctx.sessionHash);
          try {
            controller.close();
          } catch {
            // already closed by the runtime
          }
        };
        const write = (chunk: string) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            close();
          }
        };
        write(`id: ${latest?.eventId ?? "initial"}\ndata: ${JSON.stringify({ revision: current })}\n\n`);
        unsubscribe = subscribe(id, (event) => write(`id: ${event.eventId}\ndata: ${JSON.stringify({ revision: event.revision })}\n\n`));
        heartbeat = setInterval(() => {
          isSessionActive(db, ctx.sessionHash)
            .then((active) => (active ? write(": keep-alive\n\n") : close()))
            .catch(() => close());
        }, HEARTBEAT_MS);
        request.signal.addEventListener("abort", close, { once: true });
        if (request.signal.aborted) close();
      },
      cancel() {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        const remaining = (streams().get(ctx.sessionHash) ?? 1) - 1;
        if (remaining > 0) streams().set(ctx.sessionHash, remaining);
        else streams().delete(ctx.sessionHash);
      },
    });
    return new Response(stream, {
      headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
