/**
 * The only error type that crosses the API boundary. Messages are generic and never
 * carry database or provider details.
 */
export type ErrorCode =
  | "bad_request"
  | "unauthenticated"
  | "invite_invalid"
  | "csrf"
  | "forbidden"
  | "not_found"
  | "stale_revision"
  | "invalid_transition"
  | "idempotency_mismatch"
  | "infeasible"
  | "throttled"
  | "unavailable";

const STATUS: Readonly<Record<ErrorCode, number>> = {
  bad_request: 400,
  unauthenticated: 401,
  invite_invalid: 401,
  csrf: 403,
  forbidden: 403,
  not_found: 404,
  stale_revision: 409,
  invalid_transition: 409,
  idempotency_mismatch: 409,
  infeasible: 422,
  throttled: 429,
  unavailable: 503,
};

const RETRYABLE: ReadonlySet<ErrorCode> = new Set(["throttled", "unavailable"]);

export class AppError extends Error {
  readonly status: number;
  readonly retryable: boolean;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly currentRevision?: number,
  ) {
    super(message);
    this.name = "AppError";
    this.status = STATUS[code];
    this.retryable = RETRYABLE.has(code);
  }
}

export function notFound(): AppError {
  return new AppError("not_found", "Not found.");
}

export function forbidden(): AppError {
  return new AppError("forbidden", "This action is not available to your role.");
}

export function badRequest(message: string): AppError {
  return new AppError("bad_request", message);
}
