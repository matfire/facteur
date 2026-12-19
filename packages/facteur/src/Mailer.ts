import type { Effect } from "effect";
import { Context, Schema } from "effect";

const Recipients = Schema.Union([Schema.String, Schema.Array(Schema.String)]);

const EmailFields = {
  from: Schema.String,
  to: Recipients,
  subject: Schema.String,
  cc: Schema.optionalKey(Recipients),
  bcc: Schema.optionalKey(Recipients),
  replyTo: Schema.optionalKey(Recipients),
};

/**
 * An email needs a body: `html`, `text`, or both. The union makes leaving out
 * both a type error, and decoding enforces it at runtime.
 */
export const Email = Schema.Union([
  Schema.Struct({
    ...EmailFields,
    html: Schema.String,
    text: Schema.optionalKey(Schema.String),
  }),
  Schema.Struct({
    ...EmailFields,
    text: Schema.String,
    html: Schema.optionalKey(Schema.String),
  }),
]);
export type Email = typeof Email.Type;

export const SentEmail = Schema.Struct({
  /** The provider's message id (empty for Bento, which returns none). */
  id: Schema.String,
  /** The provider that sent the email, e.g. `"resend"`. With failover, the one that succeeded. */
  provider: Schema.String,
});
export type SentEmail = typeof SentEmail.Type;

/**
 * Why sending failed:
 *
 * - `InvalidEmail`: the email doesn't match the `Email` schema. Every provider
 *   would refuse it, so failover stops here.
 * - `Unsupported`: this provider can't send this email as asked (e.g. Bento
 *   with several recipients). Another provider may be able to.
 * - `Rejected`: the provider answered and refused, e.g. a bad API key, an
 *   unverified sender or an invalid recipient. Retrying won't help until
 *   something is fixed.
 * - `Unavailable`: the provider couldn't be reached, timed out, rate limited
 *   the request, answered with a server error or an unexpected response.
 *   Retrying later may work, but the email may have been sent.
 * - `MissingDependency`: the driver's peer dependency isn't installed.
 */
export const MailerErrorKind = Schema.Literals([
  "InvalidEmail",
  "Unsupported",
  "Rejected",
  "Unavailable",
  "MissingDependency",
]);
export type MailerErrorKind = typeof MailerErrorKind.Type;

export class MailerError extends Schema.TaggedError<MailerError>()("MailerError", {
  provider: Schema.String,
  kind: MailerErrorKind,
  message: Schema.String,
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export class Mailer extends Context.Service<
  Mailer,
  {
    send(email: Email): Effect.Effect<SentEmail, MailerError>;
  }
>()("facteur/Mailer") {}
