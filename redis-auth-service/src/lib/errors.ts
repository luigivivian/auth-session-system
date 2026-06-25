// Domain errors. The error handler maps `code` to an HTTP status; the gateway
// re-maps that status/code onto a GraphQL error. Messages are safe to surface.
export type ErrorCode =
  | "BAD_REQUEST"
  | "UNAUTHENTICATED"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "EMAIL_EXISTS"
  | "LAST_ADMIN";

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  UNAUTHENTICATED: 401,
  RATE_LIMITED: 429,
  NOT_FOUND: 404,
  EMAIL_EXISTS: 409,
  LAST_ADMIN: 409,
};

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }

  get status(): number {
    return STATUS[this.code];
  }
}
