import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { resolveSession, type SessionContext } from "./auth";
import type { Sql } from "./db";
import { DemoModeRequiredError, EnvError, readEnv } from "./env";
import { AppError } from "./errors";

/** One browser can hold one session per demo seat, so manager, crew and home can run side by side. */
export const SLOTS = ["manager", "crew", "home"] as const;
export type Slot = (typeof SLOTS)[number];

export const CSRF_COOKIE = "tr_csrf";
export const CSRF_HEADER = "x-csrf-token";
export const SLOT_HEADER = "x-tr-slot";
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

export function sessionCookie(slot: Slot): string {
  return `tr_s_${slot}`;
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key !== name) continue;
    try {
      return decodeURIComponent(rest.join("="));
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function readSlot(request: Request): Slot {
  const raw = request.headers.get(SLOT_HEADER) ?? new URL(request.url).searchParams.get("slot");
  if (!raw || !(SLOTS as readonly string[]).includes(raw)) throw new AppError("unauthenticated", "Choose who you are first.");
  return raw as Slot;
}

/** Resolves the signed-in member for the request's seat, or 401. */
export async function requireSession(db: Sql, request: Request): Promise<SessionContext> {
  const slot = readSlot(request);
  const token = readCookie(request, sessionCookie(slot));
  const ctx = token ? await resolveSession(db, token) : null;
  if (!ctx) throw new AppError("unauthenticated", "Your session has ended. Open your link again.");
  return ctx;
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Same-origin check plus double-submit CSRF token on every write. */
export function requireWriteOrigin(request: Request, appOrigin: string): void {
  const origin = request.headers.get("origin");
  const own = new URL(request.url).origin;
  if (!origin || (origin !== own && origin !== appOrigin)) throw new AppError("csrf", "This request did not come from TowerRelay.");
  const cookie = readCookie(request, CSRF_COOKIE);
  const header = request.headers.get(CSRF_HEADER);
  if (!cookie || !header || !safeEqual(cookie, header)) throw new AppError("csrf", "Reload the page and try again.");
}

export function newCsrfToken(): string {
  return randomBytes(24).toString("base64url");
}

const WINDOW_MS = 60_000;
const MAX_WRITES = 60;
const LIMIT_KEY = Symbol.for("towerrelay.ratelimit");
type LimitHolder = { [LIMIT_KEY]?: Map<string, number[]> };

const MAX_KEYS = 10_000;

/** A small sliding window per key. Enough to stop accidental floods in a single-process demo. */
export function throttle(key: string, limit: number = MAX_WRITES, now: number = Date.now()): void {
  const holder = globalThis as LimitHolder;
  holder[LIMIT_KEY] ??= new Map();
  const windows = holder[LIMIT_KEY];
  if (windows.size > MAX_KEYS) {
    for (const [stale, times] of windows) if (times.every((time) => now - time >= WINDOW_MS)) windows.delete(stale);
  }
  if (windows.size > MAX_KEYS && !windows.has(key)) throw new AppError("throttled", "The service is busy. Wait a moment.");
  const recent = (windows.get(key) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= limit) throw new AppError("throttled", "Too many requests in a minute. Wait a moment.");
  windows.set(key, [...recent, now]);
}

/**
 * Client key for routes used before a session exists. Forwarding headers are client-controlled,
 * so they count only when TRUST_PROXY=true says a trusted proxy sets them; otherwise all
 * anonymous callers share one bucket per scope.
 */
export function clientKey(request: Request, scope: string): string {
  if (process.env.TRUST_PROXY !== "true") return `${scope}:anonymous`;
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").pop()?.trim();
  return `${scope}:${forwarded || "anonymous"}`;
}

/** Same-origin check for routes that run before a CSRF cookie exists. */
export function requireSameOrigin(request: Request, appOrigin: string): void {
  const origin = request.headers.get("origin");
  if (!origin || (origin !== new URL(request.url).origin && origin !== appOrigin)) throw new AppError("csrf", "This request did not come from TowerRelay.");
}

export function cookieAttributes(request: Request, options: { httpOnly: boolean; maxAge: number }): string {
  const env = readEnv();
  const https = new URL(request.url).protocol === "https:" || env.appOrigin.startsWith("https:") || env.appMode === "production";
  const secure = https ? "; Secure" : "";
  return `Path=/; SameSite=Lax; Max-Age=${options.maxAge}${options.httpOnly ? "; HttpOnly" : ""}${secure}`;
}

/** The error envelope. Never carries raw database or provider messages. */
export function errorResponse(error: unknown): NextResponse {
  const requestId = randomUUID();
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, requestId, retryable: error.retryable, ...(error.currentRevision === undefined ? {} : { currentRevision: error.currentRevision }) } },
      { status: error.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (error instanceof DemoModeRequiredError) {
    return NextResponse.json({ error: { code: "not_found", message: "Not found.", requestId, retryable: false } }, { status: 404 });
  }
  console.error(`[${requestId}]`, error instanceof EnvError ? "configuration error" : error);
  return NextResponse.json({ error: { code: "unavailable", message: "Something went wrong. Try again.", requestId, retryable: true } }, { status: 503 });
}

export function json(body: unknown, init: ResponseInit = {}): NextResponse {
  const headers = new Headers(init.headers);
  headers.set("Cache-Control", "no-store");
  return NextResponse.json(body, { ...init, headers });
}

const MAX_BODY_BYTES = 16_384;

/** Reads at most MAX_BODY_BYTES from the body stream; larger bodies are refused without buffering them. */
async function readBody(request: Request): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) throw new AppError("bad_request", "Request is too large.");
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new AppError("bad_request", "Request is too large.");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function readJson(request: Request): Promise<unknown> {
  const text = await readBody(request);
  try {
    return text === "" ? {} : JSON.parse(text);
  } catch {
    throw new AppError("bad_request", "Request body must be JSON.");
  }
}

export function appOrigin(): string {
  return readEnv().appOrigin;
}
