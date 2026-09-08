import "server-only";

/**
 * Standard API error. Kept dependency-free so server modules and tests can
 * import it without pulling in the auth stack.
 */
export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}
