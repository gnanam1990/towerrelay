import type { NextResponse } from "next/server";
import { executeCommand, type CommandKind } from "./commands";
import { appDb } from "./app";
import { AppError } from "./errors";
import { appOrigin, errorResponse, json, readJson, requireSession, requireWriteOrigin, throttle } from "./http";

export type IdParams = { params: Promise<{ id: string }> };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export async function incidentId(context: IdParams): Promise<string> {
  const { id } = await context.params;
  if (!ID.test(id)) throw new AppError("not_found", "Not found.");
  return id;
}

/** A write route for one command kind: origin and CSRF, session, throttle, idempotency key, then the pipeline. */
export function commandRoute(kind: CommandKind) {
  return async function handler(request: Request, context: IdParams): Promise<NextResponse> {
    try {
      requireWriteOrigin(request, appOrigin());
      const db = await appDb();
      const ctx = await requireSession(db, request);
      throttle(ctx.sessionHash);
      const key = request.headers.get("idempotency-key") ?? "";
      const body = await readJson(request);
      if (typeof body !== "object" || body === null || Array.isArray(body) || "kind" in body) {
        throw new AppError("bad_request", "The route supplies the command kind.");
      }
      const receipt = await executeCommand(db, ctx, await incidentId(context), { ...body, kind }, key);
      return json(receipt);
    } catch (error) {
      return errorResponse(error);
    }
  };
}
