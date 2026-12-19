import type { MailerErrorKind } from "../Mailer";

/**
 * Classifies an HTTP status from a provider's API. A missing status means the
 * request never got an answer (network failure, timeout). Timeouts, rate
 * limits and server errors may succeed on retry; other 4xx won't.
 */
export const kindFromStatus = (status: number | null | undefined): MailerErrorKind =>
  status === undefined ||
  status === null ||
  status === 0 ||
  status === 408 ||
  status === 429 ||
  status >= 500
    ? "Unavailable"
    : "Rejected";
