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

/** Message shown to the client when MFA is outstanding for this session. */
export const MFA_REQUIRED_MSG = "Two-factor authentication required";

/**
 * Authenticated, but this session has not yet proven a second factor.
 *
 * Carries the destination the user must be sent to so page guards can
 * redirect without re-reading the session, and so API handlers can tell the
 * client where to go instead of showing a dead-end 403 toast.
 */
export class MfaRequiredError extends ApiError {
  readonly destination: string;
  constructor(destination: string) {
    super(MFA_REQUIRED_MSG, 403);
    this.name = "MfaRequiredError";
    this.destination = destination;
  }
}
