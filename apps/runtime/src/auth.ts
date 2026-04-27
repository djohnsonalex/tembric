import { RuntimeRouteError } from "./errors.js";

export function ensureBearerTokenAuthorized(
  authorization: string | undefined,
  token: string,
  errorCode: string,
  message: string
): RuntimeRouteError | undefined {
  if (authorization === `Bearer ${token}`) {
    return undefined;
  }

  return new RuntimeRouteError(errorCode, message, 401);
}
