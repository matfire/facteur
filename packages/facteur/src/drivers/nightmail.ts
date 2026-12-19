import type { SendEmailInput } from "@nightmail/sdk";
import type { Redacted as RedactedValue } from "effect";
import type { Email } from "../Mailer";
import { Config, Effect, Layer, Option, Redacted } from "effect";
import { kindFromStatus } from "../internal/errors";
import { importPeer } from "../internal/peer";
import { recipientList, recipients } from "../internal/recipients";
import { validated } from "../internal/validated";
import { Mailer, MailerError } from "../Mailer";

const PROVIDER = "nightmail";
const DEFAULT_BASE_URL = "https://nightmail.dev";

/**
 * Nightmail takes `cc`, `bcc` and `replyTo` only as arrays, and rejects an
 * empty `html` or `text`, so empty bodies are left out.
 */
const toSendEmailInput = (email: Email): SendEmailInput => ({
  from: email.from,
  to: recipients(email.to)!,
  cc: recipientList(email.cc),
  bcc: recipientList(email.bcc),
  replyTo: recipientList(email.replyTo),
  subject: email.subject,
  html: email.html || undefined,
  text: email.text || undefined,
});

/** Nightmail errors look like `{ error: { code, message, requestId } }`. */
const errorMessage = (error: unknown): string => {
  const details = (error as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  if (typeof details?.code === "string" && typeof details.message === "string")
    return `${details.code}: ${details.message}`;
  return "Request to Nightmail failed";
};

export interface NightmailOptions {
  /** A Nightmail API key (a Send-only key is enough). */
  readonly apiKey: RedactedValue.Redacted<string>;
  /** Your installation's public URL when self-hosting. Defaults to `https://nightmail.dev`. */
  readonly baseUrl?: string;
}

export const layer = (options: NightmailOptions) =>
  Layer.effect(
    Mailer,
    Effect.gen(function* () {
      const [{ sendEmail }, { createClient }] = yield* importPeer(PROVIDER, () =>
        Promise.all([import("@nightmail/sdk"), import("@nightmail/sdk/client")]),
      );
      const client = createClient({
        baseUrl: options.baseUrl ?? DEFAULT_BASE_URL,
        // API keys are bearer tokens; the SDK also offers session cookies.
        auth: (scheme) => (scheme.scheme === "bearer" ? Redacted.value(options.apiKey) : undefined),
      });

      const send = Effect.fn("facteur/nightmail.send")(function* (email: Email) {
        const { data, error, response } = yield* Effect.tryPromise({
          try: (signal) => sendEmail({ client, body: toSendEmailInput(email), signal }),
          catch: (cause) =>
            new MailerError({
              provider: PROVIDER,
              kind: "Unavailable",
              message: "Request to Nightmail failed",
              cause,
            }),
        });
        // The SDK returns both HTTP errors and network failures as `error`.
        if (data === undefined)
          return yield* new MailerError({
            provider: PROVIDER,
            // `response` is undefined when the request never got an answer.
            kind: kindFromStatus(response?.status),
            message: errorMessage(error),
            cause: error,
          });
        // A 2xx that isn't Nightmail's receipt (e.g. a proxy page at the wrong baseUrl).
        if (typeof data?.id !== "string" || data.id === "")
          return yield* new MailerError({
            provider: PROVIDER,
            kind: "Unavailable",
            message: "Nightmail did not return an email id",
            cause: data,
          });

        return { id: data.id };
      });

      return Mailer.of({ send: validated(PROVIDER, send) });
    }),
  );

/**
 * Nightmail client from the environment:
 *
 * - `FACTEUR_NIGHTMAIL_KEY` (required): a Nightmail API key
 * - `FACTEUR_NIGHTMAIL_BASE_URL` (optional): your installation's URL when
 *   self-hosting, defaults to `https://nightmail.dev`
 */
export const layerConfig = Layer.unwrap(
  Effect.gen(function* () {
    const apiKey = yield* Config.Redacted("FACTEUR_NIGHTMAIL_KEY");
    const baseUrl = yield* Config.option(Config.NonEmptyString("FACTEUR_NIGHTMAIL_BASE_URL"));
    return layer({ apiKey, baseUrl: Option.getOrUndefined(baseUrl) });
  }),
);
