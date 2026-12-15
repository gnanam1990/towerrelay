/** Browser-side calls to the v1 API. Every write carries the seat, the CSRF token and an idempotency key. */

export type Seat = "manager" | "crew" | "home";

export interface ApiErrorBody {
  readonly code: string;
  readonly message: string;
  readonly retryable: boolean;
  readonly currentRevision?: number;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiErrorBody,
  ) {
    super(body.message);
    this.name = "ApiError";
  }
}

function readCookie(name: string): string {
  const match = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

async function parse<T>(response: Response): Promise<T> {
  if (response.status === 204) return null as T;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (body as { error?: ApiErrorBody } | null)?.error ?? { code: "unavailable", message: "Something went wrong. Try again.", retryable: true };
    throw new ApiError(response.status, error);
  }
  return body as T;
}

export async function apiGet<T>(seat: Seat, path: string): Promise<T> {
  const response = await fetch(path, { headers: { "x-tr-slot": seat }, cache: "no-store" });
  return parse<T>(response);
}

export function newKey(): string {
  return crypto.randomUUID().replace(/[^A-Za-z0-9_-]/g, "");
}

export async function apiWrite<T>(seat: Seat, path: string, method: "POST" | "PUT", body: unknown, key: string = newKey()): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: { "content-type": "application/json", "x-tr-slot": seat, "x-csrf-token": readCookie("tr_csrf"), "idempotency-key": key },
    body: JSON.stringify(body),
  });
  return parse<T>(response);
}

export async function openDemoSeat(seat: Seat, unit?: string): Promise<void> {
  const response = await fetch("/api/v1/demo/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(unit ? { seat, unit } : { seat }),
  });
  await parse<unknown>(response);
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.body.message;
  return "Could not reach TowerRelay. Check the connection and try again.";
}
